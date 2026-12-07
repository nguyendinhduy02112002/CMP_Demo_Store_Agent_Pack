import { decide, simStatus } from '../cmp/decision.js';
import { maskRef } from '../cmp/subject.js';

/**
 * Simulator hành động phụ thuộc mục đích. KHÔNG gửi dữ liệu tới dịch vụ thật nào:
 * chỉ ghi event cục bộ mô tả việc "sẽ xảy ra" nếu được phép.
 */
export const SIMULATORS = {
  analytics: { purpose: 'ANALYTICS', label: 'Gửi sự kiện analytics', done: 'Đã ghi sự kiện analytics (mô phỏng cục bộ).' },
  personalization: { purpose: 'PERSONALIZATION', label: 'Tính gợi ý cá nhân hóa', done: 'Đã tạo gợi ý cá nhân hóa (mô phỏng).' },
  email: { purpose: 'EMAIL-MARKETING', label: 'Gửi email khuyến mãi', done: 'Đã mô phỏng gửi email (không gửi thật).' },
  sms: { purpose: 'SMS-MARKETING', label: 'Gửi SMS khuyến mãi', done: 'Đã mô phỏng gửi SMS (không gửi thật).' },
  ads: { purpose: 'THIRD_PARTY_ADVERTISING', label: 'Chia sẻ tín hiệu quảng cáo', done: 'Đã mô phỏng chia sẻ cho đối tác quảng cáo (không gửi thật).' },
  order_processing: { purpose: 'ORDER_PROCESSING', label: 'Xử lý đơn hàng (thiết yếu)', done: 'Xử lý thiết yếu — không phụ thuộc consent marketing.' },
};

export async function runSimulator({ adapter, events }, action, subject, { eventType = 'SIMULATOR' } = {}) {
  const sim = SIMULATORS[action];
  if (!sim) return { status: 'ERROR', reason: 'UNKNOWN_ACTION' };
  const d = await decide(adapter, subject, sim.purpose);
  const status = simStatus(d);
  const result = {
    action,
    purpose: sim.purpose,
    status,
    message: status === 'ALLOWED' ? sim.done : status === 'BLOCKED' ? `Bị chặn: ${d.reason}` : status === 'NOT_CONFIGURED' ? 'LIVE chưa cấu hình/contract — không chạy.' : `Lỗi (${d.reason}) — fail closed, không chạy.`,
    decision: { decision: d.decision, reason: d.reason, state_version: d.state_version ?? null, latency_ms: d.latency_ms, correlation_id: d.correlation_id },
  };
  events.log({ type: eventType, status, subject: maskRef(subject?.subject_ref), purpose: sim.purpose, detail: { action, decision: d.decision, reason: d.reason }, correlationId: d.correlation_id });
  return result;
}
