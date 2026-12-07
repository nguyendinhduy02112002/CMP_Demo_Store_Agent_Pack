import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

export default function PrivacyPolicy() {
  const purposes = [
    ['Quản lý tài khoản', 'Thiết yếu — cần để cung cấp dịch vụ', 'Họ tên, email, số điện thoại, mật khẩu (đã băm)'],
    ['Xử lý đơn hàng', 'Thiết yếu — thực hiện hợp đồng mua bán', 'Tên người nhận, email, số điện thoại, địa chỉ, sản phẩm'],
    ['Chăm sóc khách hàng', 'Thiết yếu — khi bạn yêu cầu hỗ trợ', 'Thông tin liên hệ, nội dung yêu cầu'],
    ['Phân tích sử dụng', 'Consent — tùy chọn', 'Đường dẫn trang đã xem (mô phỏng cục bộ)'],
    ['Cá nhân hóa', 'Consent — tùy chọn', 'Danh mục sản phẩm từ lịch sử đơn hàng'],
    ['Email khuyến mãi', 'Consent — tùy chọn', 'Email'],
    ['SMS khuyến mãi', 'Consent — tùy chọn', 'Số điện thoại'],
    ['Quảng cáo bên thứ ba', 'Consent — tùy chọn', 'Định danh giả danh, tín hiệu quan tâm'],
  ];
  return (
    <div className="container-page max-w-4xl py-8">
      <div className="mb-6 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="note">
        <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
        <p><strong>Văn bản MẪU phục vụ demo.</strong> Chính sách này chưa được rà soát hay phê duyệt pháp lý và không áp dụng cho bất kỳ doanh nghiệp thật nào.</p>
      </div>
      <article className="card space-y-6 p-6 leading-relaxed text-slate-700 sm:p-8">
        <header>
          <h1 className="text-3xl font-bold text-slate-900">Chính sách quyền riêng tư (mẫu)</h1>
          <p className="mt-1 text-sm text-slate-500">ABC Retail (giả lập) · Phiên bản demo 0.1 · Cập nhật 26/11/2026</p>
        </header>
        <section>
          <h2 className="text-xl font-semibold text-slate-900">1. Chúng tôi là ai</h2>
          <p className="mt-2">ABC Retail là cửa hàng công nghệ giả lập, được dựng để trình diễn tích hợp nền tảng quản lý đồng ý (CMP). Mọi dữ liệu trên website là dữ liệu tổng hợp.</p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-slate-900">2. Mục đích và căn cứ xử lý</h2>
          <p className="mt-2">Chúng tôi phân biệt rõ xử lý <strong>thiết yếu</strong> (cần để cung cấp dịch vụ bạn yêu cầu) với xử lý <strong>tùy chọn</strong> (chỉ thực hiện khi bạn đồng ý). Từ chối mục đích tùy chọn không ảnh hưởng việc đăng ký hay mua hàng.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2 pr-3">Mục đích</th><th className="py-2 pr-3">Căn cứ</th><th className="py-2">Dữ liệu</th></tr></thead>
              <tbody>{purposes.map(([a, b, c]) => <tr key={a} className="border-b border-slate-100"><td className="py-2 pr-3 font-medium">{a}</td><td className="py-2 pr-3">{b}</td><td className="py-2">{c}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-slate-900">3. Quyền của bạn</h2>
          <p className="mt-2">Bạn có thể đồng ý, từ chối hoặc rút lại đồng ý bất cứ lúc nào tại <Link to="/privacy-center" className="text-blue-700 underline">Trung tâm quyền riêng tư</Link>. Việc rút lại có hiệu lực cho các xử lý về sau. Yêu cầu truy cập/xóa dữ liệu (DSAR) chưa được tích hợp trong bản demo.</p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-slate-900">4. Chia sẻ dữ liệu</h2>
          <p className="mt-2">Bản demo không gửi dữ liệu tới bên thứ ba thật. Các “đối tác” (CRM, quảng cáo) chỉ là trình mô phỏng cục bộ và luôn kiểm tra quyết định đồng ý trước khi “hành động”.</p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-slate-900">5. Lưu trữ và bảo mật</h2>
          <p className="mt-2">Mật khẩu được băm bằng scrypt; phiên đăng nhập dùng cookie HttpOnly. Dữ liệu demo lưu trong SQLite cục bộ và có thể bị xóa khi reset demo.</p>
        </section>
      </article>
    </div>
  );
}
