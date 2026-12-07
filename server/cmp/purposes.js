// Danh mục mục đích MẪU của demo. Đây KHÔNG phải mã mục đích chính thức của CMP.
// basis: ESSENTIAL = xử lý thiết yếu (thực hiện hợp đồng/dịch vụ), không cần consent;
//        CONSENT   = tùy chọn, chỉ chạy khi có consent GRANTED hiện hành.
export const PURPOSES = [
  { code: 'ACCOUNT_MANAGEMENT', name: 'Quản lý tài khoản', basis: 'ESSENTIAL', description: 'Tạo, đăng nhập và bảo vệ tài khoản của bạn.' },
  { code: 'ORDER_PROCESSING', name: 'Xử lý đơn hàng', basis: 'ESSENTIAL', description: 'Xác nhận, giao hàng và hỗ trợ bảo hành cho đơn hàng.' },
  { code: 'CUSTOMER_SUPPORT', name: 'Chăm sóc khách hàng', basis: 'ESSENTIAL', description: 'Trả lời yêu cầu hỗ trợ bạn gửi cho chúng tôi.' },
  { code: 'ANALYTICS', name: 'Phân tích sử dụng', basis: 'CONSENT', description: 'Đo lường lượt xem trang để cải thiện website (mô phỏng, không gửi ra ngoài).' },
  { code: 'PERSONALIZATION', name: 'Cá nhân hóa', basis: 'CONSENT', description: 'Gợi ý sản phẩm dựa trên lịch sử mua hàng của bạn.' },
  { code: 'EMAIL-MARKETING', name: 'Email khuyến mãi', basis: 'CONSENT', description: 'Gửi email ưu đãi và sản phẩm mới.' },
  { code: 'SMS-MARKETING', name: 'SMS khuyến mãi', basis: 'CONSENT', description: 'Gửi tin nhắn SMS ưu đãi.' },
  { code: 'THIRD_PARTY_ADVERTISING', name: 'Quảng cáo bên thứ ba', basis: 'CONSENT', description: 'Chia sẻ tín hiệu với đối tác quảng cáo để hiển thị quảng cáo phù hợp.' },
];

export const PURPOSE_CODES = new Set(PURPOSES.map((p) => p.code));
export const CONSENT_PURPOSES = PURPOSES.filter((p) => p.basis === 'CONSENT').map((p) => p.code);
export const isEssential = (code) => PURPOSES.find((p) => p.code === code)?.basis === 'ESSENTIAL';
