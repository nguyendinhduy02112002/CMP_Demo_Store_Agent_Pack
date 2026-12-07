import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronRight, Minus, Plus, ShoppingCart, Star, Truck, ShieldCheck } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import type { Product } from '../lib/types';
import { formatVND, discountPercent } from '../lib/format';
import { ProductImage } from '../components/ProductImage';
import { ProductGrid } from '../components/ProductCard';
import { Loading, ErrorState } from '../components/States';
import { useCart, MAX_QTY } from '../features/CartContext';
import { useToast } from '../features/ToastContext';

export default function ProductDetail() {
  const { id } = useParams();
  const { data, error, loading, reload } = useFetch<{ product: Product; related: Product[] }>(`/api/products/${encodeURIComponent(id ?? '')}`);
  const cart = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [qty, setQty] = useState(1);

  if (loading) return <Loading />;
  if (error || !data) {
    return (
      <div className="container-page py-10">
        <ErrorState message={error ?? 'Không tìm thấy sản phẩm.'} onRetry={reload} />
        <div className="mt-4 text-center"><Link to="/products" className="text-sm font-semibold text-blue-700">← Quay lại danh sách</Link></div>
      </div>
    );
  }
  const p = data.product;
  const off = discountPercent(p.price, p.original_price);
  const add = (go: boolean) => {
    cart.add(p, qty);
    toast(`Đã thêm ${qty} × "${p.name}" vào giỏ`);
    if (go) nav('/cart');
  };

  return (
    <div className="container-page py-6 sm:py-8">
      <nav className="mb-4 flex flex-wrap items-center gap-1 text-sm text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-blue-700">Trang chủ</Link><ChevronRight className="h-4 w-4" aria-hidden />
        <Link to={`/products?category=${p.category_id}`} className="hover:text-blue-700">{p.category_name}</Link><ChevronRight className="h-4 w-4" aria-hidden />
        <span className="truncate text-slate-800">{p.name}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <div className="card overflow-hidden"><ProductImage color={p.color} category={p.category_id} label={p.name} size="lg" /></div>
        <div>
          <p className="text-sm font-medium text-blue-700">{p.brand}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">{p.name}</h1>
          <div className="mt-2 flex items-center gap-3 text-sm text-slate-500">
            <span className="flex items-center gap-1"><Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden />{p.rating.toFixed(1)}</span>
            <span>SKU: {p.sku}</span>
            <span className={p.stock > 0 ? 'text-emerald-700' : 'text-red-600'}>{p.stock > 0 ? `Còn hàng (${p.stock})` : 'Hết hàng'}</span>
          </div>
          <div className="mt-5 flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-extrabold text-red-600" data-testid="product-price">{formatVND(p.price)}</span>
            {off > 0 && <><span className="text-lg text-slate-400 line-through">{formatVND(p.original_price!)}</span><span className="rounded-lg bg-red-100 px-2 py-0.5 text-sm font-bold text-red-700">-{off}%</span></>}
          </div>
          <p className="mt-5 leading-relaxed text-slate-600">{p.description}</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {p.specs.map((s) => <li key={s} className="flex items-center gap-2 text-sm text-slate-700"><Check className="h-4 w-4 text-emerald-600" aria-hidden />{s}</li>)}
          </ul>

          <div className="mt-6 flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700">Số lượng</span>
            <div className="flex items-center rounded-xl border border-slate-300">
              <button className="grid h-11 w-11 place-items-center disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Giảm số lượng"><Minus className="h-4 w-4" /></button>
              <span className="w-10 text-center font-semibold" aria-live="polite">{qty}</span>
              <button className="grid h-11 w-11 place-items-center disabled:opacity-40" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Tăng số lượng"><Plus className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button className="btn-outline" onClick={() => add(false)} disabled={p.stock <= 0}><ShoppingCart className="h-4 w-4" aria-hidden /> Thêm vào giỏ</button>
            <button className="btn-primary" onClick={() => add(true)} disabled={p.stock <= 0} data-testid="buy-now">Mua ngay</button>
          </div>
          <div className="mt-6 space-y-2 rounded-2xl bg-slate-100 p-4 text-sm text-slate-600">
            <p className="flex items-center gap-2"><Truck className="h-4 w-4 text-blue-700" aria-hidden /> Miễn phí giao hàng cho đơn từ 500.000₫ (giả lập).</p>
            <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden /> Bảo hành chính hãng 12 tháng (giả lập).</p>
          </div>
        </div>
      </div>

      {data.related.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-bold text-slate-900">Sản phẩm cùng danh mục</h2>
          <ProductGrid products={data.related} />
        </section>
      )}
    </div>
  );
}
