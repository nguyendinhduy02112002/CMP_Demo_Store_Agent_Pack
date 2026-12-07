import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import type { Category, Product } from '../lib/types';
import { ProductGrid } from '../components/ProductCard';
import { SkeletonGrid, ErrorState, EmptyState } from '../components/States';

const PRICE_RANGES = [
  { id: '', label: 'Mọi mức giá' },
  { id: '0-2000000', label: 'Dưới 2 triệu' },
  { id: '2000000-10000000', label: '2 – 10 triệu' },
  { id: '10000000-25000000', label: '10 – 25 triệu' },
  { id: '25000000-0', label: 'Trên 25 triệu' },
];
const SORTS = [
  { id: '', label: 'Nổi bật' },
  { id: 'price_asc', label: 'Giá tăng dần' },
  { id: 'price_desc', label: 'Giá giảm dần' },
  { id: 'rating', label: 'Đánh giá cao' },
  { id: 'name', label: 'Tên A–Z' },
];

export default function Products() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const price = params.get('price') ?? '';
  const sort = params.get('sort') ?? '';
  const [min, max] = price ? price.split('-') : ['', ''];

  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (category) qs.set('category', category);
  if (min && min !== '0') qs.set('min', min);
  if (max && max !== '0') qs.set('max', max);
  if (sort) qs.set('sort', sort);
  const prods = useFetch<{ products: Product[] }>(`/api/products?${qs}`);
  const cats = useFetch<{ categories: Category[] }>('/api/categories');

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };
  const catName = cats.data?.categories.find((c) => c.id === category)?.name;
  const chip = (active: boolean) => `whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-medium transition ${active ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400'}`;

  return (
    <div className="container-page py-6 sm:py-8">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-slate-900">{q ? `Kết quả cho “${q}”` : catName ?? 'Tất cả sản phẩm'}</h1>
        <p className="mt-1 text-sm text-slate-500">{prods.loading ? 'Đang tải…' : `${prods.data?.products.length ?? 0} sản phẩm`}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block" aria-label="Bộ lọc">
          <div className="card sticky top-36 space-y-6 p-5">
            <div>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">Danh mục</h2>
              <ul className="space-y-1">
                <li><button className={`w-full rounded-lg px-3 py-2 text-left text-sm ${!category ? 'bg-blue-50 font-semibold text-blue-800' : 'hover:bg-slate-50'}`} onClick={() => set('category', '')}>Tất cả</button></li>
                {cats.data?.categories.map((c) => (
                  <li key={c.id}><button className={`flex w-full justify-between rounded-lg px-3 py-2 text-left text-sm ${category === c.id ? 'bg-blue-50 font-semibold text-blue-800' : 'hover:bg-slate-50'}`} onClick={() => set('category', c.id)}>{c.name}<span className="text-slate-400">{c.product_count}</span></button></li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">Mức giá</h2>
              <ul className="space-y-1">
                {PRICE_RANGES.map((r) => (
                  <li key={r.id}><label className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-slate-50"><input type="radio" name="price" checked={price === r.id} onChange={() => set('price', r.id)} className="accent-blue-700" />{r.label}</label></li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar lg:hidden" role="group" aria-label="Lọc danh mục">
              <button className={chip(!category)} onClick={() => set('category', '')}>Tất cả</button>
              {cats.data?.categories.map((c) => <button key={c.id} className={chip(category === c.id)} onClick={() => set('category', c.id)}>{c.name}</button>)}
            </div>
            <div className="flex gap-2 sm:ml-auto">
              <label className="flex-1 sm:flex-none lg:hidden">
                <span className="sr-only">Mức giá</span>
                <select className="input" value={price} onChange={(e) => set('price', e.target.value)}>
                  {PRICE_RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </label>
              <label className="flex flex-1 items-center gap-2 sm:flex-none">
                <SlidersHorizontal className="hidden h-4 w-4 text-slate-500 sm:block" aria-hidden />
                <span className="sr-only">Sắp xếp</span>
                <select className="input" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sắp xếp">
                  {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            </div>
          </div>
          {(q || category || price) && (
            <div className="mb-4 flex flex-wrap gap-2">
              {q && <button className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-3 py-1 text-xs" onClick={() => set('q', '')}>“{q}” <X className="h-3 w-3" aria-label="Bỏ lọc" /></button>}
              <button className="text-xs font-semibold text-blue-700 hover:underline" onClick={() => setParams({}, { replace: true })}>Xóa tất cả bộ lọc</button>
            </div>
          )}
          {prods.error ? <ErrorState message={prods.error} onRetry={prods.reload} />
            : prods.loading ? <SkeletonGrid />
            : prods.data?.products.length ? <ProductGrid products={prods.data.products} />
            : <EmptyState title="Không tìm thấy sản phẩm" action={<button className="btn-primary" onClick={() => setParams({}, { replace: true })}>Xem tất cả sản phẩm</button>}>Thử từ khóa khác hoặc bỏ bớt bộ lọc.</EmptyState>}
        </div>
      </div>
    </div>
  );
}
