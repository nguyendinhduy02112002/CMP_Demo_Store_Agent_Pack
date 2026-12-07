import { useEffect, useRef, useState } from 'react';
import { X, Lock, FlaskConical } from 'lucide-react';
import { useConsent } from './ConsentContext';
import { useToast } from '../features/ToastContext';
import { StateChip } from './StateChip';

/** Dialog tùy chỉnh (MOCK). Hỗ trợ keyboard: focus trap, Esc đóng, trả focus khi đóng, scroll nội dung. */
export function PreferencesDialog() {
  const c = useConsent();
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  const [choices, setChoices] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!c.prefsOpen) return;
    // Không chọn sẵn: chỉ bật những mục đang GRANTED.
    const init: Record<string, boolean> = {};
    c.snapshot?.purposes.filter((p) => p.basis === 'CONSENT').forEach((p) => (init[p.code] = p.state === 'GRANTED'));
    setChoices(init);
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus(), 0);
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [c.prefsOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!c.prefsOpen || !c.snapshot) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      c.closePreferences();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    const els = Array.from(ref.current.querySelectorAll<HTMLElement>('button, input, a[href], [tabindex]:not([tabindex="-1"])')).filter((el) => !el.hasAttribute('disabled'));
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const save = async (data: Record<string, boolean>, msg: string) => {
    try {
      await c.save(data, 'MOCK_PREFERENCES');
      toast(msg, 'success');
      c.closePreferences();
    } catch (e) {
      toast(`Không lưu được: ${(e as Error).message}`, 'error');
    }
  };
  const setAll = (v: boolean) => Object.fromEntries(Object.keys(choices).map((k) => [k, v]));
  const essentials = c.snapshot.purposes.filter((p) => p.basis === 'ESSENTIAL');
  const optional = c.snapshot.purposes.filter((p) => p.basis === 'CONSENT');

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && c.closePreferences()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="prefs-title"
        data-testid="preferences-dialog"
        onKeyDown={onKeyDown}
        className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4 sm:p-5">
          <div>
            <h2 id="prefs-title" className="text-lg font-semibold text-slate-900">Tùy chỉnh quyền riêng tư</h2>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
              <FlaskConical className="h-3.5 w-3.5" aria-hidden /> MOCK MODE — dữ liệu mô phỏng, không phải CMP thật
            </p>
          </div>
          <button type="button" onClick={c.closePreferences} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Đóng hộp thoại" data-autofocus>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Thiết yếu — luôn hoạt động</h3>
          <ul className="mb-5 space-y-2">
            {essentials.map((p) => (
              <li key={p.code} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                <div>
                  <p className="text-sm font-medium text-slate-800">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.description} Cơ sở: cần thiết để cung cấp dịch vụ, không dựa trên consent.</p>
                </div>
              </li>
            ))}
          </ul>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Tùy chọn — cần bạn đồng ý</h3>
          <ul className="space-y-2">
            {optional.map((p) => (
              <li key={p.code}>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:border-blue-300">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-checked={!!choices[p.code]}
                    className="switch mt-0.5"
                    checked={!!choices[p.code]}
                    onChange={(e) => setChoices((s) => ({ ...s, [p.code]: e.target.checked }))}
                    data-testid={`pref-${p.code}`}
                  />
                  <span className="flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                      {p.name} <StateChip state={p.state} />
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{p.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-4 sm:grid-cols-3 sm:p-5">
          <button type="button" className="btn-consent" disabled={c.saving} onClick={() => save(setAll(false), 'Đã từ chối các mục đích tùy chọn.')}>Từ chối tất cả</button>
          <button type="button" className="btn-consent" disabled={c.saving} onClick={() => save(setAll(true), 'Đã đồng ý các mục đích tùy chọn.')}>Chấp nhận tất cả</button>
          <button type="button" className="btn-outline" disabled={c.saving} onClick={() => save(choices, 'Đã lưu lựa chọn của bạn.')} data-testid="prefs-save">Lưu lựa chọn</button>
        </div>
      </div>
    </div>
  );
}
