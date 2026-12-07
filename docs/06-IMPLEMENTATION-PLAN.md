# 06 — Backlog triển khai
Estimate là đề xuất cho 1 developer có AI hỗ trợ, chưa xác minh workspace. Không ép hoàn thành bằng cách bỏ kiểm thử. P0 trước P1. LIVE là nhánh phụ thuộc contract, không chặn demo MOCK.
| ID | Task | Phụ thuộc | Ưu tiên | Giờ |
|---|---|---|---|---:|
| D01 | Khởi tạo project, scripts, config | — | P0 | 2 |
| D02 | SQLite schema, seed, auth/session | D01 | P0 | 4 |
| D03 | Layout responsive, trang chủ, catalog/detail | D01 | P0 | 5 |
| D04 | Cart, checkout, account, API wiring | D02,D03 | P0 | 4 |
| D05 | Mock adapter, banner, privacy center | D02,D03 | P0 | 4 |
| D06 | Simulator, decision mock, console | D05 | P0 | 4 |
| D07 | LIVE adapter skeleton, config, contract inventory | D05 | P0 | 2 |
| D08 | Test, responsive QA, README | D04,D06,D07 | P0 | 5 |
| D09 | T3 independent mock, binding, webhook/receipt fixtures | D06 | P1 | 5 |
| D10 | LIVE SDK, identity, decision, receipt, webhook | D07, approved contracts | P1* | TBD |
| D11 | Regression và demo rehearsal | D08,D09 nếu chọn,D10 nếu có | P0 | 2 |
P0 tổng 32 giờ, P1 mock nâng cao 5 giờ; LIVE chưa estimate. D10 trở thành P0 khi mục tiêu là demo tích hợp thật. Không coi 32 giờ là cam kết. 
## Thứ tự
Ngày 1: D01–D02, bắt đầu D03. Ngày 2: D03–D04. Ngày 3: D05–D06. Ngày 4: D07–D08. Ngày 5: D11 và D09 nếu đủ capacity. Có thể điều chỉnh theo kết quả test. Sau mỗi task ghi trạng thái TODO/DOING/DONE/BLOCKED, file sửa, lệnh test, actual time, blocker. Nếu thiếu contract LIVE, tiếp tục MOCK, không tự đoán.
