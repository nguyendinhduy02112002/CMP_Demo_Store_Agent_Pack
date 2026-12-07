import { CONTRACT_INVENTORY } from './contracts.js';

/**
 * LIVE adapter skeleton. KHÔNG tự phát minh endpoint/schema CMP.
 * Mọi thao tác trả NOT_CONFIGURED (thiếu cấu hình) hoặc BLOCKED (thiếu contract đã kiểm chứng).
 * Không bao giờ fallback sang MOCK.
 */
export function createLiveAdapter({ config }) {
  const missingConfig = () => config.liveServerKeys.concat(config.livePublicKeys).filter((k) => !config.live[k]);
  const contractMissing = () => CONTRACT_INVENTORY.filter((c) => !c.verified).map((c) => c.id);

  function notAvailable(capability) {
    const missing = missingConfig();
    if (missing.length) {
      return { status: 'NOT_CONFIGURED', capability, missing_config: missing, message: 'LIVE chưa được cấu hình. Không fallback sang MOCK.' };
    }
    return { status: 'BLOCKED', capability, missing_contracts: contractMissing(), message: 'Chưa có contract CMP được phê duyệt cho chức năng này.' };
  }

  /** Chỉ kiểm tra khả năng kết nối mạng tới CMP_API_BASE_URL (không gọi endpoint contract nào). */
  async function probeReachability() {
    const base = config.live.CMP_API_BASE_URL;
    if (!base) return { reachable: null, detail: 'CMP_API_BASE_URL chưa cấu hình' };
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const started = Date.now();
    try {
      const r = await fetch(base, { method: 'HEAD', signal: ctrl.signal, redirect: 'manual' });
      return { reachable: true, http_status: r.status, latency_ms: Date.now() - started };
    } catch (e) {
      return { reachable: false, detail: e.name === 'AbortError' ? 'TIMEOUT' : 'CONNECTION_FAILED', latency_ms: Date.now() - started };
    } finally {
      clearTimeout(t);
    }
  }

  return {
    mode: 'LIVE',
    initialize: () => notAvailable('initialize'),
    async status() {
      const missing = missingConfig();
      const reach = await probeReachability();
      return {
        sdk: config.live.CMP_SDK_URL ? 'CONFIGURED_CONTRACT_UNVERIFIED' : 'NOT_CONFIGURED',
        api: missing.length ? 'NOT_CONFIGURED' : 'BLOCKED_CONTRACT_MISSING',
        reachability: reach,
        missing_config: missing,
        contract_verified: false,
        note: 'LIVE chỉ gọi contract đã kiểm chứng. Hiện chưa có contract → mọi chức năng LIVE bị chặn.',
      };
    },
    readConsent: () => notAvailable('readConsent'),
    submitConsent: () => notAvailable('submitConsent'),
    history: () => [],
    async checkDecision() {
      const r = notAvailable('checkDecision');
      return { decision: r.status, reason: r.status === 'NOT_CONFIGURED' ? 'LIVE_NOT_CONFIGURED' : 'CONTRACT_MISSING', detail: r };
    },
    verifyReceipt: () => {
      const r = notAvailable('verifyReceipt');
      return { valid: false, code: r.status, message: r.message };
    },
    jwks: () => null,
    currentState: () => null,
  };
}
