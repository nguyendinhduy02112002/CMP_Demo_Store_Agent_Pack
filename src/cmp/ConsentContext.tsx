import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../features/AuthContext';
import { createMockAdapter } from './mockAdapter';
import { createLiveAdapter } from './liveAdapter';
import type { AppMode, CmpClientAdapter, ConsentSnapshot, ReceiptCheck, SubmitResult, Unavailable } from './adapter';

type Status = 'loading' | 'ready' | 'error' | 'unavailable';

interface ConsentCtx {
  mode: AppMode | null;
  status: Status;
  error: string | null;
  unavailable: Unavailable | null;
  snapshot: ConsentSnapshot | null;
  lastReceipt: ReceiptCheck | null;
  saving: boolean;
  bannerVisible: boolean;
  prefsOpen: boolean;
  isGranted(code: string): boolean;
  openPreferences(): void;
  closePreferences(): void;
  acceptAll(): Promise<SubmitResult | null>;
  rejectAll(): Promise<SubmitResult | null>;
  save(choices: Record<string, boolean>, source?: string): Promise<SubmitResult | null>;
  refresh(): Promise<void>;
}

const Ctx = createContext<ConsentCtx | null>(null);
const CRM_PURPOSES = ['EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING'];

export function ConsentProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [mode, setMode] = useState<AppMode | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<Unavailable | null>(null);
  const [snapshot, setSnapshot] = useState<ConsentSnapshot | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ReceiptCheck | null>(null);
  const [saving, setSaving] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const adapterRef = useRef<CmpClientAdapter | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  useEffect(() => () => unsubRef.current?.(), []);

  const load = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      if (!adapterRef.current) {
        const cfg = await api.get<{ mode: AppMode; live?: Record<string, string | null> }>('/api/cmp/config');
        setMode(cfg.mode);
        adapterRef.current = cfg.mode === 'MOCK' ? createMockAdapter(() => setPrefsOpen(true)) : createLiveAdapter(cfg.live);
      }
      const a = adapterRef.current;
      const init = await a.initialize();
      if ('status' in init) {
        setUnavailable(init);
        setSnapshot(null);
        setStatus('unavailable');
        return;
      }
      setSnapshot(await a.readConsent());
      // LIVE: SDK tự vẽ banner và tự gửi consent → đọc lại state khi SDK báo thay đổi.
      unsubRef.current?.();
      unsubRef.current = a.onChange?.(() => {
        a.readConsent().then(setSnapshot).catch(() => {});
      }) ?? null;
      setStatus('ready');
    } catch (e) {
      // Lỗi: không tự giả định trạng thái consent → coi như chưa có consent (fail closed).
      setSnapshot(null);
      setError((e as Error).message);
      setStatus('error');
    }
  }, []);

  // Subject thay đổi khi login/logout → tải lại trạng thái (không merge giữa các subject).
  useEffect(() => {
    if (authLoading) return;
    setLastReceipt(null);
    load();
  }, [authLoading, user?.id, load]);

  const submit = useCallback(async (choices: Record<string, boolean>, source: string) => {
    const a = adapterRef.current;
    if (!a || status !== 'ready') return null;
    setSaving(true);
    try {
      const r = await a.submitConsent(choices, source);
      setSnapshot(r.snapshot);
      if (r.receipt) setLastReceipt(r.receipt);
      // REF-02: khách đã đăng nhập + vừa đồng ý mục đích CRM → backend đồng bộ hồ sơ (kèm REF) sang T3 CRM.
      // Backend tự gọi Decision và chỉ gửi trường được phép; lỗi ở đây không ảnh hưởng việc lưu consent.
      const crmGranted = r.changes.some((c) => CRM_PURPOSES.includes(c.purpose) && c.state === 'GRANTED');
      if (user && crmGranted && r.snapshot.refs.crm) {
        api.post('/api/cmp/t3/crm-sync', { ref: r.snapshot.refs.crm }).catch(() => {});
      }
      setError(null);
      return r;
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      setSaving(false);
    }
  }, [status, user]);

  const consentCodes = useMemo(() => snapshot?.purposes.filter((p) => p.basis === 'CONSENT').map((p) => p.code) ?? [], [snapshot]);
  const all = (v: boolean) => Object.fromEntries(consentCodes.map((c) => [c, v]));

  const value: ConsentCtx = {
    mode,
    status,
    error,
    unavailable,
    snapshot,
    lastReceipt,
    saving,
    // Banner chỉ hiển thị ở MOCK (LIVE dùng UI SDK thật nếu có — không dựng banner giả).
    bannerVisible: mode === 'MOCK' && status === 'ready' && !!snapshot && !snapshot.has_decision,
    prefsOpen,
    isGranted: (code) => status === 'ready' && snapshot?.purposes.find((p) => p.code === code)?.state === 'GRANTED',
    openPreferences: () => {
      if (adapterRef.current) adapterRef.current.openPreferences();
    },
    closePreferences: () => setPrefsOpen(false),
    acceptAll: () => submit(all(true), 'MOCK_BANNER'),
    rejectAll: () => submit(all(false), 'MOCK_BANNER'),
    save: (choices, source = 'MOCK_PREFERENCES') => submit(choices, source),
    refresh: load,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useConsent = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConsent must be used within ConsentProvider');
  return c;
};
