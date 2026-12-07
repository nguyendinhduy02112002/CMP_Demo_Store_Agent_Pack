import { decide } from '../cmp/decision.js';
import { maskRef } from '../cmp/subject.js';

/**
 * Customer Backend → T3 (sơ đồ REF-02 / REF-00 giai đoạn 3):
 *  1. Nhận Business Request + REF từ web/app.
 *  2. Xác thực người dùng (session) và gọi Decision API cho từng purpose liên quan.
 *  3. Đối chiếu REF từ app với Subject Reference do CMP trả về (không tin REF từ browser).
 *  4. Chỉ gửi dữ liệu cần thiết cho purpose được ALLOW. Lỗi/timeout → fail closed, không gửi.
 * Kênh BE → T3 là tích hợp nội bộ của khách hàng (không phải CMP API) — dùng API key riêng.
 */
export const T3_PURPOSES = {
  analytics: ['ANALYTICS'],
  crm: ['EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING'],
};

export function createT3Transfer({ config, adapter, events }) {
  async function post(integration, body) {
    try {
      const r = await fetch(`${config.t3.serviceUrl.replace(/\/$/, '')}/api/ingest/${integration}`, {
        method: 'POST',
        signal: AbortSignal.timeout(3000),
        headers: { 'content-type': 'application/json', 'x-api-key': config.t3.ingestApiKey },
        body: JSON.stringify(body),
      });
      const data = await r.json().catch(() => null);
      return { ok: r.ok, http_status: r.status, data };
    } catch (e) {
      return { ok: false, http_status: null, data: { error: e.name === 'TimeoutError' ? 'TIMEOUT' : 'T3_UNREACHABLE' } };
    }
  }

  /**
   * @param subject   subject context từ session
   * @param integration 'analytics' | 'crm'
   * @param ref       REF do app gửi lên (nhận từ CMP SDK)
   * @param build(allowedPurposes) → payload dữ liệu đã tối thiểu hóa, hoặc null nếu không có gì để gửi
   */
  async function transfer({ subject, integration, ref, build, reason }) {
    const purposes = T3_PURPOSES[integration];
    const decisions = await Promise.all(purposes.map((p) => decide(adapter, subject, p, { t3Id: integration })));
    const allowed = decisions.filter((d) => d.allowed).map((d) => d.purpose);
    const summary = decisions.map((d) => ({ purpose: d.purpose, decision: d.decision, reason: d.reason }));
    const log = (status, detail = {}) => {
      events.log({ type: 'BE_TO_T3', status, subject: maskRef(ref || subject.subject_ref), detail: { t3: integration, reason, decisions: summary, ...detail } });
      return { status, integration, decisions: summary, ...detail };
    };

    if (allowed.length === 0) {
      const errored = decisions.some((d) => ['ERROR', 'NOT_CONFIGURED', 'BLOCKED'].includes(d.decision));
      return log(errored ? decisions.find((d) => d.decision !== 'DENY').decision : 'BLOCKED');
    }
    const cmpRef = decisions.find((d) => d.allowed)?.t3_reference ?? null;
    if (!ref || typeof ref !== 'string') return log('MISSING_REF');
    if (!cmpRef || cmpRef !== ref) return log('REF_MISMATCH'); // REF không thuộc ngữ cảnh tin cậy
    const payload = build(allowed);
    if (!payload) return log('NOTHING_TO_SEND', { allowed });
    const r = await post(integration, { ref, allowed_purposes: allowed, ...payload });
    return log(r.ok ? 'SENT' : 'T3_ERROR', { allowed, fields: Object.keys(payload.profile ?? payload).filter((k) => k !== 'ref'), t3_http_status: r.http_status, t3_result: r.data?.status ?? r.data?.error ?? null });
  }

  /** Tối thiểu hóa dữ liệu CRM: email chỉ khi EMAIL-MARKETING, SĐT chỉ khi SMS-MARKETING. */
  function crmProfile(allowed, { name, email, phone }) {
    const profile = {};
    if (allowed.includes('EMAIL-MARKETING') && email) profile.email = email;
    if (allowed.includes('SMS-MARKETING') && phone) profile.phone = phone;
    if (Object.keys(profile).length || allowed.includes('THIRD_PARTY_ADVERTISING')) profile.name = name;
    return profile;
  }

  async function health() {
    try {
      const r = await fetch(`${config.t3.serviceUrl.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(1500) });
      return { reachable: r.ok, url: config.t3.serviceUrl, ...(await r.json().catch(() => ({}))) };
    } catch {
      return { reachable: false, url: config.t3.serviceUrl };
    }
  }

  return { transfer, crmProfile, health };
}
