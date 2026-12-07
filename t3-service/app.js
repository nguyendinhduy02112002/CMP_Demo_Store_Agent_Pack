import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openT3Db, tx } from './db.js';
import { INTEGRATIONS } from './config.js';
import { createLiveWebhookHandler } from './live-webhook.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// Header webhook theo fixture MOCK nội bộ (không phải contract CMP).
const H = { id: 'x-mock-cmp-event-id', ts: 'x-mock-cmp-timestamp', sig: 'x-mock-cmp-signature' };
const WINDOW_SEC = 5 * 60;
const STATES = ['GRANTED', 'REJECTED', 'WITHDRAWN'];

function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
const maskEmail = (e) => (e ? `${e.slice(0, 2)}***@${e.split('@')[1] ?? ''}` : null);
const maskPhone = (p) => (p ? `${p.slice(0, 3)}****${p.slice(-3)}` : null);
const maskRef = (r) => (r && r.length > 12 ? `${r.slice(0, 8)}…${r.slice(-4)}` : r);

/**
 * Hệ thống T3 (đối tác xử lý dữ liệu) — chạy như service RIÊNG.
 *  - POST /webhooks/cmp/:integration   nhận Consent Webhook trực tiếp từ CMP (HMAC, cửa sổ 5 phút, idempotent, thứ tự version)
 *  - POST /api/ingest/:integration     nhận dữ liệu nghiệp vụ + REF từ Customer Backend (API key riêng)
 *  - Gọi CMP Binding API (EXTERNAL_REF) và Decision API trước khi hành động
 *  - GET  /                            dashboard của T3
 */
