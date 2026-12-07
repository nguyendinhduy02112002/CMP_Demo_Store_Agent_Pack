import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Package, ShieldCheck, User as UserIcon, LogOut, Terminal } from 'lucide-react';
import { useAuth } from '../features/AuthContext';
import { useConsent } from '../cmp/ConsentContext';
import { StateChip } from '../cmp/StateChip';
import { useFetch } from '../lib/useFetch';
import { formatDateTime, formatVND } from '../lib/format';
import type { Order } from '../lib/types';
import { Loading, ErrorState, EmptyState } from '../components/States';

type Tab = 'profile' | 'orders' | 'privacy';

function Orders() {
  const { data, error, loading, reload } = useFetch<{ orders: Order[] }>('/api/orders');
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.orders.length) return <EmptyState title="Chưa có đơn hàng" action={<Link to="/products" className="btn-primary">Mua sắm ngay</Link>} />;
  return (
    <ul className="space-y-3" data-testid="order-list">
      {data.orders.map((o) => (
        <li key={o.id} className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">#{o.code}</p>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Đã xác nhận</span>
          </div>
          <p className="text-xs text-slate-500">{formatDateTime(o.created_at)} · Giao tới: {o.address}</p>
          <ul className="mt-2 text-sm text-slate-600">{o.items.map((i) => <li key={i.product_id}>{i.quantity} × {i.product_name}</li>)}</ul>
          <p className="mt-2 text-right font-bold text-red-600">{formatVND(o.total)}</p>
        </li>
      ))}
    </ul>
  );
}

export default function Account() {
  const { user, loading, logout } = useAuth();
  const consent = useConsent();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('profile');
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login?next=/account" replace />;

  const tabs: [Tab, string, typeof UserIcon][] = [['profile', 'Hồ sơ', UserIcon], ['orders', 'Đơn hàng', Package], ['privacy', 'Quyền riêng tư', ShieldCheck]];
  return (
    <div className="container-page py-6 sm:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Xin chào, {user.name}</h1>
          <p className="text-sm text-slate-500">{user.role === 'admin' ? 'Tài khoản admin demo' : 'Khách hàng thành viên'}</p>
        </div>
        <div className="flex gap-2">
          {user.role === 'admin' && <Link to="/demo-console" className="btn-outline btn-sm"><Terminal className="h-4 w-4" aria-hidden /> Demo console</Link>}
          <button className="btn-outline btn-sm" onClick={async () => { await logout(); nav('/'); }} data-testid="logout"><LogOut className="h-4 w-4" aria-hidden /> Đăng xuất</button>
        </div>
      </div>
      <div className="mb-5 flex gap-2 overflow-x-auto no-scrollbar" role="tablist">
        {tabs.map(([id, label, I]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === id ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>
            <I className="h-4 w-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <dl className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {[['Họ tên', user.name], ['Email', user.email], ['Số điện thoại', user.phone], ['Ngày tạo', formatDateTime(user.created_at)]].map(([k, v]) => (
            <div key={k}><dt className="text-xs font-medium text-slate-500 uppercase">{k}</dt><dd className="mt-0.5 font-medium text-slate-900">{v}</dd></div>
          ))}
        </dl>
      )}
      {tab === 'orders' && <Orders />}
      {tab === 'privacy' && (
        <div className="card p-5 sm:p-6">
          <p className="text-sm text-slate-600">Trạng thái consent của tài khoản (chủ thể đã xác thực). Lựa chọn khi còn là khách ẩn danh <strong>không</strong> tự động gộp vào tài khoản.</p>
          {consent.status === 'ready' && consent.snapshot ? (
            <ul className="mt-4 divide-y divide-slate-100">
              {consent.snapshot.purposes.filter((p) => p.basis === 'CONSENT').map((p) => (
                <li key={p.code} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{p.name}</span><StateChip state={p.state} /></li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-500">{consent.status === 'unavailable' ? consent.unavailable?.message : consent.status === 'error' ? `Lỗi: ${consent.error}` : 'Đang tải…'}</p>
          )}
          <Link to="/privacy-center" className="btn-primary mt-4">Mở Trung tâm quyền riêng tư</Link>
        </div>
      )}
    </div>
  );
}
