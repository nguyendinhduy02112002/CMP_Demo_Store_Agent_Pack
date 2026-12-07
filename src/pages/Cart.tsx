import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag } from 'lucide-react';
import { useCart, MAX_QTY } from '../features/CartContext';
import { formatVND } from '../lib/format';
import { ProductImage } from '../components/ProductImage';
import { EmptyState } from '../components/States';

export const FREE_SHIP = 500000;
export const SHIP_FEE = 30000;

export default function Cart() {
  const cart = useCart();
  if (!cart.lines.length) {
    return (
      <div className="container-page py-10">
        <EmptyState title="Giỏ hàng đang trống" action={<Link to="/products" className="btn-primary"><ShoppingBag className="h-4 w-4" aria-hidden /> Tiếp tục mua sắm</Link>}>
          Hãy chọn vài sản phẩm bạn thích nhé.
        </EmptyState>
      </div>
    );
  }
  const ship = cart.subtotal >= FREE_SHIP ? 0 : SHIP_FEE;
  return (
    <div className="container-page py-6 sm:py-8">
      <h1 className="mb-5 text-2xl font-bold text-slate-900">Giỏ hàng ({cart.count})</h1>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <ul className="space-y-3">
          {cart.lines.map((l) => (
            <li key={l.productId} className="card flex gap-3 p-3 sm:gap-4 sm:p-4" data-testid="cart-line">
              <Link to={`/products/${l.productId}`} className="w-20 shrink-0 overflow-hidden rounded-xl sm:w-24"><ProductImage color={l.color} category={l.category_id} label={l.name} size="sm" /></Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/products/${l.productId}`} className="line-clamp-2 text-sm font-semibold text-slate-900 hover:text-blue-700">{l.name}</Link>
                  <button className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => cart.remove(l.productId)} aria-label={`Xóa ${l.name}`}><Trash2 className="h-4 w-4" /></button>
                </div>
                <p className="text-sm text-slate-500">{formatVND(l.price)}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex items-center rounded-xl border border-slate-300">
                    <button className="grid h-9 w-9 place-items-center disabled:opacity-40" disabled={l.quantity <= 1} onClick={() => cart.setQty(l.productId, l.quantity - 1)} aria-label="Giảm"><Minus className="h-4 w-4" /></button>
                    <span className="w-8 text-center text-sm font-semibold" data-testid="line-qty">{l.quantity}</span>
                    <button className="grid h-9 w-9 place-items-center disabled:opacity-40" disabled={l.quantity >= MAX_QTY} onClick={() => cart.setQty(l.productId, l.quantity + 1)} aria-label="Tăng"><Plus className="h-4 w-4" /></button>
                  </div>
                  <span className="font-bold text-slate-900">{formatVND(l.price * l.quantity)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <aside className="card h-fit space-y-3 p-5 lg:sticky lg:top-36">
          <h2 className="font-semibold text-slate-900">Tóm tắt đơn hàng</h2>
          <div className="flex justify-between text-sm"><span className="text-slate-500">Tạm tính</span><span>{formatVND(cart.subtotal)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-slate-500">Phí giao hàng</span><span>{ship ? formatVND(ship) : 'Miễn phí'}</span></div>
          {ship > 0 && <p className="text-xs text-slate-500">Mua thêm {formatVND(FREE_SHIP - cart.subtotal)} để được miễn phí giao hàng.</p>}
          <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold"><span>Tổng (dự kiến)</span><span className="text-red-600" data-testid="cart-total">{formatVND(cart.subtotal + ship)}</span></div>
          <p className="text-xs text-slate-500">Giá cuối cùng được máy chủ tính lại khi đặt hàng.</p>
          <Link to="/checkout" className="btn-primary w-full" data-testid="go-checkout">Tiến hành đặt hàng</Link>
          <Link to="/products" className="btn-ghost w-full">Tiếp tục mua sắm</Link>
        </aside>
      </div>
    </div>
  );
}
