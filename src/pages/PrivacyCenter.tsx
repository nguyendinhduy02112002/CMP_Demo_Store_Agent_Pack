import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, FlaskConical, AlertTriangle, History, BadgeCheck, UserRound } from 'lucide-react';
import { useConsent } from '../cmp/ConsentContext';
import { StateChip, StatusBadge } from '../cmp/StateChip';
import { useAuth } from '../features/AuthContext';
import { useToast } from '../features/ToastContext';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Loading, ErrorState } from '../components/States';

interface HistoryRow { purpose_code: string; state: string; version: number; source: string; created_at: string }

export default function PrivacyCenter() {
  const c = useConsent();
  const { user } = useAuth();
  const toast = useToast();
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<HistoryRow[]>([]);

  useEffect(() => {
    if (c.status !== 'ready' || !c.snapshot) return;
    const init: Record<string, boolean> = {};
    c.snapshot.purposes.filter((p) => p.basis === 'CONSENT').forEach((p) => (init[p.code] = p.state === 'GRANTED'));
    setChoices(init);
    if (c.mode === 'MOCK') api.get<{ history: HistoryRow[] }>('/api/mock-cmp/history').then((r) => setHistory(r.history)).catch(() => setHistory([]));
  }, [c.status, c.snapshot, c.mode]);

  if (c.status === 'loading') return <Loading label="Đang tải trạng thái quyền riêng tư…" />;

  const header = (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><ShieldCheck className="h-7 w-7 text-blue-700" aria-hidden /> Trung tâm quyền riêng tư</h1>
        <p className="mt-1 text-sm text-slate-500">Xem và thay đổi lựa chọn đồng ý của bạn bất cứ lúc nào.</p>
      </div>
      {c.mode === 'MOCK'
        ? <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"><FlaskConical className="h-3.5 w-3.5" aria-hidden /> MOCK MODE — mô phỏng, không phải evidence CMP thật</span>
        : <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-800">LIVE MODE</span>}
    </div>
  );

  if (c.status === 'unavailable') {
    return (
      <div className="container-page max-w-4xl py-8">
        {header}
        <div className="card border-slate-300 p-6" role="alert" data-testid="live-unavailable">
          <div className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-slate-700" aria-hidden /><StatusBadge value={c.unavailable?.status} /></div>
          <p className="mt-3 text-slate-700">{c.unavailable?.message}</p>
          {c.unavailable?.missing?.length ? <p className="mt-2 text-sm text-slate-500">Thiếu: {c.unavailable.missing.join(', ')}</p> : null}
          <p className="mt-3 text-sm text-slate-500">Các chức năng tùy chọn (analytics, cá nhân hóa, marketing, quảng cáo) bị chặn cho tới khi CMP sẵn sàng. Mua hàng và tài khoản vẫn hoạt động bình thường.</p>
        </div>
      </div>
    );
  }
  if (c.status === 'error' || !c.snapshot) {
    return <div className="container-page max-w-4xl py-8">{header}<ErrorState message={`Không tải được trạng thái consent: ${c.error}. Các xử lý tùy chọn đang bị chặn (fail closed).`} onRetry={c.refresh} /></div>;
  }

  const s = c.snapshot;
  if (c.mode === 'LIVE') {
    return (
      <div className="container-page max-w-4xl py-8">
        {header}
        <section className="card p-5 sm:p-6" data-testid="live-consents">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">Lựa chọn đã ghi nhận bởi CMP</h2>
              <p className="mt-1 text-sm text-slate-500">Banner và hộp tùy chọn do CMP SDK hiển thị; lựa chọn được gửi trực tiếp tới CMP. Bảng dưới là trạng thái SDK lưu trên trình duyệt này.</p>
            </div>
            <button className="btn-primary" onClick={c.openPreferences} data-testid="live-open-prefs">Thay đổi lựa chọn</button>
          </div>
          {s.purposes.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500" data-testid="live-no-decision">Bạn chưa đưa ra lựa chọn nào trên banner CMP.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {s.purposes.map((p) => (
                <li key={p.code} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm" data-testid={`live-${p.code}`}>
                  <span className="font-mono font-medium text-slate-800">{p.code}</span> <StateChip state={p.state} />
                  <span className="text-[11px] text-slate-400">banner v{p.version}</span>
                  {p.updated_at && <span className="ml-auto text-[11px] text-slate-400">Cập nhật: {formatDateTime(p.updated_at)}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-500">Mã consent của CMP chưa được ánh xạ sang mục đích nội bộ của demo (ANALYTICS, EMAIL-MARKETING…), vì vậy các xử lý tùy chọn vẫn bị chặn (fail closed). Decision API, receipt, webhook và T3 chưa tích hợp ở LIVE.</p>
        </section>
      </div>
    );
  }
  const save = async (data: Record<string, boolean>) => {
    try {
      const r = await c.save(data, 'PRIVACY_CENTER');
      toast(r && r.changes.length ? `Đã cập nhật ${r.changes.length} mục đích.` : 'Không có thay đổi.', r && r.changes.length ? 'success' : 'info');
    } catch (e) {
      toast(`Lưu thất bại: ${(e as Error).message}`, 'error');
    }
  };
  const all = (v: boolean) => Object.fromEntries(Object.keys(choices).map((k) => [k, v]));
  const nameOf = (code: string) => s.purposes.find((p) => p.code === code)?.name ?? code;

  return (
    <div className="container-page max-w-5xl py-8">
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="font-semibold text-slate-900">Xử lý thiết yếu</h2>
            <p className="mt-1 text-sm text-slate-500">Luôn hoạt động để cung cấp dịch vụ bạn yêu cầu; không dựa trên consent và không thể tắt tại đây.</p>
            <ul className="mt-4 space-y-2">
              {s.purposes.filter((p) => p.basis === 'ESSENTIAL').map((p) => (
                <li key={p.code} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-800">{p.name}</p><p className="text-xs text-slate-500">{p.description}</p></div>
                  <span className="text-xs font-semibold text-slate-500">Luôn bật</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card p-5 sm:p-6" data-testid="optional-purposes">
            <h2 className="font-semibold text-slate-900">Mục đích tùy chọn</h2>
            <p className="mt-1 text-sm text-slate-500">Chỉ thực hiện khi bạn đồng ý. Tắt một mục đã đồng ý sẽ ghi nhận <strong>rút lại (WITHDRAWN)</strong>.</p>
            <ul className="mt-4 space-y-2">
              {s.purposes.filter((p) => p.basis === 'CONSENT').map((p) => (
                <li key={p.code}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:border-blue-300">
                    <input type="checkbox" role="switch" aria-checked={!!choices[p.code]} className="switch mt-0.5" checked={!!choices[p.code]} onChange={(e) => setChoices((x) => ({ ...x, [p.code]: e.target.checked }))} data-testid={`pc-${p.code}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">{p.name} <StateChip state={p.state} />{p.version > 0 && <span className="text-[11px] text-slate-400">v{p.version}</span>}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{p.description}</span>
                      {p.updated_at && <span className="mt-0.5 block text-[11px] text-slate-400">Cập nhật: {formatDateTime(p.updated_at)}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              <button className="btn-consent" disabled={c.saving} onClick={() => save(all(false))}>Từ chối tất cả</button>
              <button className="btn-consent" disabled={c.saving} onClick={() => save(all(true))}>Chấp nhận tất cả</button>
              <button className="btn-outline" disabled={c.saving} onClick={() => save(choices)} data-testid="pc-save">{c.saving ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900"><History className="h-4 w-4" aria-hidden /> Lịch sử thay đổi (MOCK)</h2>
            {history.length === 0 ? <p className="mt-3 text-sm text-slate-500">Chưa có lựa chọn nào được ghi nhận.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm" data-testid="consent-history">
                  <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 pr-2">Thời gian</th><th className="py-2 pr-2">Mục đích</th><th className="py-2 pr-2">Trạng thái</th><th className="py-2 pr-2">Version</th><th className="py-2">Nguồn</th></tr></thead>
                  <tbody>{history.map((h, i) => (
                    <tr key={i} className="border-b border-slate-100"><td className="py-2 pr-2 text-xs text-slate-500">{formatDateTime(h.created_at)}</td><td className="py-2 pr-2">{nameOf(h.purpose_code)}</td><td className="py-2 pr-2"><StateChip state={h.state as never} /></td><td className="py-2 pr-2">v{h.version}</td><td className="py-2 text-xs text-slate-500">{h.source}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><UserRound className="h-4 w-4" aria-hidden /> Chủ thể dữ liệu</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="text-xs text-slate-500">Chế độ định danh</dt><dd className="font-mono text-xs">{s.subject?.identity_mode}</dd></div>
              <div><dt className="text-xs text-slate-500">Namespace</dt><dd className="font-mono text-xs break-all">{s.subject?.subject_namespace}</dd></div>
              <div><dt className="text-xs text-slate-500">Subject ref (đã che)</dt><dd className="font-mono text-xs" data-testid="subject-ref">{s.subject?.subject_ref_masked}</dd></div>
              <div>
                <dt className="text-xs text-slate-500">Mã tham chiếu cho đối tác (REF do CMP cấp)</dt>
                <dd className="font-mono text-xs" data-testid="t3-refs">
                  {Object.keys(s.refs).length
                    ? Object.entries(s.refs).map(([k, v]) => <div key={k}>{k === 'crm' ? 'CRM/Marketing' : 'Analytics'}: {v ? `${v.slice(0, 8)}…${v.slice(-4)}` : ''}</div>)
                    : 'Chưa có (cấp khi bạn lưu lựa chọn)'}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-slate-500">
              {user
                ? 'Bạn đang đăng nhập: lựa chọn gắn với tài khoản. Lựa chọn lúc còn là khách không được tự động gộp.'
                : <>Bạn là khách: lựa chọn chỉ áp dụng cho phiên trình duyệt này (định danh giả danh). <Link to="/login?next=/privacy-center" className="text-blue-700 underline">Đăng nhập</Link> để quản lý theo tài khoản.</>}
            </p>
          </div>
          <div className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><BadgeCheck className="h-4 w-4" aria-hidden /> Receipt gần nhất</h2>
            {c.lastReceipt ? (
              <div className="mt-3 space-y-1 text-sm" data-testid="receipt-status">
                <StatusBadge value={c.lastReceipt.code} />
                <p className="text-xs text-slate-500">{c.lastReceipt.message} Backend đã xác minh chữ ký (ES256, key MOCK), issuer, audience, hạn, subject và chống replay.</p>
              </div>
            ) : <p className="mt-3 text-xs text-slate-500">Receipt JWS sẽ được tạo và xác minh sau mỗi lần bạn thay đổi lựa chọn.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
