import type { ConsentState } from './adapter';

const MAP: Record<string, { label: string; cls: string }> = {
  GRANTED: { label: 'Đã đồng ý', cls: 'bg-emerald-100 text-emerald-800' },
  REJECTED: { label: 'Đã từ chối', cls: 'bg-slate-200 text-slate-700' },
  WITHDRAWN: { label: 'Đã rút lại', cls: 'bg-orange-100 text-orange-800' },
  NONE: { label: 'Chưa chọn', cls: 'bg-slate-100 text-slate-500' },
};

export function StateChip({ state }: { state: ConsentState | null }) {
  const m = MAP[state ?? 'NONE'];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${m.cls}`} data-state={state ?? 'NONE'}>{m.label}</span>;
}

const STATUS: Record<string, string> = {
  ALLOWED: 'bg-emerald-100 text-emerald-800', ALLOW: 'bg-emerald-100 text-emerald-800', VALID: 'bg-emerald-100 text-emerald-800',
  APPLIED: 'bg-emerald-100 text-emerald-800', SYNCED: 'bg-emerald-100 text-emerald-800', VERIFIED: 'bg-emerald-100 text-emerald-800',
  GRANTED: 'bg-emerald-100 text-emerald-800', OK: 'bg-emerald-100 text-emerald-800', MOCK_READY: 'bg-emerald-100 text-emerald-800',
  BLOCKED: 'bg-red-100 text-red-800', DENY: 'bg-red-100 text-red-800', CONFLICT: 'bg-red-100 text-red-800',
  ERROR: 'bg-red-600 text-white', NOT_CONFIGURED: 'bg-slate-700 text-white',
  PENDING: 'bg-amber-100 text-amber-800', UNLINKED: 'bg-slate-200 text-slate-700',
};

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const v = value ?? '—';
  const cls = STATUS[v] ?? (v.startsWith('REJECTED') || v.includes('BAD') || v.includes('EXPIRED') || v.includes('REPLAY') ? 'bg-red-100 text-red-800' : v.includes('STALE') || v.includes('DUPLICATE') ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700');
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${cls}`}>{v}</span>;
}
