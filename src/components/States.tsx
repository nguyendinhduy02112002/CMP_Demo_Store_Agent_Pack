import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-slate-500" role="status" aria-live="polite">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function SkeletonGrid({ n = 8 }: { n?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4" aria-hidden>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="aspect-square bg-slate-100" />
          <div className="space-y-2 p-4"><div className="h-3 w-1/3 rounded bg-slate-100" /><div className="h-4 w-4/5 rounded bg-slate-100" /><div className="h-5 w-1/2 rounded bg-slate-100" /></div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <Inbox className="h-10 w-10 text-slate-300" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold text-slate-800">{title}</h2>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center border-red-200 bg-red-50 px-6 py-10 text-center" role="alert">
      <AlertTriangle className="h-9 w-9 text-red-500" aria-hidden />
      <p className="mt-3 font-medium text-red-800">{message}</p>
      {onRetry && <button className="btn-outline mt-4" onClick={onRetry}>Thử lại</button>}
    </div>
  );
}
