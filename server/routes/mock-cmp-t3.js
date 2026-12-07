import { Router } from 'express';
import { safeEqual } from '../auth/session.js';
import { decide } from '../cmp/decision.js';
import { PURPOSE_CODES } from '../cmp/purposes.js';
import { maskRef } from '../cmp/subject.js';

/**
 * MOCK CMP — API dành cho hệ thống T3 (sơ đồ: "T3 <-> Binding / Decision API").
 * Xác thực: `Authorization: Bearer <MOCK_T3_API_KEY>` + `X-Mock-T3-Id`. Không dùng session/CSRF của web.
 * Đường dẫn và schema là fixture nội bộ, KHÔNG phải contract CMP.
 */
export function mockCmpT3Routes({ config, adapter, mockT3, events }) {
  const r = Router();
  r.use((req, res, next) => {
    const auth = req.get('authorization') || '';
    const t3Id = req.get('x-mock-t3-id');
    if (!auth.startsWith('Bearer ') || !safeEqual(auth.slice(7), config.t3.cmpApiKey) || !mockT3.byId[t3Id]) {
      return res.status(401).json({ status: 'UNAUTHORIZED' });
    }
    req.t3Id = t3Id;
    next();
  });

  r.post('/bindings', (req, res) => {
    const out = mockT3.bind(req.t3Id, req.body?.ref, req.body?.external_id);
    res.status(out.http).json(out.body);
  });

  r.post('/bindings/unlink', (req, res) => {
    const out = mockT3.unbind(req.t3Id, req.body?.ref);
    res.status(out.http).json(out.body);
  });

  // Decision API cho T3: tham chiếu là REF (CMP_REF) hoặc External ID đã binding (EXTERNAL_REF).
  r.post('/decision', async (req, res) => {
    const purpose = String(req.body?.purpose || '');
    if (!PURPOSE_CODES.has(purpose)) return res.status(400).json({ status: 'UNKNOWN_PURPOSE' });
    const resolved = mockT3.resolveReference(req.t3Id, String(req.body?.subject_reference || ''));
    if (!resolved) {
      events.log({ type: 'T3_DECISION', status: 'DENY', purpose, detail: { t3: req.t3Id, reason: 'SUBJECT_UNRESOLVED' } });
      return res.json({ decision: 'DENY', reason: 'SUBJECT_UNRESOLVED' });
    }
    const d = await decide(adapter, { subject_namespace: resolved.subject_namespace, subject_ref: resolved.subject_ref }, purpose);
    events.log({ type: 'T3_DECISION', status: d.decision, purpose, subject: maskRef(resolved.ref), detail: { t3: req.t3Id, reason: d.reason }, correlationId: d.correlation_id });
    res.status(d.decision === 'ERROR' ? 503 : 200).json({ decision: d.decision, reason: d.reason, state_version: d.state_version ?? null, correlation_id: d.correlation_id });
  });

  return r;
}
