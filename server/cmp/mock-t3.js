import crypto from 'node:crypto';
import { tx } from '../db/index.js';
import { signMockWebhook } from './webhook.js';
import { maskRef } from './subject.js';

/**
 * MOCK CMP — phần tích hợp T3 theo sơ đồ (APP-03, REF-00/01/05/06/07):
 *  - Cấu hình T3 (purpose được gửi, webhook URL, reference mode)
 *  - REF ngẫu nhiên theo Subject + T3
 *  - Binding API (EXTERNAL_REF): REF ↔ External ID
 *  - Mô phỏng TỐI THIỂU việc giao webhook (thử lại, chờ binding). KHÔNG phải Outbox/Delivery Worker của CMP.
 * Định dạng payload/header là fixture nội bộ, không phải contract CMP.
 */
export function t3IntegrationsFromConfig(config) {
  const base = config.t3.serviceUrl.replace(/\/$/, '');
  return [
    {
      id: 'analytics', name: 'T3 Analytics (đối tác phân tích)', reference_mode: 'CMP_REF',
      purposes: ['ANALYTICS', 'PERSONALIZATION'], webhook_url: `${base}/webhooks/cmp/analytics`, secret: config.t3.webhookSecrets.analytics,
    },
    {
      id: 'crm', name: 'T3 CRM / Marketing (đối tác)', reference_mode: 'EXTERNAL_REF',
      purposes: ['EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING'], webhook_url: `${base}/webhooks/cmp/crm`, secret: config.t3.webhookSecrets.crm,
    },
  ];
}

const BACKOFF_SEC = [2, 5, 10, 30, 60];
const MAX_ATTEMPTS = 6;

