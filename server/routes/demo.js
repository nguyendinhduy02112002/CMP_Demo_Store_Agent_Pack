import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAdmin } from '../auth/session.js';
import { resolveSubjectContext, publicSubject, maskRef, maskEmail, NS_CUSTOMER, NS_ANONYMOUS } from '../cmp/subject.js';
import { PURPOSE_CODES, PURPOSES } from '../cmp/purposes.js';
import { CONTRACT_INVENTORY } from '../cmp/contracts.js';
import { decide } from '../cmp/decision.js';
import { signMockWebhook } from '../cmp/webhook.js';
import { runSimulator, SIMULATORS } from '../simulators/index.js';
import { tx } from '../db/index.js';
import { str } from './validate.js';

const FAULTS = ['NONE', 'TIMEOUT', 'ERROR'];

/** Demo console API — chỉ admin demo (kiểm tra role ở server). */
export function demoRoutes(ctx) {
  const { db, config, adapter, sessions, events, settings, mockT3, t3Transfer } = ctx;
  const r = Router();
  r.use(requireAdmin);

  const userQ = db.prepare('SELECT id, name, email, role, subject_ref FROM users WHERE id = ?');

  /** Chọn subject mục tiêu trong console (back-office). Không dùng cho storefront. */
  function resolveTarget(req, target) {
    if (!target || target.kind === 'self') return resolveSubjectContext(req, sessions);
    if (target.kind === 'user') {
      const u = userQ.get(Number(target.userId));
      return u ? { identity_mode: 'AUTHENTICATED', subject_namespace: NS_CUSTOMER, subject_ref: u.subject_ref } : null;
    }
    if (target.kind === 'anon') {
      const ref = str(target.ref, 80);
      const ok = db.prepare('SELECT 1 FROM mock_consents WHERE subject_namespace = ? AND subject_ref = ? LIMIT 1').get(NS_ANONYMOUS, ref);
      return ok ? { identity_mode: 'ANONYMOUS', subject_namespace: NS_ANONYMOUS, subject_ref: ref } : null;
    }
    return null;
  }

  r.get('/status', async (req, res) => {
    const [adapterStatus, t3Health] = await Promise.all([adapter.status(), t3Transfer.health()]);
    const configPresent = {};
    for (const k of [...config.livePublicKeys, ...config.liveServerKeys]) configPresent[k] = !!config.live[k];
    const count = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    res.json({
      mode: config.mode,
      adapter: adapterStatus,
      t3_service: t3Health,
      config_present: configPresent, // chỉ boolean, không trả giá trị
      contracts: CONTRACT_INVENTORY,
      decision_fault: settings.get('decision_fault', 'NONE'),
      session_secret_weak: config.weakSessionSecret,
      current_subject: publicSubject(resolveSubjectContext(req, sessions)),
      purposes: PURPOSES,
      simulators: Object.entries(SIMULATORS).map(([id, s]) => ({ id, purpose: s.purpose, label: s.label })),
      counts: {
        mock_consents: count('mock_consents'), mock_subject_refs: count('mock_subject_refs'), mock_deliveries: count('mock_deliveries'),
        demo_events: count('demo_events'), receipt_jti: count('receipt_jti'), orders: count('orders'), users: count('users'),
      },
    });
  });

  r.get('/events', (req, res) => res.json({ events: events.recent(req.query.limit) }));

  r.get('/subjects', (_req, res) => {
    const users = db.prepare('SELECT id, name, email, role, subject_ref FROM users ORDER BY id').all().map((u) => ({
      kind: 'user', userId: u.id, label: `${u.name} (${maskEmail(u.email)})`, role: u.role, subject_ref_masked: maskRef(u.subject_ref),
    }));
    const anons = db.prepare(`SELECT subject_ref, MAX(created_at) AS last FROM mock_consents WHERE subject_namespace = ? GROUP BY subject_ref ORDER BY last DESC LIMIT 10`).all(NS_ANONYMOUS)
      .map((a) => ({ kind: 'anon', ref: a.subject_ref, label: `Khách ẩn danh ${maskRef(a.subject_ref)}`, subject_ref_masked: maskRef(a.subject_ref) }));
    res.json({ subjects: [...users, ...anons] });
  });

  r.get('/subject-state', (req, res) => {
    const target = req.query.kind ? { kind: req.query.kind, userId: req.query.userId, ref: req.query.ref } : null;
    const s = resolveTarget(req, target);
    if (!s) return res.status(404).json({ error: 'SUBJECT_NOT_FOUND' });
    const consent = adapter.readConsent(s);
    const refs = consent.refs ? Object.fromEntries(Object.entries(consent.refs).map(([k, v]) => [k, maskRef(v)])) : {};
    res.json({ subject: publicSubject(s), consent: { ...consent, refs }, history: adapter.history(s).slice(0, 30) });
  });

  // Phía MOCK CMP: cấu hình T3, REF, binding, trạng thái giao webhook.
  r.get('/cmp-t3', (_req, res) => {
    if (!mockT3) return res.json({ status: 'NOT_CONFIGURED', message: 'LIVE: dữ liệu tích hợp T3 nằm trên CMP thật (chưa có contract).' });
    res.json(mockT3.overview(30));
  });

  r.post('/actions', async (req, res) => {
    const action = str(req.body?.action, 40);
    const target = req.body?.target;
    const needSubject = () => {
      const s = resolveTarget(req, target);
      if (!s) res.status(404).json({ error: 'SUBJECT_NOT_FOUND', message: 'Không tìm thấy chủ thể.' });
      return s;
    };

    switch (action) {
      case 'simulate': {
        const sim = str(req.body?.simulator, 30);
        if (!SIMULATORS[sim]) return res.status(400).json({ error: 'UNKNOWN_SIMULATOR' });
        const s = needSubject();
        if (!s) return;
        return res.json(await runSimulator(ctx, sim, s));
      }
      case 'check_decision': {
        const purpose = str(req.body?.purpose, 60);
        if (!PURPOSE_CODES.has(purpose)) return res.status(400).json({ error: 'UNKNOWN_PURPOSE' });
        const s = needSubject();
        if (!s) return;
        const d = await decide(adapter, s, purpose);
        events.log({ type: 'DECISION_CHECK', status: d.decision, subject: maskRef(s.subject_ref), purpose, detail: { reason: d.reason, latency_ms: d.latency_ms }, correlationId: d.correlation_id });
        return res.json(d);
      }
      case 'set_fault': {
        const fault = str(req.body?.fault, 20);
        if (!FAULTS.includes(fault)) return res.status(400).json({ error: 'INVALID_FAULT' });
        settings.set('decision_fault', fault);
        events.log({ type: 'FAULT_INJECTION', status: fault });
        return res.json({ decision_fault: fault });
      }
      case 'delivery_flush': {
        if (!mockT3) return res.json({ status: 'NOT_CONFIGURED' });
        await mockT3.flush({ force: true });
        return res.json({ status: 'OK', deliveries: mockT3.overview(10).deliveries });
      }
      case 'webhook_fixture':
        return res.json(await webhookFixture(req));
      case 'receipt_fixture':
        return res.json(receiptFixture(req));
      case 'reset':
        return res.json(reset(req));
      default:
        return res.status(400).json({ error: 'UNKNOWN_ACTION' });
    }
  });

  // ---------- Webhook fixtures (MOCK) — gửi HTTP thật tới webhook của t3-service (integration analytics, CMP_REF) ----------
  async function webhookFixture(req) {
    if (!mockT3) return { status: 'NOT_CONFIGURED', message: 'Webhook fixture chỉ có ở MOCK. LIVE cần contract webhook.' };
    const variant = str(req.body?.variant, 30);
    const integ = mockT3.byId.analytics;
    const ref = 'REF-fixture-' + crypto.randomBytes(4).toString('hex');
    const mkEvent = (state, version) => ({
      event_id: 'evt-fixture-' + crypto.randomUUID(), event_type: 'consent.state_changed', occurred_at: new Date().toISOString(),
      t3_id: integ.id, reference_mode: integ.reference_mode, subject_reference: ref, purpose_code: 'ANALYTICS', state, state_version: version, fixture: true,
    });
    const send = async (evt, { secret = integ.secret, ts, tamper = false } = {}) => {
      const raw = JSON.stringify(evt);
      const headers = { 'content-type': 'application/json', ...signMockWebhook(secret, raw, evt.event_id, ts) };
      const body = tamper ? raw.replace(`"state":"${evt.state}"`, '"state":"GRANTED"') : raw;
      try {
        const resp = await fetch(integ.webhook_url, { method: 'POST', headers, body, signal: AbortSignal.timeout(3000) });
        return { event_id: evt.event_id, state: evt.state, state_version: evt.state_version, http_status: resp.status, response: await resp.json().catch(() => null) };
      } catch {
        return { event_id: evt.event_id, http_status: null, response: { error: 'T3_UNREACHABLE' } };
      }
    };
    const steps = [];
    switch (variant) {
      case 'valid': steps.push(await send(mkEvent('GRANTED', 1))); break;
      case 'bad_signature': steps.push(await send(mkEvent('WITHDRAWN', 2), { secret: 'wrong-secret' })); break;
      case 'tampered_body': steps.push(await send(mkEvent('WITHDRAWN', 2), { tamper: true })); break;
      case 'expired': steps.push(await send(mkEvent('WITHDRAWN', 2), { ts: Math.floor(Date.now() / 1000) - 10 * 60 })); break;
      case 'duplicate': { const e = mkEvent('REJECTED', 1); steps.push(await send(e)); steps.push(await send(e)); break; }
      case 'out_of_order':
        // WITHDRAWN mới (v2) đến trước, GRANTED cũ (v1) đến sau → T3 phải bỏ qua.
        steps.push(await send(mkEvent('WITHDRAWN', 2)));
        steps.push(await send(mkEvent('GRANTED', 1)));
        break;
      default: return { status: 'ERROR', message: 'Biến thể không hợp lệ.' };
    }
    events.log({ type: 'WEBHOOK_FIXTURE', status: variant, detail: { target: integ.webhook_url, http: steps.map((s) => s.http_status) } });
    return { status: 'OK', variant, target: integ.webhook_url, subject_reference: ref, fixture_format: 'MOCK_INTERNAL (không phải contract CMP)', steps };
  }

  // ---------- Receipt fixtures (MOCK) — T09 ----------
  function receiptFixture(req) {
    if (config.mode !== 'MOCK') return { status: 'NOT_CONFIGURED', message: 'Receipt fixture chỉ có ở MOCK. LIVE cần contract receipt/JWKS.' };
    const s = resolveSubjectContext(req, sessions);
    const now = Math.floor(Date.now() / 1000);
    const verify = (token) => {
      const v = adapter.verifyReceipt(token, { expectedSub: s.subject_ref });
      events.log({ type: 'RECEIPT_VERIFY', status: v.code, subject: maskRef(s.subject_ref), detail: { fixture: req.body?.variant } });
      return { valid: v.valid, code: v.code, message: v.message };
    };
    const variant = str(req.body?.variant, 30);
    const good = () => adapter.issueFixtureReceipt(s, {});
    let results;
    switch (variant) {
      case 'valid': results = [verify(good())]; break;
      case 'replay': { const t = good(); results = [verify(t), verify(t)]; break; }
      case 'bad_signature': { const t = good(); const sig = t.split('.')[2]; const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1); results = [verify(t.split('.').slice(0, 2).join('.') + '.' + flipped)]; break; }
      case 'bad_audience': results = [verify(adapter.issueFixtureReceipt(s, { aud: 'another-app' }))]; break;
      case 'expired': results = [verify(adapter.issueFixtureReceipt(s, { iat: now - 7200, exp: now - 3600 }))]; break;
      case 'wrong_subject': results = [verify(adapter.issueFixtureReceipt(s, { sub: 'cus-someone-else' }))]; break;
      case 'alg_none': {
        const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
        results = [verify(`${h}.${good().split('.')[1]}.`)];
        break;
      }
      default: return { status: 'ERROR', message: 'Biến thể không hợp lệ.' };
    }
    return { status: 'OK', variant, results };
  }

  // ---------- Reset local demo (chỉ dữ liệu của web store + mock CMP; T3 có nút reset riêng) ----------
  function reset(req) {
    const cleared = [];
    tx(db, () => {
      db.exec('DELETE FROM demo_events'); cleared.push('demo_events');
      settings.set('decision_fault', 'NONE'); cleared.push('decision_fault');
      if (config.mode === 'MOCK') {
        // Chỉ dữ liệu MOCK cục bộ — không phải evidence CMP thật.
        for (const t of ['mock_deliveries', 'mock_bindings', 'mock_binding_versions', 'mock_subject_refs', 'mock_consents', 'receipt_jti']) {
          db.exec(`DELETE FROM ${t}`);
          cleared.push(t);
        }
      }
      db.prepare('DELETE FROM sessions WHERE user_id IS NULL AND id <> ?').run(req.session?.id ?? '');
      cleared.push('guest sessions');
    });
    events.log({ type: 'DEMO_RESET', status: 'DONE', detail: { cleared, cmp_evidence_deleted: false } });
    return {
      status: 'OK', cleared,
      kept: config.mode === 'LIVE' ? ['Mọi evidence CMP thật (không bao giờ bị xóa)', 'orders', 'users'] : ['orders', 'users', 'products'],
      note: 'Dữ liệu của hệ thống T3 (t3-service) là hệ thống riêng — reset tại dashboard T3.',
    };
  }

  return r;
}
