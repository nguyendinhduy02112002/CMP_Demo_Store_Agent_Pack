import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Terminal, RefreshCw, ShieldAlert, Play, RotateCcw, Webhook, FileKey2, Network, ListTree, Settings2, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../features/AuthContext';
import { useConsent } from '../cmp/ConsentContext';
import { useToast } from '../features/ToastContext';
import { api, ApiError } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { StatusBadge, StateChip } from '../cmp/StateChip';
import { Loading, ErrorState } from '../components/States';
import type { ConsentState, Purpose } from '../cmp/adapter';

interface Status {
  mode: 'MOCK' | 'LIVE';
  adapter: { sdk: string; api: string; contract_verified: boolean; note: string; reachability?: { reachable: boolean | null; detail?: string; http_status?: number }; missing_config?: string[] };
  config_present: Record<string, boolean>;
  contracts: { id: string; name: string; needed_for: string; status: string; source: string | null; version: string | null; verified: boolean }[];
  decision_fault: string;
  session_secret_weak: boolean;
  t3_service: { reachable: boolean; url: string; mode?: string };
  purposes: Purpose[];
  simulators: { id: string; purpose: string; label: string }[];
  counts: Record<string, number>;
}
interface Subject { kind: 'user' | 'anon'; userId?: number; ref?: string; label: string; subject_ref_masked: string }
interface EventRow { id: number; mode: string; type: string; status: string; subject_masked: string | null; purpose_code: string | null; detail: unknown; correlation_id: string | null; created_at: string }
interface CmpT3 {
  status?: string;
  integrations?: { id: string; name: string; reference_mode: string; purposes: string[]; webhook_url: string }[];
  ref_counts?: Record<string, number>;
  bindings?: { t3_id: string; ref: string; external_id: string; binding_version: number }[];
  deliveries?: { id: number; event_id: string; t3_id: string; ref: string; purpose_code: string; state: string; state_version: number; status: string; attempts: number; subject_reference: string | null; last_http_status: number | null; last_result: string | null; updated_at: string }[];
}
interface ResultItem { at: string; title: string; status: string; body: unknown }

