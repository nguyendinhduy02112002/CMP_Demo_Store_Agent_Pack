import { Cookie, FlaskConical } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useConsent } from './ConsentContext';
import { useToast } from '../features/ToastContext';

/** Banner MOCK — chỉ hiển thị ở APP_MODE=MOCK. Không che toàn màn hình. Nút Đồng ý/Từ chối nổi bật tương đương. */
export function ConsentBanner() {
  const c = useConsent();
  const toast = useToast();
  const { pathname } = useLocation();
  // Privacy Center đã có đủ điều khiển; console kỹ thuật không bị banner che.
  if (!c.bannerVisible || c.prefsOpen || pathname === '/privacy-center' || pathname === '/demo-console') return null;

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast(msg, 'success');
    } catch (e) {
      toast(`Không lưu được lựa chọn: ${(e as Error).message}`, 'error');
    }
  };

  return (
    <section
      role="region"
      aria-label="Thông báo quyền riêng tư"
      data-testid="consent-banner"
      className="fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-h-[55vh] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl md:bottom-4 md:p-5"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Cookie className="h-5 w-5 text-blue-700" aria-hidden />
        <h2 className="text-base font-semibold text-slate-900">Quyền riêng tư của bạn</h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <FlaskConical className="h-3 w-3" aria-hidden /> MOCK MODE — banner mô phỏng
        </span>
      </div>
      <p className="text-[13px] leading-relaxed text-slate-600 sm:text-sm">
        ABC Retail dùng dữ liệu cần thiết để vận hành tài khoản và đơn hàng. Với phân tích, cá nhân hóa, email/SMS khuyến mãi và quảng cáo bên thứ ba,
        chúng tôi chỉ thực hiện khi bạn đồng ý. Bạn có thể thay đổi bất cứ lúc nào tại{' '}
        <Link to="/privacy-center" className="font-medium text-blue-700 underline">Trung tâm quyền riêng tư</Link>. Mua hàng không yêu cầu đồng ý marketing.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-3 [&>button:last-child]:col-span-2 sm:[&>button:last-child]:col-span-1">
        <button type="button" disabled={c.saving} onClick={() => run(c.rejectAll, 'Đã từ chối các mục đích tùy chọn.')} className="btn-consent">
          Từ chối tất cả
        </button>
        <button type="button" disabled={c.saving} onClick={() => run(c.acceptAll, 'Đã đồng ý các mục đích tùy chọn.')} className="btn-consent">
          Chấp nhận tất cả
        </button>
        <button type="button" disabled={c.saving} onClick={c.openPreferences} className="btn-outline">
          Tùy chỉnh
        </button>
      </div>
    </section>
  );
}
