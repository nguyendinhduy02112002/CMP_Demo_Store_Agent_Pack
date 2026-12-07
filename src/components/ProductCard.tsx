import { Link } from 'react-router-dom';
import { ShoppingCart, Star } from 'lucide-react';
import type { Product } from '../lib/types';
import { formatVND, discountPercent } from '../lib/format';
import { ProductImage } from './ProductImage';
import { useCart } from '../features/CartContext';
import { useToast } from '../features/ToastContext';

export function ProductCard({ p }: { p: Product }) {
  const cart = useCart();
  const toast = useToast();
  const off = discountPercent(p.price, p.original_price);
  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" data-testid="product-card">
      <Link to={`/products/${p.id}`} className="relative block">
        <ProductImage color={p.color} category={p.category_id} label={p.name} />
        {off > 0 && <span className="absolute top-2 left-2 rounded-lg bg-red-600 px-2 py-0.5 text-xs font-bold text-white">-{off}%</span>}
      </Link>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="text-xs font-medium text-slate-500">{p.brand}</p>
        <Link to={`/products/${p.id}`} className="mt-0.5 line-clamp-2 min-h-10 text-sm font-semibold text-slate-900 hover:text-blue-700">
          {p.name}
        </Link>
        <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden /> {p.rating.toFixed(1)}
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-bold text-red-600 sm:text-lg">{formatVND(p.price)}</span>
          {off > 0 && <span className="text-xs text-slate-400 line-through">{formatVND(p.original_price!)}</span>}
        </div>
        <button
          type="button"
          className="btn-outline btn-sm mt-3 w-full"
          onClick={() => {
            cart.add(p);
            toast(`Đã thêm "${p.name}" vào giỏ hàng`);
          }}
          aria-label={`Thêm ${p.name} vào giỏ`}
        >
          <ShoppingCart className="h-4 w-4" aria-hidden /> Thêm vào giỏ
        </button>
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {products.map((p) => <ProductCard key={p.id} p={p} />)}
    </div>
  );
}