function Panel({ title, icon, children, actions }: { title: string; icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">{icon}{title}</h2>
        {actions}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default function DemoConsole() {
  const { user, loading } = useAuth();
  const consent = useConsent();
  const toast = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [err, setErr] = useState<{ code: number; msg: string } | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [target, setTarget] = useState<string>('self');
  const [subjectState, setSubjectState] = useState<{ purposes: Purpose[]; history: { purpose_code: string; state: string; version: number; source: string; created_at: string }[] } | null>(null);
  const [t3, setT3] = useState<CmpT3 | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);

  const targetObj = useCallback(() => {
    if (target === 'self') return { kind: 'self' };
    const [kind, v] = target.split(':');
    return kind === 'user' ? { kind, userId: Number(v) } : { kind, ref: v };
  }, [target]);

  const loadAll = useCallback(async () => {
    try {
      const [s, subs, t, ev] = await Promise.all([
        api.get<Status>('/api/demo/status'),
        api.get<{ subjects: Subject[] }>('/api/demo/subjects'),
        api.get<CmpT3>('/api/demo/cmp-t3'),
        api.get<{ events: EventRow[] }>('/api/demo/events?limit=60'),
      ]);
      setStatus(s);
      setSubjects(subs.subjects);
      setT3(t);
      setEvents(ev.events);
      setErr(null);
    } catch (e) {
      setErr({ code: (e as ApiError).status, msg: (e as Error).message });
    }
  }, []);

  const loadSubjectState = useCallback(async () => {
    const t = targetObj() as { kind: string; userId?: number; ref?: string };
    const qs = t.kind === 'self' ? '' : `?kind=${t.kind}&${t.kind === 'user' ? `userId=${t.userId}` : `ref=${encodeURIComponent(t.ref!)}`}`;
    try {
      const r = await api.get<{ consent: { purposes: Purpose[] }; history: never[] }>(`/api/demo/subject-state${qs}`);
      setSubjectState({ purposes: r.consent.purposes ?? [], history: r.history ?? [] });
    } catch {
      setSubjectState(null);
    }
  }, [targetObj]);

  useEffect(() => {
    if (user?.role === 'admin') loadAll();
  }, [user, loadAll]);
  useEffect(() => {
    if (user?.role === 'admin') loadSubjectState();
  }, [user, loadSubjectState]);
  useEffect(() => {
    if (!auto || user?.role !== 'admin') return;
    const t = setInterval(() => {
      api.get<{ events: EventRow[] }>('/api/demo/events?limit=60').then((r) => setEvents(r.events)).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [auto, user]);

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login?next=/demo-console" replace />;
  if (user.role !== 'admin' || err?.code === 403) {
    return (
      <div className="container-page max-w-lg py-14">
        <div className="card p-8 text-center" data-testid="console-forbidden">
          <ShieldAlert className="mx-auto h-12 w-12 text-red-500" aria-hidden />
          <h1 className="mt-3 text-xl font-bold text-slate-900">403 — Không có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-600">Demo console chỉ dành cho tài khoản admin demo.</p>
          <Link to="/" className="btn-primary mt-6">Về trang chủ</Link>
        </div>
      </div>
    );
  }
  if (err) return <div className="container-page py-10"><ErrorState message={err.msg} onRetry={loadAll} /></div>;
  if (!status) return <Loading label="Đang tải console…" />;

  const act = async (title: string, body: Record<string, unknown>) => {
    setBusy(title);
    try {
      const r = await api.post<Record<string, unknown>>('/api/demo/actions', body);
      const st = String(r.status ?? r.decision ?? r.decision_fault ?? (r.ok ? 'OK' : 'OK'));
      setResults((x) => [{ at: new Date().toLocaleTimeString('vi-VN'), title, status: st, body: r }, ...x].slice(0, 30));
      return r;
    } catch (e) {
      setResults((x) => [{ at: new Date().toLocaleTimeString('vi-VN'), title, status: `HTTP ${(e as ApiError).status}`, body: { error: (e as ApiError).code, message: (e as Error).message } }, ...x].slice(0, 30));
      return null;
    } finally {
      setBusy(null);
      loadAll();
      loadSubjectState();
    }
  };
  const purposeName = (c: string) => status.purposes.find((p) => p.code === c)?.name ?? c;
  const tgt = targetObj();

  return (
    <div className="container-page py-6" data-testid="demo-console">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Terminal className="h-6 w-6 text-blue-700" aria-hidden /> Demo Console</h1>
        <div className="flex flex-wrap gap-2">
          {status.mode === 'MOCK' && <button className="btn-outline btn-sm" onClick={consent.openPreferences}>Open preferences (phiên này)</button>}
          <button className="btn-outline btn-sm" onClick={() => { loadAll(); loadSubjectState(); }}><RefreshCw className="h-4 w-4" aria-hidden /> Làm mới</button>
        </div>
      </div>

      {/* Trạng thái */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4"><p className="text-xs text-slate-500">APP_MODE</p><p className="mt-1 text-xl font-bold" data-testid="console-mode">{status.mode}</p><p className="text-[11px] text-slate-500">{status.mode === 'MOCK' ? 'Mô phỏng — không phải evidence CMP' : 'Không fallback MOCK'}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">SDK</p><div className="mt-1"><StatusBadge value={status.adapter.sdk} /></div></div>
        <div className="card p-4"><p className="text-xs text-slate-500">API / kết nối</p><div className="mt-1 flex flex-wrap gap-1"><StatusBadge value={status.adapter.api} />{status.adapter.reachability && <StatusBadge value={status.adapter.reachability.reachable === null ? 'NO_URL' : status.adapter.reachability.reachable ? `REACHABLE ${status.adapter.reachability.http_status}` : `UNREACHABLE ${status.adapter.reachability.detail}`} />}</div></div>
        <div className="card p-4">
          <label htmlFor="fault" className="text-xs text-slate-500">Fault injection (Decision)</label>
          <select id="fault" className="input mt-1 py-1.5" value={status.decision_fault} onChange={(e) => act('Đặt fault injection', { action: 'set_fault', fault: e.target.value })} disabled={status.mode !== 'MOCK'}>
            <option value="NONE">NONE — bình thường</option><option value="TIMEOUT">TIMEOUT — quá thời gian</option><option value="ERROR">ERROR — lỗi upstream</option>
          </select>
        </div>
      </div>
      {status.mode === 'LIVE' && <div className="mb-5 rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm text-slate-700" role="alert">{status.adapter.note} {status.adapter.missing_config?.length ? `Thiếu cấu hình: ${status.adapter.missing_config.join(', ')}.` : ''}</div>}

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Subject & state */}
        <Panel title="Chủ thể mục tiêu & trạng thái consent" icon={<SlidersHorizontal className="h-4 w-4" aria-hidden />}>
          <label htmlFor="target" className="label">Chủ thể (đã che dữ liệu)</label>
          <select id="target" className="input" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="console-target">
            <option value="self">Phiên hiện tại (admin)</option>
            {subjects.map((s) => <option key={s.kind + (s.userId ?? s.ref)} value={s.kind === 'user' ? `user:${s.userId}` : `anon:${s.ref}`}>{s.label} — {s.subject_ref_masked}</option>)}
          </select>
          {subjectState ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead><tr className="border-b text-xs text-slate-500"><th className="py-1.5">Mục đích</th><th>Căn cứ</th><th>State</th><th>Version</th></tr></thead>
                <tbody>{subjectState.purposes.map((p) => (
                  <tr key={p.code} className="border-b border-slate-100"><td className="py-1.5 font-mono text-xs">{p.code}</td><td className="text-xs">{p.basis}</td><td>{p.basis === 'CONSENT' ? <StateChip state={p.state as ConsentState | null} /> : <span className="text-xs text-slate-400">n/a</span>}</td><td className="text-xs">{p.basis === 'CONSENT' ? `v${p.version}` : ''}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="mt-3 text-sm text-slate-500">{status.mode === 'LIVE' ? 'NOT_CONFIGURED — không đọc được state từ CMP.' : 'Không tải được.'}</p>}
        </Panel>

        {/* Decision & simulator */}
        <Panel title="Decision & Simulator (không gửi dữ liệu thật)" icon={<Play className="h-4 w-4" aria-hidden />}>
          <p className="mb-3 text-xs text-slate-500">Chỉ ALLOW mới chạy. DENY/ERROR/TIMEOUT/NOT_CONFIGURED → fail closed.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {status.simulators.map((s) => (
              <button key={s.id} className="btn-outline btn-sm justify-start" disabled={!!busy} onClick={() => act(`Simulate ${s.id}`, { action: 'simulate', simulator: s.id, target: tgt })} data-testid={`sim-${s.id}`}>
                <Play className="h-3.5 w-3.5" aria-hidden /> {s.label}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {status.purposes.filter((p) => p.basis === 'CONSENT').map((p) => (
              <button key={p.code} className="btn-ghost btn-sm border border-dashed border-slate-300" disabled={!!busy} onClick={() => act(`Check decision ${p.code}`, { action: 'check_decision', purpose: p.code, target: tgt })}>Decision {p.code}</button>
            ))}
          </div>
        </Panel>

        {/* Mock CMP → T3 */}
        <Panel title="Mock CMP → T3 (webhook trực tiếp, REF, binding)" icon={<Network className="h-4 w-4" aria-hidden />}
          actions={<a href={status.t3_service.url} target="_blank" rel="noreferrer" className="btn-outline btn-sm">Mở dashboard T3 ↗</a>}>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Hệ thống T3 (service riêng):</span>
            <StatusBadge value={status.t3_service.reachable ? 'REACHABLE' : 'T3_UNREACHABLE'} />
            <span className="font-mono text-slate-500">{status.t3_service.url}</span>
          </div>
          {t3?.status === 'NOT_CONFIGURED' ? <p className="text-sm text-slate-500">LIVE: cấu hình T3, REF và giao webhook nằm trên CMP thật — chưa có contract.</p> : (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {t3?.integrations?.map((i) => (
                  <div key={i.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                    <p className="text-sm font-semibold">{i.name}</p>
                    <p className="mt-1"><StatusBadge value={i.reference_mode} /> · {t3.ref_counts?.[i.id] ?? 0} REF</p>
                    <p className="mt-1 text-slate-500">{i.purposes.join(', ')}</p>
                    <p className="mt-1 font-mono break-all text-slate-400">{i.webhook_url}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-600">Binding REF ↔ External ID (do T3 đăng ký)</p>
              <ul className="mt-1 space-y-1 font-mono text-[11px]" data-testid="cmp-bindings">
                {t3?.bindings?.length ? t3.bindings.map((b) => <li key={b.t3_id + b.ref}>{b.t3_id} · {b.ref} ↔ <strong>{b.external_id}</strong> · v{b.binding_version}</li>) : <li className="text-slate-400">Chưa có binding</li>}
              </ul>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600">Giao webhook gần đây (mô phỏng tối thiểu, không phải Outbox CMP)</p>
                <button className="btn-ghost btn-sm border border-slate-200" disabled={!!busy} onClick={() => act('Gửi lại webhook đến hạn', { action: 'delivery_flush' })} data-testid="delivery-flush">Gửi lại ngay</button>
              </div>
              <div className="mt-1 max-h-64 overflow-auto">
                <table className="w-full min-w-[560px] text-left text-[11px]" data-testid="cmp-deliveries">
                  <thead><tr className="border-b text-slate-500 [&>th]:pr-2"><th className="py-1">T3</th><th>Purpose</th><th>State</th><th>Tham chiếu gửi</th><th>Trạng thái</th><th>Lần</th><th>Kết quả T3</th></tr></thead>
                  <tbody>{t3?.deliveries?.map((d) => (
                    <tr key={d.id} className="border-b border-slate-100 [&>td]:pr-2"><td className="py-1 font-mono">{d.t3_id}</td><td>{d.purpose_code}</td><td>{d.state} v{d.state_version}</td><td className="font-mono">{d.subject_reference ?? '—'}</td><td><StatusBadge value={d.status} /></td><td>{d.attempts}</td><td className="font-mono">{d.last_result ?? ''}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}
        </Panel>

        {/* Webhook & Receipt fixtures */}
        <Panel title="Webhook fixtures → T3 & Receipt fixtures (MOCK)" icon={<Webhook className="h-4 w-4" aria-hidden />}>
          <p className="text-xs text-slate-500">Gửi HTTP thật tới webhook của <strong>hệ thống T3</strong> (integration analytics). Định dạng fixture nội bộ (HMAC-SHA256 raw body + timestamp + event_id, cửa sổ 5 phút) — <strong>không phải contract CMP</strong>.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[['valid', 'Hợp lệ'], ['bad_signature', 'Sai HMAC'], ['tampered_body', 'Body bị sửa'], ['expired', 'Quá hạn'], ['duplicate', 'Trùng event_id'], ['out_of_order', 'GRANTED cũ sau WITHDRAWN']].map(([v, l]) => (
              <button key={v} className="btn-outline btn-sm" disabled={!!busy} onClick={() => act(`Webhook → T3: ${l}`, { action: 'webhook_fixture', variant: v })} data-testid={`wh-${v}`}>{l}</button>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500"><FileKey2 className="h-3.5 w-3.5" aria-hidden /> Receipt JWS (ES256, key MOCK) cho chủ thể phiên hiện tại — backend web xác minh:</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[['valid', 'Hợp lệ'], ['bad_signature', 'Sai chữ ký'], ['bad_audience', 'Sai aud'], ['expired', 'Hết hạn'], ['replay', 'Replay'], ['wrong_subject', 'Sai sub'], ['alg_none', 'alg=none']].map(([v, l]) => (
              <button key={v} className="btn-outline btn-sm" disabled={!!busy} onClick={() => act(`Receipt: ${l}`, { action: 'receipt_fixture', variant: v })} data-testid={`rc-${v}`}>{l}</button>
            ))}
          </div>
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold">Luồng theo sơ đồ (SYS-01 / REF-02 / REF-05)</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4">
              <li>Khách đồng ý → mock CMP ghi consent, ký receipt, cấp REF riêng cho từng T3.</li>
              <li>Web gửi yêu cầu nghiệp vụ + REF → backend gọi Decision, đối chiếu REF, chỉ gửi trường được phép sang T3.</li>
              <li>Mock CMP gửi Consent Webhook <strong>trực tiếp</strong> tới T3 (REF hoặc External ID sau binding).</li>
              <li>T3 xác minh HMAC, bỏ trùng, giữ thứ tự version, kiểm Decision trước khi hành động.</li>
            </ol>
          </div>
        </Panel>
      </div>

      {/* Kết quả */}
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Kết quả thao tác" icon={<ListTree className="h-4 w-4" aria-hidden />} actions={<button className="btn-ghost btn-sm" onClick={() => setResults([])}>Xóa</button>}>
          {results.length === 0 ? <p className="text-sm text-slate-500">Chưa có thao tác.</p> : (
            <ul className="max-h-[480px] space-y-2 overflow-y-auto" data-testid="console-results">
              {results.map((r, i) => (
                <li key={i} className="rounded-xl border border-slate-200 p-2.5">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] text-slate-400">{r.at}</span><span className="text-sm font-medium">{r.title}</span><StatusBadge value={r.status} /></div>
                  <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-100">{JSON.stringify(r.body, null, 2)}</pre>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Event timeline" icon={<ListTree className="h-4 w-4" aria-hidden />} actions={<label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Tự làm mới</label>}>
          <ul className="max-h-[480px] space-y-1.5 overflow-y-auto text-xs" data-testid="event-timeline">
            {events.length === 0 && <li className="text-slate-500">Chưa có event.</li>}
            {events.map((e) => (
              <li key={e.id} className="rounded-lg bg-slate-50 p-2">
                <div className="flex flex-wrap items-center gap-1.5"><span className="text-slate-400">{formatDateTime(e.created_at)}</span><span className="font-mono font-semibold">{e.type}</span><StatusBadge value={e.status} />{e.purpose_code && <span className="text-slate-600">{purposeName(e.purpose_code)}</span>}{e.subject_masked && <span className="font-mono text-slate-500">{e.subject_masked}</span>}</div>
                {(e.detail != null || e.correlation_id) && <p className="mt-0.5 font-mono text-[10px] break-all text-slate-500">{e.correlation_id && `${e.correlation_id} · `}{e.detail != null ? JSON.stringify(e.detail) : ''}</p>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Contract + config + reset */}
      <div className="mt-5 grid gap-5 xl:grid-cols-[2fr_1fr]">
        <Panel title="Contract inventory (CMP)" icon={<Settings2 className="h-4 w-4" aria-hidden />}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead><tr className="border-b text-slate-500 [&>th]:pr-3"><th className="py-1.5">ID</th><th>Contract</th><th>Cần cho</th><th>Trạng thái</th><th>Nguồn/Version</th></tr></thead>
              <tbody>{status.contracts.map((c) => <tr key={c.id} className="border-b border-slate-100 [&>td]:pr-3"><td className="py-1.5 font-mono">{c.id}</td><td>{c.name}</td><td className="text-slate-500">{c.needed_for}</td><td><StatusBadge value={c.status} /></td><td>{c.source ?? '—'} {c.version ?? ''}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-xs font-semibold text-slate-600">Cấu hình LIVE (chỉ hiển thị có/không, không lộ giá trị)</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{Object.entries(status.config_present).map(([k, v]) => <span key={k} className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${v ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{k}: {v ? 'set' : 'unset'}</span>)}</div>
          {status.session_secret_weak && <p className="mt-2 text-xs text-amber-700">⚠ SESSION_SECRET yếu/chưa đặt — chỉ phù hợp demo local.</p>}
        </Panel>
        <Panel title="Reset demo" icon={<RotateCcw className="h-4 w-4" aria-hidden />}>
          <p className="text-sm text-slate-600">Xóa dữ liệu <strong>local</strong>: event timeline, cache T3, binding T3 (về seed), fault injection, phiên khách{status.mode === 'MOCK' ? ', consent/receipt/webhook MOCK' : ''}. Không xóa evidence CMP thật, đơn hàng hay tài khoản.</p>
          <p className="mt-2 text-xs text-slate-500">Đếm: {Object.entries(status.counts).map(([k, v]) => `${k}=${v}`).join(' · ')}</p>
          <button className="btn-danger mt-3 w-full" disabled={!!busy} data-testid="console-reset" onClick={async () => {
            if (!window.confirm('Reset dữ liệu demo local?')) return;
            const r = await act('Reset demo', { action: 'reset' });
            if (r) { toast('Đã reset dữ liệu demo local.'); consent.refresh(); }
          }}>Reset dữ liệu demo local</button>
        </Panel>
      </div>
    </div>
  );
}
