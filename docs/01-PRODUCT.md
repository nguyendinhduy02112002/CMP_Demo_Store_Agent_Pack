# 01 — Phạm vi sản phẩm
## Mục tiêu
ABC Retail là cửa hàng công nghệ giả lập, chạy độc lập với CMP, có giao diện tiếng Việt, giá VND, responsive desktop/mobile web (không phải native app). Mục tiêu chính là demo vòng đời consent và tích hợp hệ thống khách hàng/T3.
## P0
Trang chủ, danh mục/tìm kiếm sản phẩm, chi tiết, giỏ hàng, checkout giả lập, đăng ký/đăng nhập/đăng xuất, tài khoản, privacy policy mẫu, privacy center, demo console. Seed ít nhất 20 sản phẩm, 5 danh mục, 3 khách hàng và 1 admin demo. Đơn hàng lưu SQLite; không thanh toán thật. Form đăng ký gồm tên, email, điện thoại, mật khẩu; checkout gồm tên người nhận, email, điện thoại, địa chỉ. Không yêu cầu marketing để mua hàng hoặc đăng ký.
## P1
Lịch sử đơn hàng, cá nhân hóa giả lập, CRM/T3 độc lập và kiểm thử binding nâng cao. DSAR chỉ tích hợp nếu contract có sẵn; không giả vờ đã xử lý.
## Mục đích mẫu
ACCOUNT_MANAGEMENT, ORDER_PROCESSING, CUSTOMER_SUPPORT, ANALYTICS, PERSONALIZATION, EMAIL-MARKETING, SMS-MARKETING, THIRD_PARTY_ADVERTISING. Đây là mã demo, không phải mã CMP chính thức. Không mặc định mọi mục đích đều cần consent; căn cứ xử lý thiết yếu phải được phân biệt với tùy chọn marketing/analytics. Không checkbox chọn sẵn. Chính sách quyền riêng tư ghi rõ là mẫu, chưa được phê duyệt pháp lý.
