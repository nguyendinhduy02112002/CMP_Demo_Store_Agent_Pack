# 05 — Kịch bản nghiệm thu
Mỗi test ghi mode, setup, action, expected, actual, evidence, status. MOCK PASS không đồng nghĩa LIVE PASS. Dùng node:test cho backend và Playwright cho E2E; ưu tiên test có giá trị, không cần framework QA nặng.
| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| T01 | Guest mở website lần đầu | Banner theo mode; không consent mặc định, không optional tracker |
| T02 | Guest grant/reject rồi reload | Trạng thái đúng theo phiên và phạm vi |
| T03 | Login/logout | Session hợp lệ; không tin ID browser; logout xóa context |
| T04 | Guest consent rồi login | Không tự merge subject |
| T05 | Grant marketing rồi withdraw | Hành động sau withdrawal bị chặn |
| T06 | Decision ALLOW/DENY/timeout | Chỉ ALLOW chạy simulator; lỗi fail closed |
| T07 | T3 independent binding | VERIFIED đúng phạm vi; PENDING/CONFLICT/UNLINKED không cấp quyền |
| T08 | T3 không thu thập | Kiểm tra Decision trước hành động |
| T09 | JWS hợp lệ/sai chữ ký/aud/exp/replay | Chỉ receipt hợp lệ được chấp nhận theo contract |
| T10 | Webhook hợp lệ/sai HMAC/quá hạn/trùng | Từ chối lỗi; trùng không tạo side effect |
| T11 | GRANTED cũ sau WITHDRAWN | Không rollback state |
| T12 | LIVE thiếu config hoặc mất kết nối | Hiển thị lỗi; không fallback MOCK |
| T13 | Register/cart/checkout | Hoạt động thật trên DB demo; không cần marketing consent |
| T14 | Desktop/mobile | Không overflow, thao tác banner/form được |
| T15 | User thường truy cập console | 403 hoặc chuyển hướng an toàn |
| T16 | Reset demo | Chỉ reset dữ liệu local được phép; không xóa CMP evidence |
| T17 | Late binding | Đồng bộ state hiện hành, không replay grant cũ |
| T18 | CSRF, input, giá giả, session | Chặn thao tác trái phép; server tính giá |
LIVE T02/T04–T11/T17 chỉ PASS khi chạy với CMP thật và contract tương ứng. Ghi blocker nếu chưa có. Chụp screenshot desktop/mobile và lưu test report.
