# 02 — UI/UX
Thiết kế storefront thật, nền sáng, xanh dương, typography rõ, ảnh sản phẩm local hoặc placeholder tự tạo, không phụ thuộc dịch vụ ảnh bên ngoài. Không biến storefront thành admin dashboard.
| Route | Nội dung |
|---|---|
| / | Header, search, hero, danh mục, sản phẩm nổi bật, footer |
| /products | Search, filter, sort, product grid |
| /products/:id | Ảnh, giá, mô tả, thêm giỏ |
| /cart | Số lượng, xóa, tổng tiền |
| /checkout | Form giao hàng, xác nhận đơn giả lập |
| /register, /login | Form xác thực, lỗi rõ ràng |
| /account | Hồ sơ, đơn hàng, privacy settings |
| /privacy-policy | Chính sách mẫu |
| /privacy-center | Trạng thái và thao tác consent |
| /demo-console | Console kỹ thuật, chỉ admin demo |
Desktop: header/search/navigation, grid 3–4 cột. Mobile: grid 2 cột, bottom nav Trang chủ/Danh mục/Giỏ hàng/Tài khoản, form dễ chạm, không tràn ngang. Kiểm tra 375x812, 390x844, 768x1024, 1440x900, 1920x1080. Banner không che toàn màn hình; preference dialog hỗ trợ keyboard, focus, đóng/mở và scroll. Nút đồng ý/từ chối có mức độ nổi bật tương đương. LIVE dùng UI SDK thật nếu được cung cấp, không dựng banner giả thay thế. Loading, empty, error, disabled phải rõ ràng. Console hiển thị mode và trạng thái kết nối, không làm rối storefront.
