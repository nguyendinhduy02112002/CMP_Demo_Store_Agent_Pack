import { AdapterUnavailableError, type CmpClientAdapter, type ConsentSnapshot, type Purpose, type Unavailable } from './adapter';

/**
 * LIVE adapter — CMP Web SDK v1 (`/sdk/v1/cmp.js`, contractVersion 1).
 * Chỉ dùng API công khai mà SDK gắn lên `window.CMP` (đọc từ source SDK):
 *   ready (Promise), getConsentState(), hasConsent(code), on(event, cb) → unsubscribe, openPreferences().
 * Banner / hộp tùy chọn do SDK tự vẽ và tự gửi consent lên CMP. Demo KHÔNG tự gọi API CMP,
 * KHÔNG fallback MOCK. Phạm vi hiện tại: chỉ luồng thu thập consent (banner → submit).
 */

interface CmpSavedState {
  version: number;
  savedAt: number;
  decisions: Record<string, 'ACCEPTED' | 'REJECTED'>;
}
interface CmpSdk {
  ready: Promise<unknown>;
  getConsentState(): CmpSavedState | null;
  hasConsent(code: string): boolean;
  on(event: 'ready' | 'error' | 'consent:change', cb: (v: unknown) => void): () => void;
  openPreferences(): Promise<unknown>;
}
declare global {
  interface Window { CMP?: CmpSdk }
}

const REQUIRED = ['CMP_SDK_URL', 'CMP_SDK_API_BASE', 'CMP_BANNER_KEY'] as const;
const READY_TIMEOUT_MS = 10_000;

let loading: Promise<CmpSdk> | null = null;

function loadSdk(src: string, apiBase: string, bannerKey: string): Promise<CmpSdk> {
  if (loading) return loading;
  loading = new Promise<CmpSdk>((resolve, reject) => {
    const s = document.createElement('script');
    // SDK đọc cấu hình từ document.currentScript → phải giữ đúng các data-attribute của mã nhúng.
    s.src = src;
    s.async = true;
    s.setAttribute('data-api-base', apiBase);
    s.setAttribute('data-banner-key', bannerKey);
    s.setAttribute('data-cmp-loader', 'live');
    const timer = setTimeout(() => reject(new Error('CMP SDK không sẵn sàng sau 10 giây (kiểm tra CMP server, CORS/domain được phép).')), READY_TIMEOUT_MS);
    s.onerror = () => { clearTimeout(timer); reject(new Error(`Không tải được CMP SDK từ ${src}.`)); };
    s.onload = () => {
      const sdk = window.CMP;
      if (!sdk?.ready) { clearTimeout(timer); reject(new Error('Script đã tải nhưng không có window.CMP.')); return; }
      sdk.ready.then(
        () => { clearTimeout(timer); resolve(sdk); },
        (e: unknown) => { clearTimeout(timer); reject(new Error(`CMP SDK lỗi khởi tạo: ${(e as Error)?.message ?? e}`)); },
      );
    };
    document.head.appendChild(s);
  });
  // Cho phép thử lại (nút "Thử lại") nếu lần tải trước thất bại.
  loading.catch(() => { loading = null; document.querySelector('script[data-cmp-loader="live"]')?.remove(); });
  return loading;
}

function toSnapshot(saved: CmpSavedState | null): ConsentSnapshot {
  const updated = saved?.savedAt ? new Date(saved.savedAt).toISOString() : null;
  const purposes: Purpose[] = Object.entries(saved?.decisions ?? {}).map(([code, d]) => ({
    code,
    name: code,
    basis: 'CONSENT',
    description: 'Mã consent do CMP cấu hình trên banner.',
    state: d === 'ACCEPTED' ? 'GRANTED' : 'REJECTED',
    version: saved?.version ?? 0,
    updated_at: updated,
  }));
  return { purposes, has_decision: !!saved, subject: null, refs: {} };
}

export function createLiveAdapter(live: Record<string, string | null> | undefined): CmpClientAdapter {
  const missing = REQUIRED.filter((k) => !live?.[k]);
  const notConfigured: Unavailable = {
    status: 'NOT_CONFIGURED',
    message: 'LIVE chưa cấu hình CMP SDK. Banner/consent không khả dụng (không fallback sang MOCK).',
    missing: [...missing],
  };
  let sdk: CmpSdk | null = null;

  return {
    mode: 'LIVE',
    rendersOwnUi: true,
    async initialize() {
      if (missing.length) return notConfigured;
      sdk = await loadSdk(live!.CMP_SDK_URL!, live!.CMP_SDK_API_BASE!, live!.CMP_BANNER_KEY!);
      return { ok: true };
    },
    async readConsent() {
      if (!sdk) throw new AdapterUnavailableError(notConfigured);
      return toSnapshot(sdk.getConsentState());
    },
    async submitConsent() {
      // Consent chỉ được gửi qua UI của CMP SDK (SDK không công khai API submit).
      throw new Error('Ở LIVE, lựa chọn được ghi nhận qua banner/hộp tùy chọn của CMP.');
    },
    openPreferences() {
      sdk?.openPreferences().catch(() => {});
    },
    onChange(cb) {
      if (!sdk) return () => {};
      return sdk.on('consent:change', () => cb());
    },
  };
}
