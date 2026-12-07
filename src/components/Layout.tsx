import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Home, LayoutGrid, ShoppingCart, User, Search, ShieldCheck, Terminal, FlaskConical, Truck, RotateCcw, BadgeCheck, LogOut } from 'lucide-react';
import { useCart } from '../features/CartContext';
import { useAuth } from '../features/AuthContext';
import { useConsent } from '../cmp/ConsentContext';
import { ConsentBanner } from '../cmp/ConsentBanner';
import { PreferencesDialog } from '../cmp/PreferencesDialog';
import { api } from '../lib/api';

function ModeBadge() {
  const { mode } = useConsent();
  if (!mode) return null;
  return mode === 'MOCK' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" data-testid="mode-badge">
      <FlaskConical className="h-3 w-3" aria-hidden /> MOCK
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800" data-testid="mode-badge">LIVE</span>
  );
}

function SearchBox({ className = '' }: { className?: string }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => {
    setQ(params.get('q') ?? '');
  }, [params]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    nav(`/products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };
  return (
    <form role="search" onSubmit={submit} className={`relative ${className}`}>
      <label htmlFor="site-search" className="sr-only">Tìm kiếm sản phẩm</label>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input id="site-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm điện thoại, laptop, tai nghe…" className="input rounded-full pl-10" />
    </form>
  );
}

function Header() {
  const { count } = useCart();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const cats = [
    ['phone', 'Điện thoại'], ['laptop', 'Laptop'], ['tablet', 'Máy tính bảng'], ['audio', 'Âm thanh'], ['watch', 'Đồng hồ'], ['accessory', 'Phụ kiện'],
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="hidden bg-blue-800 text-xs text-blue-50 md:block">
        <div className="container-page flex h-8 items-center justify-between">
          <span>Website DEMO trình diễn quản lý đồng ý (CMP) — không phải cửa hàng thật, không thanh toán thật.</span>
          <span className="flex gap-4">
            <Link to="/privacy-center" className="hover:underline">Trung tâm quyền riêng tư</Link>
            <Link to="/privacy-policy" className="hover:underline">Chính sách quyền riêng tư</Link>
          </span>
        </div>
      </div>
      <div className="container-page flex h-16 items-center gap-3 md:gap-6">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="ABC Retail — Trang chủ">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-700 text-sm font-black text-white">ABC</span>
          <span className="hidden text-lg font-bold text-slate-900 sm:block">ABC Retail</span>
        </Link>
        <ModeBadge />
        <SearchBox className="hidden flex-1 md:block" />
        <nav className="ml-auto flex items-center gap-1" aria-label="Tài khoản và giỏ hàng">
          {user?.role === 'admin' && (
            <Link to="/demo-console" className="btn-ghost btn-sm hidden lg:inline-flex"><Terminal className="h-4 w-4" aria-hidden /> Console</Link>
          )}
          {user ? (
            <>
              <Link to="/account" className="btn-ghost btn-sm hidden md:inline-flex" data-testid="header-account"><User className="h-4 w-4" aria-hidden /> {user.name.split(' ').slice(-1)[0]}</Link>
              <button className="btn-ghost btn-sm hidden md:inline-flex" onClick={async () => { await logout(); nav('/'); }} aria-label="Đăng xuất"><LogOut className="h-4 w-4" aria-hidden /></button>
            </>
          ) : (
            <Link to="/login" className="btn-ghost btn-sm hidden md:inline-flex"><User className="h-4 w-4" aria-hidden /> Đăng nhập</Link>
          )}
          <Link to="/cart" className="btn-ghost btn-sm relative" aria-label={`Giỏ hàng (${count} sản phẩm)`}>
            <ShoppingCart className="h-5 w-5" aria-hidden />
            <span className="hidden md:inline">Giỏ hàng</span>
            {count > 0 && <span className="absolute -top-0.5 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white md:static" data-testid="cart-count">{count}</span>}
          </Link>
        </nav>
      </div>
      <div className="container-page pb-3 md:hidden"><SearchBox /></div>
      <nav className="hidden border-t border-slate-100 md:block" aria-label="Danh mục">
        <div className="container-page flex h-11 items-center gap-1 overflow-x-auto no-scrollbar">
          <NavLink to="/products" end className={({ isActive }) => `btn-ghost btn-sm ${isActive ? 'text-blue-700' : ''}`}><LayoutGrid className="h-4 w-4" aria-hidden /> Tất cả</NavLink>
          {cats.map(([id, name]) => <Link key={id} to={`/products?category=${id}`} className="btn-ghost btn-sm whitespace-nowrap">{name}</Link>)}
        </div>
      </nav>
    </header>
  );
}

function Footer() {
  const { openPreferences, mode, status } = useConsent();
  return (
    <footer className="mt-16 bg-slate-900 pb-24 text-slate-300 md:pb-0">
      <div className="container-page grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-lg font-bold text-white">ABC Retail</p>
          <p className="mt-2 text-sm text-slate-400">Cửa hàng công nghệ giả lập phục vụ demo tích hợp CMP. Dữ liệu là tổng hợp.</p>
        </div>
        <div>
          <p className="font-semibold text-white">Mua sắm</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            <li><Link to="/products" className="hover:text-white">Tất cả sản phẩm</Link></li>
            <li><Link to="/cart" className="hover:text-white">Giỏ hàng</Link></li>
            <li><Link to="/account" className="hover:text-white">Tài khoản</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white">Quyền riêng tư</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            <li><Link to="/privacy-policy" className="hover:text-white">Chính sách quyền riêng tư (mẫu)</Link></li>
            <li><Link to="/privacy-center" className="hover:text-white">Trung tâm quyền riêng tư</Link></li>
            {(mode === 'MOCK' || status === 'ready') && <li><button className="hover:text-white" onClick={openPreferences} data-testid="footer-open-prefs">Tùy chỉnh cookie & consent</button></li>}
          </ul>
        </div>
        <div className="text-sm text-slate-400">
          <p className="font-semibold text-white">Lưu ý demo</p>
          <p className="mt-2">Không thanh toán thật, không gửi email/SMS thật. Không nhập dữ liệu cá nhân thật.</p>
        </div>
      </div>
      <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">© 2026 ABC Retail (giả lập) — CMP Demo Store</div>
    </footer>
  );
}

function BottomNav() {
  const { count } = useCart();
  const { user } = useAuth();
  const item = 'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium';
  const cls = ({ isActive }: { isActive: boolean }) => `${item} ${isActive ? 'text-blue-700' : 'text-slate-500'}`;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Điều hướng chính" data-testid="bottom-nav">
      <div className="flex h-16">
        <NavLink to="/" end className={cls}><Home className="h-5 w-5" aria-hidden />Trang chủ</NavLink>
        <NavLink to="/products" className={cls}><LayoutGrid className="h-5 w-5" aria-hidden />Danh mục</NavLink>
        <NavLink to="/cart" className={cls}>
          <span className="relative"><ShoppingCart className="h-5 w-5" aria-hidden />{count > 0 && <span className="absolute -top-1.5 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{count}</span>}</span>
          Giỏ hàng
        </NavLink>
        <NavLink to={user ? '/account' : '/login'} className={cls}><User className="h-5 w-5" aria-hidden />Tài khoản</NavLink>
      </div>
    </nav>
  );
}

/** Analytics: chỉ gửi khi ANALYTICS = GRANTED (server kiểm tra lại, fail closed) — dữ liệu đi tới hệ thống T3 Analytics. */
function AnalyticsTracker() {
  const loc = useLocation();
  const { isGranted, status, snapshot } = useConsent();
  const granted = status === 'ready' && isGranted('ANALYTICS');
  const ref = snapshot?.refs.analytics;
  useEffect(() => {
    if (!granted || !ref) return;
    // Business request + REF → backend kiểm Decision rồi mới chuyển sang T3 Analytics.
    api.post('/api/cmp/track', { event: 'page_view', path: loc.pathname, ref }).catch(() => {});
  }, [loc.pathname, granted, ref]);
  return null;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0); // Chromium mới trả về Promise → không được return
  }, [pathname]);
  return null;
}

export function TrustBar() {
  const items = [
    [Truck, 'Miễn phí giao hàng', 'Đơn từ 500.000₫'],
    [RotateCcw, 'Đổi trả 30 ngày', 'Lỗi do nhà sản xuất'],
    [BadgeCheck, 'Hàng chính hãng', 'Bảo hành 12 tháng'],
    [ShieldCheck, 'Tôn trọng quyền riêng tư', 'Bạn kiểm soát dữ liệu'],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(([I, t, d]) => (
        <div key={t} className="card flex items-center gap-3 p-3 sm:p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><I className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{t}</p><p className="text-xs text-slate-500">{d}</p></div>
        </div>
      ))}
    </div>
  );
}

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Bỏ qua tới nội dung</a>
      <ScrollTop />
      <AnalyticsTracker />
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <BottomNav />
      <ConsentBanner />
      <PreferencesDialog />
    </div>
  );
}
