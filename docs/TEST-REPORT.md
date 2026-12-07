# Báo cáo kiểm thử — CMP Demo Store + hệ thống T3

- Ngày chạy: 26/11/2026 · Windows 11 Pro, Node 22.18.0, npm 10.9.3, Playwright 1.65.1 (Chromium)
- `npm test`: **40/40 PASS** — mỗi file test khởi động web + mock CMP **và** t3-service thật trên cổng ngẫu nhiên, DB in-memory riêng từng hệ thống.
- `npm run test:e2e`: **17/17 PASS** — web `:3210` + T3 `:3310`, DB riêng trong `test-results/`.
- Kiểm tra thủ công: `npm install`, `npm run build`, `npm start` (web + T3 cùng lên, dashboard T3 phục vụ được), `npm run dev` (3 process; consent qua proxy Vite → mock CMP cấp REF → webhook tới T3 `ACK_PERSISTED_PENDING`), LIVE trên trình duyệt (lần chạy trước khi tách T3).
- Evidence: output terminal, `test-results/e2e-results.json`, `playwright-report/`, [screenshots/](screenshots/) (gồm `t3-dashboard-desktop.png`, `t3-dashboard-mobile.png`).

> **MOCK PASS ≠ LIVE PASS.** Các kịch bản consent/REF/binding/webhook/receipt PASS ở **MOCK** (mock CMP + T3 thật). Ở **LIVE** chúng **BLOCKED** vì chưa có contract CMP. Sơ đồ `CMP.drawio` dùng làm nguồn **luồng**, không phải contract.

| ID | Mode | Kịch bản | Kết quả thực tế | Evidence | Status |
|---|---|---|---|---|---|
| T01 | MOCK | Khách lần đầu | Banner MOCK; purpose tùy chọn `null`; không gọi track; T3 không có bản ghi trước consent | consent-mock, t3-integration "REF-01/02", storefront E2E #7 | PASS |
| T01 | LIVE | Thiếu config | Không banner giả, privacy center `NOT_CONFIGURED` | live-mode, screenshot `live-not-configured-privacy-center.png` | PASS |
| T02 | MOCK | Grant/reject → reload; phiên khác | Đúng | consent-mock, E2E #7 #8 | PASS |
| T03 | MOCK | Login/logout/session | Rotate, HttpOnly/Lax, logout hủy, 429 | auth-security, E2E #12 #13 | PASS |
| T04 | MOCK | Guest consent → login | Không merge, subject mới | consent-mock | PASS |
| T05 | MOCK | Grant → withdraw | Simulator BLOCKED; **T3 nhận webhook WITHDRAWN, T3 gửi email BLOCKED (`LOCAL_STATE_WITHDRAWN`)** | consent-mock, t3-integration, E2E t3-flow #16 | PASS |
| T06 | MOCK | Decision ALLOW/DENY/TIMEOUT/ERROR | Fail closed ở backend web **và ở T3** (`DECISION_ERROR`) | consent-mock, t3-integration "T06 tại T3" | PASS |
| T07 | MOCK | Binding T3 (EXTERNAL_REF) | Ingest → Binding API → VERIFIED; UNLINKED → `BINDING_UNLINKED`, Decision `SUBJECT_UNRESOLVED`; CONFLICT → 409, bị chặn; bind lại → ALLOWED | t3-integration "T07" | PASS |
| T08 | MOCK | T3 không thu thập consent (quảng cáo) | Chỉ Decision API: BLOCKED → grant → ALLOWED | t3-integration "T08" | PASS |
| T09 | MOCK | Receipt JWS | VALID/REPLAY/BAD_SIGNATURE/BAD_AUDIENCE/EXPIRED/SUBJECT_MISMATCH/ALG_NOT_ALLOWED/UNKNOWN_KEY/BAD_ISSUER/MISSING_TRANSACTION | receipt.test, E2E #15 | PASS |
| T10 | MOCK | Webhook **tại T3** | 200 hợp lệ; sai HMAC / body sửa / quá hạn / thiếu header / **secret của T3 khác** → 401; trùng → `ACK_DUPLICATE`, inbox không tăng | t3-integration "T10 tại T3", E2E #15 | PASS |
| T11 | MOCK | GRANTED cũ sau WITHDRAWN **tại T3** | `STALE_IGNORED`, giữ WITHDRAWN v5 | t3-integration "T11 tại T3" | PASS |
| T12 | LIVE | Thiếu config / không contract / mất kết nối | Web NOT_CONFIGURED/BLOCKED/UNREACHABLE; mock API tắt; **T3 webhook 503**; secret không lộ | live-mode | PASS |
| T13 | MOCK | Register/cart/checkout | Đơn lưu SQLite; checkbox email không chọn sẵn; **checkout có REF → chỉ gửi trường được phép sang T3**; T3 tắt → đơn vẫn thành công (`T3_ERROR`) | shop, t3-integration, E2E #11 | PASS |
| T14 | MOCK | 5 viewport | Không tràn ngang (store, console, **dashboard T3 390px**); banner/dialog thao tác được | responsive E2E #1–#6, t3-flow #16 | PASS |
| T15 | MOCK | Console theo role | Guest → login; customer 403 | auth-security, E2E #14 | PASS |
| T16 | MOCK + LIVE | Reset | MOCK xóa consent/REF/binding/delivery/receipt; LIVE không xóa evidence; T3 reset riêng | consent-mock, live-mode | PASS |
| T17 | MOCK | Late binding | 3 event `WAITING_BINDING` → binding → chỉ bản mới nhất `DELIVERED`, 2 bản cũ `SUPERSEDED`; T3 nhận v3 (cả đường đăng nhập và đường checkout của khách vãng lai) | t3-integration "T17…" (2 test) | PASS |
| T18 | MOCK | CSRF/input/giá giả/session | Như trước + REF giả/của người khác → `REF_MISMATCH`; sai API key T3/mock CMP → 401 | auth-security, shop, t3-integration | PASS |
| REF-06 | MOCK | Webhook tới trước dữ liệu | `ACK_PERSISTED_PENDING` → dữ liệu tới → bản ghi có ngay state | t3-integration "REF-06" | PASS |
| T02, T04–T11, T17 | LIVE | — | Chưa có contract CMP | — | BLOCKED |

## Lỗi phát hiện và đã sửa

1. Trang trắng khi điều hướng (Chromium mới: `window.scrollTo` trả về Promise) — `src/components/Layout.tsx`.
2. (Kiến trúc cũ) T3 mất liên kết gốc khi đổi binding — đã thay bằng kiến trúc T3 riêng.
3. E2E: hai server khởi động song song và cùng xóa một DB → mỗi hệ thống tự làm mới DB của mình (`T3_RESET_ON_START`).