export function createT3App(config, { quiet = false } = {}) {
  const db = openT3Db(config.dbPath);
  const q = {
    recByRef: db.prepare('SELECT * FROM records WHERE integration = ? AND ref = ?'),
    recByExt: db.prepare('SELECT * FROM records WHERE integration = ? AND external_id = ?'),
    recById: db.prepare('SELECT * FROM records WHERE id = ?'),
    recIns: db.prepare('INSERT INTO records (integration, ref, external_id, binding_status) VALUES (?, ?, ?, ?)'),
    recProfile: db.prepare(`UPDATE records SET name = COALESCE(?, name), email = COALESCE(?, email), phone = COALESCE(?, phone),
      last_order = COALESCE(?, last_order), updated_at = datetime('now') WHERE id = ?`),
    recBinding: db.prepare(`UPDATE records SET binding_status = ?, binding_version = COALESCE(?, binding_version), binding_detail = ?, updated_at = datetime('now') WHERE id = ?`),
    recAll: db.prepare('SELECT * FROM records ORDER BY id DESC LIMIT 100'),
    stGet: db.prepare('SELECT * FROM consent_states WHERE integration = ? AND subject_reference = ? AND purpose = ?'),
    stUpsert: db.prepare(`INSERT INTO consent_states (integration, subject_reference, purpose, state, state_version, event_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(integration, subject_reference, purpose) DO UPDATE SET state = excluded.state, state_version = excluded.state_version,
        event_id = excluded.event_id, updated_at = excluded.updated_at`),
    stFor: db.prepare('SELECT purpose, state, state_version, updated_at FROM consent_states WHERE integration = ? AND subject_reference = ? ORDER BY purpose'),
    stAll: db.prepare('SELECT * FROM consent_states ORDER BY updated_at DESC LIMIT 200'),
    inboxGet: db.prepare('SELECT result FROM inbox WHERE event_id = ?'),
    inboxIns: db.prepare('INSERT INTO inbox (event_id, integration, subject_reference, purpose, state, state_version, result) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    inboxRecent: db.prepare('SELECT * FROM inbox ORDER BY rowid DESC LIMIT 30'),
    evIns: db.prepare('INSERT INTO analytics_events (ref, event, path) VALUES (?, ?, ?)'),
    evCount: db.prepare('SELECT ref, COUNT(*) n FROM analytics_events GROUP BY ref'),
    actIns: db.prepare('INSERT INTO activity (integration, type, status, detail) VALUES (?, ?, ?, ?)'),
    actRecent: db.prepare('SELECT * FROM activity ORDER BY id DESC LIMIT 60'),
  };
  const log = (integration, type, status, detail) => q.actIns.run(integration ?? null, type, status, detail == null ? null : JSON.stringify(detail));
  /** Subject Reference của bản ghi: REF (CMP_REF) hoặc External ID (EXTERNAL_REF). */
  const referenceOf = (rec) => (INTEGRATIONS[rec.integration].reference_mode === 'CMP_REF' ? rec.ref : rec.external_id);
  const recordByReference = (integration, reference) =>
    INTEGRATIONS[integration].reference_mode === 'CMP_REF' ? q.recByRef.get(integration, reference) : q.recByExt.get(integration, reference);

  // ----- Gọi CMP (mock) — Binding / Decision. LIVE: chưa có contract → NOT_CONFIGURED. -----
  async function callCmp(integration, p, body) {
    if (config.mode !== 'MOCK') return { ok: false, http: null, data: { status: 'NOT_CONFIGURED', reason: 'CMP contract chưa có' } };
    try {
      const r = await fetch(`${config.cmpBaseUrl}/api/mock-cmp/t3${p}`, {
        method: 'POST',
        signal: AbortSignal.timeout(2000),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.cmpApiKey}`, 'x-mock-t3-id': integration },
        body: JSON.stringify(body),
      });
      return { ok: r.ok, http: r.status, data: await r.json().catch(() => ({})) };
    } catch (e) {
      return { ok: false, http: null, data: { status: 'ERROR', reason: e.name === 'TimeoutError' ? 'TIMEOUT' : 'CMP_UNREACHABLE' } };
    }
  }
  async function decision(integration, reference, purpose) {
    const r = await callCmp(integration, '/decision', { subject_reference: reference, purpose });
    // Fail closed: chỉ ALLOW tường minh mới được hành động.
    return { decision: r.ok && r.data.decision === 'ALLOW' ? 'ALLOW' : r.data.decision || r.data.status || 'ERROR', reason: r.data.reason ?? null };
  }
  async function registerBinding(rec) {
    const r = await callCmp('crm', '/bindings', { ref: rec.ref, external_id: rec.external_id });
    const status = r.ok && r.data.status === 'BINDING_VERIFIED' ? 'VERIFIED' : r.http === 409 ? 'CONFLICT' : r.data.status === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'PENDING';
    q.recBinding.run(status, r.data.binding_version ?? null, r.data.reason ?? r.data.status ?? null, rec.id);
    log('crm', 'BINDING', status, { external_id: rec.external_id, ref: maskRef(rec.ref), cmp: r.data });
    return status;
  }

  // LIVE: CMP thật gửi webhook (X-CMP-Signature). Subject Reference có thể là REF hoặc External ID → tra cả hai.
  const handleLiveWebhook = createLiveWebhookHandler({
    config, db, q, log, tx,
    recordByReference: (integration, reference) => q.recByRef.get(integration, reference) ?? q.recByExt.get(integration, reference),
  });

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    if (!quiet) res.on('finish', () => req.path.startsWith('/webhooks') || req.path.startsWith('/api/ingest') ? console.log(`[T3] ${req.method} ${req.path} ${res.statusCode}`) : null);
    next();
  });

  // ================= Consent Webhook trực tiếp từ CMP =================
  app.post('/webhooks/cmp/:integration', express.raw({ type: '*/*', limit: '64kb' }), (req, res) => {
    const integ = INTEGRATIONS[req.params.integration];
    if (!integ) return res.status(404).json({ result: 'UNKNOWN_INTEGRATION' });
    if (config.mode !== 'MOCK') return handleLiveWebhook(req, res, integ);
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const eventId = req.get(H.id), ts = req.get(H.ts), sig = req.get(H.sig);
    const reject = (code) => {
      log(integ.id, 'WEBHOOK', `REJECTED_${code}`, { event_id: eventId ?? null });
      return res.status(401).json({ result: code });
    };
    if (!eventId || !ts || !sig) return reject('MISSING_HEADERS');
    if (!/^\d{9,11}$/.test(ts)) return reject('BAD_TIMESTAMP');
    if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > WINDOW_SEC) return reject('TIMESTAMP_OUT_OF_WINDOW');
    const expected = 'v1=' + crypto.createHmac('sha256', config.webhookSecrets[integ.id]).update(`${ts}.${eventId}.${raw}`).digest('hex');
    if (!safeEqual(sig, expected)) return reject('BAD_SIGNATURE');

    let evt;
    try { evt = JSON.parse(raw); } catch { return res.status(400).json({ result: 'BAD_JSON' }); }
    if (evt.event_id !== eventId || evt.t3_id !== integ.id) return res.status(400).json({ result: 'EVENT_MISMATCH' });
    if (!STATES.includes(evt.state) || !integ.purposes.includes(evt.purpose_code) || !Number.isInteger(evt.state_version) || typeof evt.subject_reference !== 'string' || !evt.subject_reference) {
      return res.status(400).json({ result: 'INVALID_EVENT' });
    }
    const prev = q.inboxGet.get(eventId);
    if (prev) {
      log(integ.id, 'WEBHOOK', 'ACK_DUPLICATE', { event_id: eventId });
      return res.json({ result: 'ACK_DUPLICATE', original: prev.result });
    }
    // Lưu bền vững trước khi trả 2xx.
    const result = tx(db, () => {
      const cur = q.stGet.get(integ.id, evt.subject_reference, evt.purpose_code);
      let out;
      if (cur && cur.state_version >= evt.state_version) out = 'STALE_IGNORED'; // không cho GRANTED cũ ghi đè WITHDRAWN mới
      else {
        q.stUpsert.run(integ.id, evt.subject_reference, evt.purpose_code, evt.state, evt.state_version, eventId);
        out = recordByReference(integ.id, evt.subject_reference) ? 'ACK_APPLIED' : 'ACK_PERSISTED_PENDING';
      }
      q.inboxIns.run(eventId, integ.id, evt.subject_reference, evt.purpose_code, evt.state, evt.state_version, out);
      return out;
    });
    const stop = result === 'ACK_APPLIED' && evt.state !== 'GRANTED';
    log(integ.id, 'WEBHOOK', result, {
      event_id: eventId, subject_reference: maskRef(evt.subject_reference), purpose: evt.purpose_code, state: evt.state, state_version: evt.state_version,
      ...(stop ? { processing: `Dừng xử lý ${evt.purpose_code}` } : {}),
    });
    res.json({ result });
  });

  app.use(express.json({ limit: '32kb' }));

  // ================= Dữ liệu nghiệp vụ + REF từ Customer Backend =================
  app.post('/api/ingest/:integration', async (req, res) => {
    const integ = INTEGRATIONS[req.params.integration];
    if (!integ) return res.status(404).json({ status: 'UNKNOWN_INTEGRATION' });
    if (!safeEqual(req.get('x-api-key'), config.ingestApiKey)) return res.status(401).json({ status: 'UNAUTHORIZED' });
    const ref = String(req.body?.ref || '');
    if (!/^REF-[A-Za-z0-9_-]{6,60}$/.test(ref)) return res.status(400).json({ status: 'INVALID_REF' });

    if (integ.id === 'analytics') {
      const local = q.stGet.get('analytics', ref, 'ANALYTICS');
      if (local && local.state !== 'GRANTED') {
        log('analytics', 'INGEST', 'DROPPED_LOCAL_STATE', { ref: maskRef(ref), state: local.state });
        return res.json({ status: 'DROPPED', reason: `LOCAL_STATE_${local.state}` });
      }
      let rec = q.recByRef.get('analytics', ref);
      const isNew = !rec;
      if (!rec) { q.recIns.run('analytics', ref, null, 'NOT_REQUIRED'); rec = q.recByRef.get('analytics', ref); }
      q.evIns.run(ref, String(req.body?.event || 'event').slice(0, 40), String(req.body?.path || '').slice(0, 200));
      const pending = isNew ? q.stFor.all('analytics', ref) : [];
      log('analytics', 'INGEST', isNew && pending.length ? 'ACCEPTED_PENDING_STATE_APPLIED' : 'ACCEPTED', { ref: maskRef(ref), event: req.body?.event, path: req.body?.path });
      return res.json({ status: 'ACCEPTED', record_id: rec.id });
    }

    // CRM (EXTERNAL_REF): lưu dữ liệu với mã riêng của T3, rồi đăng ký Binding (REF ↔ External ID) với CMP.
    const p = req.body?.profile || {};
    const clean = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    let rec = q.recByRef.get('crm', ref);
    if (!rec) {
      const ext = 'CRM-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      q.recIns.run('crm', ref, ext, 'PENDING');
      rec = q.recByRef.get('crm', ref);
    }
    const lastOrder = req.body?.last_order ? JSON.stringify({ code: String(req.body.last_order.code).slice(0, 40), total: Number(req.body.last_order.total) || 0 }) : null;
    q.recProfile.run(clean(p.name, 100), clean(p.email, 254), clean(p.phone, 20), lastOrder, rec.id);
    let binding = rec.binding_status;
    if (binding !== 'VERIFIED') binding = await registerBinding(rec);
    const pending = q.stFor.all('crm', rec.external_id);
    log('crm', 'INGEST', 'ACCEPTED', {
      external_id: rec.external_id, ref: maskRef(ref), fields: Object.keys(p).filter((k) => p[k]), source: req.body?.source ?? null,
      allowed_purposes: req.body?.allowed_purposes ?? [], binding, known_states: pending.length,
    });
    res.json({ status: 'ACCEPTED', external_id: rec.external_id, binding_status: binding });
  });

  // ================= Dashboard T3 =================
  const sameOrigin = (req, res, next) => {
    const o = req.get('origin');
    if (o) {
      let host = null;
      try { host = new URL(o).host; } catch { /* */ }
      if (host !== req.get('host')) return res.status(403).json({ status: 'FORBIDDEN_ORIGIN' });
    }
    next();
  };

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 't3', mode: config.mode }));

  app.get('/api/state', async (_req, res) => {
    let cmp = { reachable: false };
    if (config.mode === 'MOCK') {
      try {
        const r = await fetch(`${config.cmpBaseUrl}/api/health`, { signal: AbortSignal.timeout(1000) });
        cmp = { reachable: r.ok, url: config.cmpBaseUrl };
      } catch { cmp = { reachable: false, url: config.cmpBaseUrl }; }
    } else cmp = { reachable: null, status: 'NOT_CONFIGURED' };
    const counts = Object.fromEntries(q.evCount.all().map((r) => [r.ref, r.n]));
    const records = q.recAll.all().map((r) => ({
      id: r.id, integration: r.integration, ref: maskRef(r.ref), external_id: r.external_id, reference: maskRef(referenceOf(r)),
      name: r.name, email: maskEmail(r.email), phone: maskPhone(r.phone), binding_status: r.binding_status, binding_version: r.binding_version,
      binding_detail: r.binding_detail, last_order: r.last_order ? JSON.parse(r.last_order) : null, analytics_events: counts[r.ref] ?? 0,
      states: referenceOf(r) ? q.stFor.all(r.integration, referenceOf(r)) : [], updated_at: r.updated_at,
    }));
    const pending = q.stAll.all().filter((s) => !recordByReference(s.integration, s.subject_reference)).map((s) => ({ ...s, subject_reference: maskRef(s.subject_reference) }));
    res.json({
      mode: config.mode, cmp, integrations: Object.values(INTEGRATIONS), records, pending_states: pending,
      inbox: q.inboxRecent.all().map((i) => ({ ...i, subject_reference: maskRef(i.subject_reference) })),
      activity: q.actRecent.all().map((a) => ({ ...a, detail: a.detail ? JSON.parse(a.detail) : null })),
    });
  });

  const ACTION_PURPOSE = { email: 'EMAIL-MARKETING', sms: 'SMS-MARKETING', ads: 'THIRD_PARTY_ADVERTISING', analytics_report: 'ANALYTICS' };

  app.post('/api/actions', sameOrigin, async (req, res) => {
    const rec = q.recById.get(Number(req.body?.record_id));
    const action = String(req.body?.action || '');
    if (!rec) return res.status(404).json({ status: 'NOT_FOUND' });
    const done = (status, extra = {}) => {
      log(rec.integration, 'ACTION', status, { action, record: rec.external_id ?? maskRef(rec.ref), ...extra });
      return res.json({ status, action, ...extra });
    };

    if (action === 'unlink') {
      if (rec.integration !== 'crm') return res.status(400).json({ status: 'NOT_APPLICABLE' });
      const r = await callCmp('crm', '/bindings/unlink', { ref: rec.ref });
      if (r.ok) q.recBinding.run('UNLINKED', null, 'UNLINKED_BY_T3', rec.id);
      return done(r.ok ? 'UNLINKED' : r.data.status || 'ERROR', { cmp: r.data });
    }
    if (action === 'rebind') {
      if (rec.integration !== 'crm') return res.status(400).json({ status: 'NOT_APPLICABLE' });
      return done(await registerBinding(rec));
    }
    if (action === 'conflict_test') {
      // Mô phỏng xung đột định danh: gỡ binding hiện tại rồi thử gắn REF này vào External ID của bản ghi KHÁC.
      const other = db.prepare("SELECT * FROM records WHERE integration = 'crm' AND id <> ? AND binding_status = 'VERIFIED' LIMIT 1").get(rec.id);
      if (!other) return done('NEED_ANOTHER_VERIFIED_RECORD', { message: 'Cần ít nhất 2 khách CRM đã VERIFIED.' });
      await callCmp('crm', '/bindings/unlink', { ref: rec.ref });
      const r = await callCmp('crm', '/bindings', { ref: rec.ref, external_id: other.external_id });
      const status = r.http === 409 ? 'CONFLICT' : r.data.status || 'ERROR';
      q.recBinding.run(status === 'CONFLICT' ? 'CONFLICT' : rec.binding_status, null, r.data.reason ?? null, rec.id);
      return done(status, { cmp: r.data });
    }

    const purpose = ACTION_PURPOSE[action];
    if (!purpose || !INTEGRATIONS[rec.integration].purposes.includes(purpose)) return res.status(400).json({ status: 'INVALID_ACTION' });
    const reference = referenceOf(rec);
    // T3 KHÔNG thu thập consent cho quảng cáo → chỉ dựa vào Decision API (T08).
    if (action === 'ads') {
      const d = await decision(rec.integration, reference, purpose);
      return done(d.decision === 'ALLOW' ? 'ALLOWED' : 'BLOCKED', { purpose, check: 'DECISION_API_ONLY', decision: d });
    }
    if (rec.integration === 'crm' && rec.binding_status !== 'VERIFIED') return done('BLOCKED', { purpose, reason: `BINDING_${rec.binding_status}` });
    if (action === 'email' && !rec.email) return done('BLOCKED', { purpose, reason: 'NO_EMAIL_DATA' });
    if (action === 'sms' && !rec.phone) return done('BLOCKED', { purpose, reason: 'NO_PHONE_DATA' });
    const local = q.stGet.get(rec.integration, reference, purpose);
    if (local?.state !== 'GRANTED') return done('BLOCKED', { purpose, reason: `LOCAL_STATE_${local?.state ?? 'UNKNOWN'}` });
    const d = await decision(rec.integration, reference, purpose);
    if (d.decision !== 'ALLOW') return done('BLOCKED', { purpose, reason: `DECISION_${d.decision}`, decision: d });
    const target = action === 'email' ? maskEmail(rec.email) : action === 'sms' ? maskPhone(rec.phone) : maskRef(rec.ref);
    return done('ALLOWED', { purpose, message: `Đã mô phỏng ${action} tới ${target} (không gửi thật).`, local_state_version: local.state_version, decision: d });
  });

  app.post('/api/reset', sameOrigin, (_req, res) => {
    tx(db, () => { for (const t of ['records', 'consent_states', 'inbox', 'analytics_events', 'activity']) db.exec(`DELETE FROM ${t}`); });
    res.json({ status: 'OK' });
  });

  app.use(express.static(path.join(here, 'public'), { index: 'index.html' }));
  app.use((_req, res) => res.status(404).json({ status: 'NOT_FOUND' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ status: 'BAD_JSON' });
    console.error('[T3] Lỗi:', err?.message);
    res.status(500).json({ status: 'INTERNAL_ERROR' });
  });

  return { app, db, close: () => db.close() };
}
