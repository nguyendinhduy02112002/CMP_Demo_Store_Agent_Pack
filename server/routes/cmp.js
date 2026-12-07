import { Router } from 'express';
import { publicConfig } from '../config.js';
import { resolveSubjectContext, publicSubject, maskRef } from '../cmp/subject.js';
import { PURPOSES, PURPOSE_CODES } from '../cmp/purposes.js';
import { decide } from '../cmp/decision.js';
import { str } from './validate.js';

/** Route phía store (dùng chung cho MOCK và LIVE qua adapter). */
export function cmpRoutes(ctx) {
  const { config, adapter, sessions, events, db, t3Transfer } = ctx;
  const r = Router();

  r.get('/config', (_req, res) => res.json(publicConfig(config)));

  r.get('/subject', (req, res) => {
    const s = resolveSubjectContext(req, sessions);
    res.json({ subject: publicSubject(s), mode: config.mode });
  });

  // Store backend xác minh receipt nhận từ CMP (SDK/browser). Subject kỳ vọng lấy từ session, không từ client.
  r.post('/receipts/verify', (req, res) => {
    const token = str(req.body?.receipt, 8192);
    const subject = resolveSubjectContext(req, sessions);
    const result = adapter.verifyReceipt(token, {
      expectedSub: subject.subject_ref,
      expectedTransactionId: str(req.body?.transaction_id, 100) || undefined,
    });
    const out = { valid: result.valid, code: result.code, message: result.message };
    if (result.valid) out.claims = { iss: result.claims.iss, jti: result.claims.jti, transaction_id: result.claims.transaction_id, exp: result.claims.exp, consents: result.claims.consents };
    events.log({ type: 'RECEIPT_VERIFY', status: result.code, subject: maskRef(subject.subject_ref), detail: { valid: result.valid } });
    res.status(result.valid ? 200 : result.code === 'NOT_CONFIGURED' || result.code === 'BLOCKED' ? 503 : 422).json(out);
  });

  // Người dùng kiểm tra decision cho chính mình (subject từ session).
  r.post('/decision', async (req, res) => {
    const purpose = str(req.body?.purpose, 60);
    if (!PURPOSE_CODES.has(purpose)) return res.status(400).json({ error: 'UNKNOWN_PURPOSE' });
    const d = await decide(adapter, resolveSubjectContext(req, sessions), purpose);
    res.json(d);
  });

  // Analytics (REF-02): browser chỉ gọi khi đã có consent, gửi kèm REF của T3 Analytics.
  // Backend gọi Decision + đối chiếu REF rồi mới chuyển sự kiện sang T3 Analytics (hệ thống riêng).
  r.post('/track', async (req, res) => {
    const subject = resolveSubjectContext(req, sessions);
    const path = str(req.body?.path, 200) || '/';
    const out = await t3Transfer.transfer({
      subject, integration: 'analytics', ref: str(req.body?.ref, 80) || null, reason: 'PAGE_VIEW',
      build: () => ({ event: 'page_view', path }),
    });
    res.status(out.status === 'SENT' ? 202 : 200).json({ status: out.status, decisions: out.decisions });
  });

  // Đồng bộ hồ sơ khách hàng đã đăng nhập sang T3 CRM (dữ liệu cá nhân + REF), chỉ phần được phép.
  r.post('/t3/crm-sync', async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập.' });
    const subject = resolveSubjectContext(req, sessions);
    const out = await t3Transfer.transfer({
      subject, integration: 'crm', ref: str(req.body?.ref, 80) || null, reason: 'PROFILE_SYNC',
      build: (allowed) => {
        const profile = t3Transfer.crmProfile(allowed, req.user);
        return Object.keys(profile).length ? { profile, source: 'PROFILE_SYNC' } : null;
      },
    });
    res.json(out);
  });

  // Cá nhân hóa mô phỏng: chỉ trả gợi ý khi PERSONALIZATION = ALLOW.
  r.get('/recommendations', async (req, res) => {
    const subject = resolveSubjectContext(req, sessions);
    const d = await decide(adapter, subject, 'PERSONALIZATION');
    if (!d.allowed) return res.json({ status: d.decision, reason: d.reason, items: [] });
    const cats = req.user
      ? db.prepare(`SELECT DISTINCT p.category_id FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE o.user_id = ?`).all(req.user.id).map((x) => x.category_id)
      : [];
    const rows = cats.length
      ? db.prepare(`SELECT id FROM products WHERE category_id IN (${cats.map(() => '?').join(',')}) ORDER BY rating DESC LIMIT 4`).all(...cats)
      : db.prepare('SELECT id FROM products ORDER BY rating DESC, id LIMIT 4').all();
    res.json({ status: 'ALLOW', basis: cats.length ? 'ORDER_HISTORY' : 'TOP_RATED', product_ids: rows.map((x) => x.id) });
  });

  return r;
}

/** MOCK CMP API nội bộ — chỉ mount khi APP_MODE=MOCK. Không phải CMP API. */
export function mockCmpRoutes({ adapter, sessions, events }) {
  const r = Router();
  r.get('/purposes', (_req, res) => res.json({ purposes: PURPOSES, mock: true }));
  r.get('/jwks.json', (_req, res) => res.json(adapter.jwks()));

  r.get('/consents', (req, res) => {
    const s = resolveSubjectContext(req, sessions);
    res.json({ ...adapter.readConsent(s), subject: publicSubject(s) });
  });

  r.get('/history', (req, res) => {
    const s = resolveSubjectContext(req, sessions);
    res.json({ history: adapter.history(s), subject: publicSubject(s) });
  });

  r.post('/consents', (req, res) => {
    const choices = req.body?.choices;
    if (!choices || typeof choices !== 'object' || Array.isArray(choices)) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'choices phải là object { PURPOSE: boolean }.' });
    }
    const source = ['MOCK_BANNER', 'MOCK_PREFERENCES', 'PRIVACY_CENTER', 'CHECKOUT_OPTIN'].includes(req.body?.source) ? req.body.source : 'MOCK_BANNER';
    const s = resolveSubjectContext(req, sessions);
    const result = adapter.submitConsent(s, choices, source);
    for (const c of result.changes) {
      events.log({ type: 'CONSENT', status: c.state, subject: maskRef(s.subject_ref), purpose: c.purpose, detail: { version: c.version, previous: c.previous, source, identity_mode: s.identity_mode, transaction_id: result.transaction_id } });
    }
    res.json({ ...result, consents: adapter.readConsent(s).purposes, subject: publicSubject(s) });
  });
  return r;
}
