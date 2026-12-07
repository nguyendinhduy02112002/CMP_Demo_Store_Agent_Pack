import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock } from 'lucide-react';
import { useCart } from '../features/CartContext';
import { useAuth } from '../features/AuthContext';
import { useConsent } from '../cmp/ConsentContext';
import { api, ApiError } from '../lib/api';
import { formatVND } from '../lib/format';
import type { Order } from '../lib/types';
import { Field, FormAlert } from '../components/Field';
import { EmptyState } from '../components/States';
import { FREE_SHIP, SHIP_FEE } from './Cart';

export default function Checkout() {
  const cart = useCart();
  const { user } = useAuth();
  const consent = useConsent();
  const [form, setForm] = useState({ name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '', address: '', note: '' });
  const [optIn, setOptIn] = useState(false); // KHÔNG chọn sẵn, KHÔNG bắt buộc
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [optInResult, setOptInResult] = useState<string | null>(null);

  if (order) {
    return (
      <div className="container-page max-w-2xl py-10">
        <div className="card p-6 text-center sm:p-8" data-testid="order-success">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Đặt hàng thành công!</h1>
          <p className="mt-1 text-slate-600">Mã đơn hàng: <strong data-testid="order-code">{order.code}</strong> (đơn giả lập, không thanh toán thật)</p>
          <ul className="mt-6 divide-y divide-slate-100 text-left text-sm">
            {order.items.map((i) => <li key={i.product_id} className="flex justify-between gap-3 py-2"><span>{i.quantity} × {i.product_name}</span><span className="shrink-0">{formatVND(i.line_total)}</span></li>)}
            <li className="flex justify-between py-2 text-slate-500"><span>Phí giao hàng</span><span>{order.shipping_fee ? formatVND(order.shipping_fee) : 'Miễn phí'}</span></li>
            <li className="flex justify-between py-2 text-base font-bold"><span>Tổng cộng</span><span className="text-red-600" data-testid="order-total">{formatVND(order.total)}</span></li>
          </ul>
          {optInResult && <p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">{optInResult}</p>}
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link to="/products" className="btn-primary">Tiếp tục mua sắm</Link>
            {user && <Link to="/account" className="btn-outline">Xem đơn hàng</Link>}
          </div>
        </div>
      </div>
    );
  }

  if (!cart.lines.length) {
    return <div className="container-page py-10"><EmptyState title="Giỏ hàng trống" action={<Link to="/products" className="btn-primary">Mua sắm ngay</Link>}>Bạn cần có sản phẩm trong giỏ để đặt hàng.</EmptyState></div>;
  }

  const ship = cart.subtotal >= FREE_SHIP ? 0 : SHIP_FEE;
  const upd = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setAlert(null);
    try {
      // Opt-in (không bắt buộc) được ghi nhận TRƯỚC để CMP cấp REF cho T3 CRM; lỗi ở đây không chặn đặt hàng.
      let crmRef = consent.snapshot?.refs.crm;
      let optInMsg: string | null = null;
      if (optIn) {
        try {
          if (consent.mode !== 'MOCK' || consent.status !== 'ready') throw new Error('CMP chưa sẵn sàng');
          const r = await consent.save({ 'EMAIL-MARKETING': true }, 'CHECKOUT_OPTIN');
          crmRef = r?.snapshot.refs.crm ?? crmRef;
          optInMsg = 'Đã ghi nhận đồng ý nhận email khuyến mãi (MOCK). Bạn có thể rút lại tại Trung tâm quyền riêng tư.';
        } catch (err) {
          optInMsg = `Chưa ghi nhận được lựa chọn email: ${(err as Error).message}`;
        }
      }
      // Chỉ gửi productId + quantity (giá do server tính) + REF để backend tự kiểm Decision trước khi chuyển cho T3.
      const r = await api.post<{ order: Order; crm_transfer: { status: string } }>('/api/orders', {
        items: cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        recipient: form,
        t3_ref: crmRef,
      });
      setOrder(r.order);
      cart.clear();
      if (optInMsg || r.crm_transfer.status === 'SENT') {
        setOptInResult([optInMsg, r.crm_transfer.status === 'SENT' ? 'Thông tin liên hệ được phép đã chuyển tới đối tác CRM (T3) kèm mã tham chiếu.' : null].filter(Boolean).join(' '));
      }
    } catch (err) {
      const ae = err as ApiError;
      if (ae.fields) setErrors(ae.fields);
      setAlert(ae.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-page py-6 sm:py-8">
      <h1 className="mb-5 text-2xl font-bold text-slate-900">Thông tin giao hàng</h1>
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card space-y-4 p-5 sm:p-6">
          <FormAlert message={alert} />
          {!user && <p className="text-sm text-slate-500">Bạn đang đặt hàng với tư cách khách. <Link to="/login?next=/checkout" className="font-semibold text-blue-700">Đăng nhập</Link> để lưu lịch sử đơn hàng.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tên người nhận" name="name" required autoComplete="name" value={form.name} onChange={upd('name')} error={errors.name} />
            <Field label="Số điện thoại" name="phone" required type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={upd('phone')} error={errors.phone} placeholder="0901234567" />
          </div>
          <Field label="Email" name="email" required type="email" autoComplete="email" value={form.email} onChange={upd('email')} error={errors.email} />
          <Field label="Địa chỉ giao hàng" name="address" required autoComplete="street-address" value={form.address} onChange={upd('address')} error={errors.address} placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành" />
          <Field label="Ghi chú (không bắt buộc)" name="note" value={form.note} onChange={upd('note')} />
          {errors.items && <p className="field-error">{errors.items}</p>}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-blue-700" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} data-testid="checkout-optin" />
            <span className="text-sm text-slate-600"><strong className="text-slate-800">Không bắt buộc:</strong> Tôi muốn nhận email khuyến mãi từ ABC Retail. Việc đặt hàng không phụ thuộc lựa chọn này.</span>
          </label>
        </div>
        <aside className="card h-fit space-y-3 p-5 lg:sticky lg:top-36">
          <h2 className="font-semibold text-slate-900">Đơn hàng ({cart.count} sản phẩm)</h2>
          <ul className="max-h-60 space-y-2 overflow-y-auto text-sm">
            {cart.lines.map((l) => <li key={l.productId} className="flex justify-between gap-3"><span className="min-w-0 truncate">{l.quantity} × {l.name}</span><span className="shrink-0">{formatVND(l.price * l.quantity)}</span></li>)}
          </ul>
          <div className="flex justify-between border-t border-slate-200 pt-3 text-sm"><span className="text-slate-500">Phí giao hàng</span><span>{ship ? formatVND(ship) : 'Miễn phí'}</span></div>
          <div className="flex justify-between text-base font-bold"><span>Tổng (dự kiến)</span><span className="text-red-600">{formatVND(cart.subtotal + ship)}</span></div>
          <p className="flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" aria-hidden /> Thanh toán khi nhận hàng (giả lập). Không thu thập thông tin thẻ.</p>
          <button type="submit" className="btn-primary w-full" disabled={busy} data-testid="place-order">{busy ? 'Đang đặt hàng…' : 'Xác nhận đặt hàng'}</button>
        </aside>
      </form>
    </div>
  );
}
