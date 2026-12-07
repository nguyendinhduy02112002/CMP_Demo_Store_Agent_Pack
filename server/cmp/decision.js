import { newCorrelationId } from './events.js';

export const DECISION_TIMEOUT_MS = 1500;

/**
 * Gọi checkDecision với timeout. Fail closed: chỉ decision === 'ALLOW' mới được phép chạy.
 * Kết quả: ALLOW | DENY | ERROR | NOT_CONFIGURED | BLOCKED
 */
export async function decide(adapter, subject, purpose, { timeoutMs = DECISION_TIMEOUT_MS, t3Id } = {}) {
  const correlation_id = newCorrelationId();
  const started = Date.now();
  let timer;
  try {
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(Object.assign(new Error('DECISION_TIMEOUT'), { code: 'TIMEOUT' })), timeoutMs);
    });
    const r = await Promise.race([adapter.checkDecision(subject, purpose, { t3Id }), timeout]);
    const decision = ['ALLOW', 'DENY', 'NOT_CONFIGURED', 'BLOCKED'].includes(r?.decision) ? r.decision : 'ERROR';
    return { ...r, decision, purpose, correlation_id, latency_ms: Date.now() - started, allowed: decision === 'ALLOW' };
  } catch (e) {
    return {
      decision: 'ERROR',
      reason: e.code === 'TIMEOUT' ? 'TIMEOUT' : 'UPSTREAM_ERROR',
      http_status: e.httpStatus ?? null,
      purpose,
      correlation_id,
      latency_ms: Date.now() - started,
      allowed: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Map decision → trạng thái hiển thị cho simulator. */
export const simStatus = (d) =>
  d.decision === 'ALLOW' ? 'ALLOWED' : d.decision === 'DENY' || d.decision === 'BLOCKED' ? 'BLOCKED' : d.decision === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'ERROR';
