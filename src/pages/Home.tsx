import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles, Smartphone, Laptop, Headphones } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { api } from '../lib/api';
import type { Category, Product } from '../lib/types';
import { ProductGrid } from '../components/ProductCard';
import { CATEGORY_ICONS } from '../components/ProductImage';
import { SkeletonGrid, ErrorState } from '../components/States';
import { TrustBar } from '../components/Layout';
import { useConsent } from '../cmp/ConsentContext';
import { useAuth } from '../features/AuthContext';

function Recommendations({ all }: { all: Product[] }) {
  const { isGranted, status, openPreferences, mode } = useConsent();
  const { user } = useAuth();
  const granted = status === 'ready' && isGranted('PERSONALIZATION');
  const [ids, setIds] = useState<number[] | null>(null);
  useEffect(() => {
    setIds(null);
    if (!granted) return;
    api.get<{ status: string; product_ids?: number[] }>('/api/cmp/recommendations')
      .then((r) => setIds(r.status === 'ALLOW' ? r.product_ids ?? [] : []))
      .catch(() => setIds([]));
  }, [granted, user?.id]);

  if (!granted) {
    return mode === 'MOCK' ? (
      <div className="card flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center" data-testid="personalization-off">
        <Sparkles className="h-6 w-6 text-blue-700" aria-hidden />
        <p className="flex-1 text-sm text-slate-600">Gợi ý cá nhân hóa đang <strong>tắt</strong> vì bạn chưa đồng ý mục đích “Cá nhân hóa”. Website vẫn hoạt động đầy đủ.</p>
        <button className="btn-outline btn-sm" onClick={openPreferences}>Tùy chỉnh quyền riêng tư</button>
      </div>
    ) : null;
  }
  const items = (ids ?? []).map((id) => all.find((p) => p.id === id)).filter(Boolean) as Product[];
  return (
    <section data-testid="recommendations">
      <h2 className="mb-4 flex items-center gap-2 text-xl font-bold text-slate-900"><Sparkles className="h-5 w-5 text-blue-700" aria-hidden /> Gợi ý cho bạn</h2>
      {ids === null ? <SkeletonGrid n={4} /> : items.length ? <ProductGrid products={items} /> : <p className="text-sm text-slate-500">Chưa có gợi ý.</p>}
    </section>
  );
}

export default function Home() {
  const cats = useFetch<{ categories: Category[] }>('/api/categories');
  const prods = useFetch<{ products: Product[] }>('/api/products');
  const featured = prods.data?.products.filter((p) => p.featured).slice(0, 8) ?? [];

  return (
    <div className="space-y-10 pb-4 sm:space-y-14">
      <section className="bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 text-white">
        <div className="container-page grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-2 lg:py-20">
          <div>
            <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">Ưu đãi cuối năm 2026</span>
            <h1 className="mt-4 text-3xl leading-tight font-extrabold sm:text-4xl lg:text-5xl">Công nghệ chính hãng,<br />giá tốt mỗi ngày</h1>
            <p className="mt-4 max-w-lg text-blue-50 sm:text-lg">Điện thoại, laptop, tai nghe và phụ kiện — giảm đến 15%, miễn phí giao hàng cho đơn từ 500.000₫.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/products" className="btn bg-white text-blue-800 hover:bg-blue-50">Mua sắm ngay <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link to="/privacy-center" className="btn border border-white/40 text-white hover:bg-white/10">Quyền riêng tư của bạn</Link>
            </div>
          </div>
          <div className="relative hidden h-72 lg:block" aria-hidden>
            <div className="absolute top-4 left-10 grid h-56 w-40 place-items-center rounded-[2rem] bg-white/15 shadow-2xl ring-1 ring-white/30 backdrop-blur"><Smartphone className="h-20 w-20" strokeWidth={1.2} /></div>
            <div className="absolute top-16 left-44 grid h-48 w-72 place-items-center rounded-3xl bg-white/20 shadow-2xl ring-1 ring-white/30 backdrop-blur"><Laptop className="h-24 w-24" strokeWidth={1.2} /></div>
            <div className="absolute right-6 bottom-0 grid h-32 w-32 place-items-center rounded-full bg-white/25 shadow-2xl ring-1 ring-white/30 backdrop-blur"><Headphones className="h-14 w-14" strokeWidth={1.2} /></div>
          </div>
        </div>
      </section>

      <div className="container-page space-y-10 sm:space-y-14">
        <TrustBar />

        <section aria-labelledby="cat-title">
          <h2 id="cat-title" className="mb-4 text-xl font-bold text-slate-900">Danh mục nổi bật</h2>
          {cats.error ? <ErrorState message={cats.error} onRetry={cats.reload} /> : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {(cats.data?.categories ?? Array.from({ length: 6 }).map((_, i) => ({ id: String(i), name: '…', icon: '', product_count: 0 }))).map((c) => {
                const I = CATEGORY_ICONS[c.icon] ?? Smartphone;
                return (
                  <Link key={c.id} to={`/products?category=${c.id}`} className="card flex flex-col items-center gap-2 p-3 text-center transition hover:border-blue-300 hover:shadow-md sm:p-4">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-700"><I className="h-6 w-6" aria-hidden /></span>
                    <span className="text-xs font-semibold text-slate-800 sm:text-sm">{c.name}</span>
                    {c.product_count > 0 && <span className="text-[11px] text-slate-500">{c.product_count} sản phẩm</span>}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="featured-title">
          <div className="mb-4 flex items-end justify-between">
            <h2 id="featured-title" className="text-xl font-bold text-slate-900">Sản phẩm nổi bật</h2>
            <Link to="/products" className="text-sm font-semibold text-blue-700 hover:underline">Xem tất cả</Link>
          </div>
          {prods.error ? <ErrorState message={prods.error} onRetry={prods.reload} /> : prods.loading ? <SkeletonGrid /> : <ProductGrid products={featured} />}
        </section>

        {prods.data && <Recommendations all={prods.data.products} />}
      </div>
    </div>
  );
}