export function createMockT3({ db, config, events }) {
  const integrations = t3IntegrationsFromConfig(config);
  const byId = Object.fromEntries(integrations.map((i) => [i.id, i]));
  const up = db.prepare(`INSERT INTO mock_t3_integrations (id, name, reference_mode, purposes, webhook_url, status) VALUES (?, ?, ?, ?, ?, 'ACTIVE')
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, reference_mode = excluded.reference_mode, purposes = excluded.purposes, webhook_url = excluded.webhook_url`);
  for (const i of integrations) up.run(i.id, i.name, i.reference_mode, JSON.stringify(i.purposes), i.webhook_url);

  const q = {
    refGet: db.prepare('SELECT ref FROM mock_subject_refs WHERE t3_id = ? AND subject_namespace = ? AND subject_ref = ?'),
    refIns: db.prepare('INSERT INTO mock_subject_refs (ref, t3_id, subject_namespace, subject_ref) VALUES (?, ?, ?, ?)'),
    refRow: db.prepare('SELECT * FROM mock_subject_refs WHERE ref = ?'),
    bindByRef: db.prepare('SELECT * FROM mock_bindings WHERE t3_id = ? AND ref = ?'),
    bindByExt: db.prepare('SELECT * FROM mock_bindings WHERE t3_id = ? AND external_id = ?'),
    bindIns: db.prepare('INSERT INTO mock_bindings (t3_id, ref, external_id, binding_version) VALUES (?, ?, ?, ?)'),
    bindDel: db.prepare('DELETE FROM mock_bindings WHERE t3_id = ? AND ref = ?'),
    verGet: db.prepare('SELECT version FROM mock_binding_versions WHERE t3_id = ? AND ref = ?'),
    verSet: db.prepare(`INSERT INTO mock_binding_versions (t3_id, ref, version) VALUES (?, ?, ?)
      ON CONFLICT(t3_id, ref) DO UPDATE SET version = excluded.version`),
    delIns: db.prepare(`INSERT INTO mock_deliveries (event_id, t3_id, ref, purpose_code, state, state_version, transaction_id, receipt, status, next_attempt_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    due: db.prepare(`SELECT * FROM mock_deliveries WHERE status IN ('PENDING','RETRYING') AND next_attempt_at <= ? ORDER BY id LIMIT 50`),
    upd: db.prepare(`UPDATE mock_deliveries SET status = ?, attempts = ?, subject_reference = ?, last_http_status = ?, last_result = ?, next_attempt_at = ?, updated_at = datetime('now') WHERE id = ?`),
    waiting: db.prepare(`SELECT * FROM mock_deliveries WHERE t3_id = ? AND ref = ? AND status = 'WAITING_BINDING' ORDER BY state_version DESC, id DESC`),
    setStatus: db.prepare(`UPDATE mock_deliveries SET status = ?, next_attempt_at = ?, updated_at = datetime('now') WHERE id = ?`),
    recent: db.prepare('SELECT id, event_id, t3_id, ref, purpose_code, state, state_version, status, attempts, subject_reference, last_http_status, last_result, updated_at FROM mock_deliveries ORDER BY id DESC LIMIT ?'),
    bindings: db.prepare('SELECT t3_id, ref, external_id, binding_version, created_at FROM mock_bindings ORDER BY created_at DESC LIMIT 50'),
    refCount: db.prepare('SELECT t3_id, COUNT(*) n FROM mock_subject_refs GROUP BY t3_id'),
  };

  const relatedTo = (purpose) => integrations.filter((i) => i.purposes.includes(purpose));

  /** Get-or-create REF cho subject và T3 (CSPRNG). */
  function getOrCreateRef(subject, t3Id) {
    const ex = q.refGet.get(t3Id, subject.subject_namespace, subject.subject_ref);
    if (ex) return ex.ref;
    const ref = 'REF-' + crypto.randomBytes(9).toString('base64url');
    q.refIns.run(ref, t3Id, subject.subject_namespace, subject.subject_ref);
    return ref;
  }
  const existingRefs = (subject) => {
    const out = {};
    for (const i of integrations) {
      const r = q.refGet.get(i.id, subject.subject_namespace, subject.subject_ref);
      if (r) out[i.id] = r.ref;
    }
    return out;
  };
  /** REF cho các T3 liên quan tới các purpose được submit. */
  function refsForPurposes(subject, purposes) {
    const out = existingRefs(subject);
    for (const i of integrations) if (purposes.some((p) => i.purposes.includes(p))) out[i.id] = getOrCreateRef(subject, i.id);
    return out;
  }

  /** Tham chiếu gửi cho T3: REF (CMP_REF) hoặc External ID (EXTERNAL_REF, chỉ khi đã binding). */
  function referenceFor(t3Id, ref) {
    if (byId[t3Id].reference_mode === 'CMP_REF') return ref;
    return q.bindByRef.get(t3Id, ref)?.external_id ?? null;
  }

  /** Resolve tham chiếu T3 gửi lên (Decision API phía T3) → subject. */
  function resolveReference(t3Id, reference) {
    const i = byId[t3Id];
    if (!i) return null;
    const ref = i.reference_mode === 'CMP_REF' ? reference : q.bindByExt.get(t3Id, reference)?.ref;
    const row = ref ? q.refRow.get(ref) : null;
    if (!row || row.t3_id !== t3Id) return null;
    return { subject_namespace: row.subject_namespace, subject_ref: row.subject_ref, ref };
  }

  function enqueue(subject, change, transactionId, receipt) {
    for (const i of relatedTo(change.purpose)) {
      const ref = getOrCreateRef(subject, i.id);
      const ready = i.reference_mode === 'CMP_REF' || !!referenceFor(i.id, ref);
      q.delIns.run('evt-' + crypto.randomUUID(), i.id, ref, change.purpose, change.state, change.version, transactionId, receipt, ready ? 'PENDING' : 'WAITING_BINDING', 0);
      if (!ready) events.log({ type: 'CMP_DELIVERY', status: 'WAITING_BINDING', purpose: change.purpose, subject: maskRef(ref), detail: { t3: i.id } });
    }
  }

  async function deliverOne(row) {
    const i = byId[row.t3_id];
    const reference = referenceFor(row.t3_id, row.ref);
    if (!reference) {
      q.upd.run('WAITING_BINDING', row.attempts, null, null, 'BINDING_NOT_READY', 0, row.id);
      return;
    }
    const payload = {
      event_id: row.event_id, event_type: 'consent.state_changed', occurred_at: new Date().toISOString(),
      t3_id: i.id, reference_mode: i.reference_mode, subject_reference: reference,
      purpose_code: row.purpose_code, state: row.state, state_version: row.state_version,
      transaction_id: row.transaction_id, receipt: row.receipt, mock: true,
    };
    const raw = JSON.stringify(payload);
    const attempts = row.attempts + 1;
    let status = null, result = null;
    try {
      const ctrl = AbortSignal.timeout(3000);
      const r = await fetch(i.webhook_url, { method: 'POST', signal: ctrl, headers: { 'content-type': 'application/json', ...signMockWebhook(i.secret, raw, row.event_id) }, body: raw });
      status = r.status;
      result = (await r.json().catch(() => null))?.result ?? `HTTP_${r.status}`;
    } catch (e) {
      result = e.name === 'TimeoutError' ? 'TIMEOUT' : 'T3_UNREACHABLE';
    }
    if (status && status >= 200 && status < 300) {
      q.upd.run('DELIVERED', attempts, reference, status, result, 0, row.id);
      events.log({ type: 'CMP_DELIVERY', status: 'DELIVERED', purpose: row.purpose_code, subject: maskRef(row.ref), detail: { t3: i.id, state: row.state, state_version: row.state_version, t3_result: result } });
    } else {
      const failed = attempts >= MAX_ATTEMPTS;
      const next = Date.now() + BACKOFF_SEC[Math.min(attempts - 1, BACKOFF_SEC.length - 1)] * 1000;
      q.upd.run(failed ? 'FAILED' : 'RETRYING', attempts, reference, status, result, failed ? 0 : next, row.id);
      events.log({ type: 'CMP_DELIVERY', status: failed ? 'FAILED' : 'RETRYING', purpose: row.purpose_code, subject: maskRef(row.ref), detail: { t3: i.id, attempts, http_status: status, result } });
    }
  }

  let running = null;
  /** Giao các delivery đến hạn. force=true bỏ qua lịch retry (nút "gửi lại ngay"). */
  function flush({ force = false } = {}) {
    if (running) return running;
    running = (async () => {
      const rows = q.due.all(force ? Number.MAX_SAFE_INTEGER : Date.now());
      for (const row of rows) await deliverOne(row);
    })().finally(() => { running = null; });
    return running;
  }

  /** Binding mới ACTIVE → chỉ giao state MỚI NHẤT mỗi purpose; event cũ hơn → SUPERSEDED (không replay lịch sử). */
  function releaseWaiting(t3Id, ref) {
    const seen = new Set();
    const released = [];
    for (const row of q.waiting.all(t3Id, ref)) {
      if (seen.has(row.purpose_code)) { q.setStatus.run('SUPERSEDED', 0, row.id); continue; }
      seen.add(row.purpose_code);
      q.setStatus.run('PENDING', 0, row.id);
      released.push({ purpose: row.purpose_code, state: row.state, state_version: row.state_version });
    }
    return released;
  }

  function bind(t3Id, ref, externalId) {
    const i = byId[t3Id];
    if (!i || i.reference_mode !== 'EXTERNAL_REF') return { http: 400, body: { status: 'INVALID_INTEGRATION' } };
    const refRow = q.refRow.get(String(ref || ''));
    if (!refRow || refRow.t3_id !== t3Id) return { http: 404, body: { status: 'REF_NOT_FOUND' } };
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(String(externalId || ''))) return { http: 400, body: { status: 'INVALID_EXTERNAL_ID' } };
    const cur = q.bindByRef.get(t3Id, ref);
    if (cur && cur.external_id === externalId) return { http: 200, body: { status: 'BINDING_VERIFIED', binding_version: cur.binding_version, idempotent: true } };
    const other = q.bindByExt.get(t3Id, externalId);
    if (cur || other) {
      events.log({ type: 'CMP_BINDING', status: 'CONFLICT', subject: maskRef(ref), detail: { t3: t3Id } });
      return { http: 409, body: { status: 'CONFLICT', reason: cur ? 'REF_ALREADY_BOUND' : 'EXTERNAL_ID_ALREADY_BOUND' } };
    }
    const out = tx(db, () => {
      const version = (q.verGet.get(t3Id, ref)?.version ?? 0) + 1;
      q.verSet.run(t3Id, ref, version);
      q.bindIns.run(t3Id, ref, externalId, version);
      return { version, released: releaseWaiting(t3Id, ref) };
    });
    events.log({ type: 'CMP_BINDING', status: 'BINDING_VERIFIED', subject: maskRef(ref), detail: { t3: t3Id, binding_version: out.version, late_binding_released: out.released, history_replayed: false } });
    flush();
    return { http: 200, body: { status: 'BINDING_VERIFIED', binding_version: out.version, released: out.released.length } };
  }

  function unbind(t3Id, ref) {
    const cur = q.bindByRef.get(t3Id, String(ref || ''));
    if (!cur) return { http: 404, body: { status: 'NOT_BOUND' } };
    q.bindDel.run(t3Id, ref);
    events.log({ type: 'CMP_BINDING', status: 'UNLINKED', subject: maskRef(ref), detail: { t3: t3Id } });
    return { http: 200, body: { status: 'UNLINKED' } };
  }

  const timer = setInterval(() => { flush().catch(() => {}); }, 2000);
  timer.unref();

  return {
    integrations,
    byId,
    getOrCreateRef,
    existingRefs,
    refsForPurposes,
    referenceFor,
    resolveReference,
    enqueue,
    flush,
    bind,
    unbind,
    stop: () => clearInterval(timer),
    overview: (limit = 30) => ({
      integrations: integrations.map(({ secret: _s, ...rest }) => rest), // eslint-disable-line no-unused-vars
      ref_counts: Object.fromEntries(q.refCount.all().map((r) => [r.t3_id, r.n])),
      bindings: q.bindings.all().map((b) => ({ ...b, ref: maskRef(b.ref) })),
      deliveries: q.recent.all(limit).map((d) => ({ ...d, ref: maskRef(d.ref), subject_reference: d.t3_id === 'analytics' ? maskRef(d.subject_reference) : d.subject_reference })),
    }),
  };
}
