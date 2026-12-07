# CMP Demo Store — ABC Retail + hệ thống T3

Bộ demo **độc lập** (không phải CMP Admin, không chứa source CMP) mô phỏng **môi trường khách hàng** trong sơ đồ CMP (`CMP.drawio`, trang SYS-01/04, REF-00…07, DS-01/02):

| Hệ thống | Thư mục | Cổng mặc định | DB riêng | Vai trò trong sơ đồ |
|---|---|---|---|---|
| Website/App (React) | `src/` | 5173 (dev) | — | Website / Mobile App, tích hợp CMP SDK (adapter) |
| Customer Backend (Express) | `server/` | 3000 | `data/demo.db` | Customer Backend: Identity Assertion / Decision API, gửi *dữ liệu nghiệp vụ + REF* cho T3 |
| **Mock CMP** (chỉ ở MOCK) | `server/cmp/`, `/api/mock-cmp/*` | 3000 | bảng `mock_*` | Thay thế CMP SaaS khi chưa có CMP thật: consent, receipt, REF, Binding/Decision API, gửi Consent Webhook |
| **Hệ thống T3** (service riêng) | `t3-service/` | 3300 | `data/t3.db` | T3 Analytics (`CMP_REF`) + T3 CRM/Marketing (`EXTERNAL_REF`): nhận webhook **trực tiếp từ CMP** và dữ liệu từ Customer Backend |

```
 Chủ thể ─► Website ◄─► (CMP SDK) ◄─► CMP ──── Consent Webhook (HMAC) ────► T3
               │                       ▲  ▲                                 │
               └─ yêu cầu + REF ─► Customer Backend ─ Decision ─┘  └─ Binding / Decision API ─┘
                                        └──── dữ liệu cá nhân + REF (sau Decision ALLOW) ────► T3
```

- **MOCK** (mặc định): mock CMP mô phỏng toàn bộ luồng, có nhãn `MOCK` rõ ràng. **Không phải evidence CMP thật.**
- **LIVE**: skeleton. Chưa có contract CMP được kiểm chứng → mọi chức năng phụ thuộc CMP trả `NOT_CONFIGURED`/`BLOCKED`, **không fallback MOCK**.

Tài liệu: [docs/01–07](docs/) · Tiến độ: [PROGRESS.md](PROGRESS.md) · Báo cáo test: [docs/TEST-REPORT.md](docs/TEST-REPORT.md).

## Yêu cầu

- **Node.js ≥ 22.13** (đã kiểm tra Node 22.18.0, npm 10.9.3, Windows 11 PowerShell). Dùng `node:sqlite` tích hợp sẵn.
- Không cần Docker / database server. Chỉ để chạy E2E: Playwright Chromium (`npx playwright install chromium` nếu chưa có).

## Chạy nhanh (PowerShell)

```powershell
npm install
Copy-Item .env.example .env      # tùy chọn — không có .env thì dùng khóa mặc định cho dev (có cảnh báo)
npm run dev
```

| Lệnh | Mô tả |
|---|---|
| `npm run dev` | Chạy 3 process: API web `:3000` (tự reload), Vite `:5173` (proxy `/api`), **T3** `:3300` (tự reload). Mở **http://127.0.0.1:5173** (store) và **http://127.0.0.1:3300** (dashboard T3) |
| `npm run build` | Type-check + build frontend vào `dist/` |
| `npm start` | Production: web `:3000` (phục vụ `dist/` + API + mock CMP) và T3 `:3300`. Cần `npm run build` trước. Chạy riêng: `npm run start:web`, `npm run start:t3` |
| `npm test` | Test backend `node:test` (khởi động web + T3 thật trên cổng ngẫu nhiên, DB in-memory) |
| `npm run test:e2e` | Build + Playwright (web `:3210`, T3 `:3310`, DB riêng trong `test-results/`); chụp screenshot vào `docs/screenshots/` |
| `npm run test:all` | `npm test` + `npm run test:e2e` |
| `npm run db:reset` | Tạo lại DB web/mock CMP (seed) và xóa DB T3 (dừng server trước) |

## Tài khoản demo (chỉ local)

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Khách hàng | `an.nguyen@example.test`, `binh.tran@example.test`, `cuong.le@example.test` | `Demo@12345` |
| Admin demo | `admin@example.test` | `Demo@12345` |

Dữ liệu tổng hợp (domain `.test`). Không thanh toán thật, không gửi email/SMS thật. Dashboard T3 chỉ bind `127.0.0.1`, không có đăng nhập — **chỉ dùng local**.

## Luồng theo sơ đồ CMP (MOCK)

1. **Ghi consent (REF-01):** khách chọn trên banner/Privacy Center → mock CMP ghi state + version, ký receipt JWS (backend web xác minh), **cấp REF ngẫu nhiên riêng cho từng T3** có purpose liên quan, trả REF cho web.
2. **Dữ liệu nghiệp vụ + REF (REF-02):** web gửi yêu cầu kèm REF → Customer Backend xác thực session, gọi **Decision API** từng purpose, **đối chiếu REF** với tham chiếu CMP trả về (REF giả/của người khác → `REF_MISMATCH`), rồi chỉ gửi trường được phép:
   - Analytics: page view + REF → T3 Analytics (khi `ANALYTICS` = ALLOW).
   - CRM: email chỉ khi `EMAIL-MARKETING`, số điện thoại chỉ khi `SMS-MARKETING` → T3 CRM (khi lưu consent đã đăng nhập, hoặc khi checkout có REF).
   - Lỗi/timeout/DENY → không gửi (fail closed). Đơn hàng luôn thành công, không phụ thuộc T3.
3. **Binding (EXTERNAL_REF, REF-00/06):** T3 CRM lưu dữ liệu bằng mã riêng `CRM-xxxx` rồi gọi **Binding API** (REF ↔ External ID). Trùng → `CONFLICT`.
4. **Consent Webhook trực tiếp CMP → T3 (REF-05/07):** mỗi thay đổi consent → mock CMP gửi webhook (HMAC) tới `T3 /webhooks/cmp/{analytics|crm}` với REF (CMP_REF) hoặc External ID (EXTERNAL_REF). Chưa binding → `WAITING_BINDING`; binding xong → **chỉ giao state mới nhất mỗi purpose** (event cũ `SUPERSEDED`). T3 tắt → thử lại có backoff.
5. **T3 xử lý webhook:** xác minh HMAC + cửa sổ 5 phút, bỏ trùng theo `event_id` (`ACK_DUPLICATE`), không cho version cũ ghi đè (`STALE_IGNORED`), chưa có bản ghi → lưu chờ (`ACK_PERSISTED_PENDING`) và áp khi dữ liệu tới.
6. **T3 hành động:** email/SMS cần binding `VERIFIED` + state local `GRANTED` + Decision `ALLOW`; quảng cáo (T3 không thu thập consent) **chỉ dựa vào Decision API**.

> Phần "gửi webhook" của mock CMP chỉ là mô phỏng tối thiểu để T3 nhận được event — **không** phải Outbox/Delivery Worker của CMP. Header, chuỗi ký, payload, đường dẫn Binding/Decision là **fixture nội bộ**; sơ đồ CMP mô tả luồng nhưng chưa phải contract API.

## Các trang

Store: `/` · `/products` · `/products/:id` · `/cart` · `/checkout` · `/register` · `/login` · `/account` · `/privacy-policy` (mẫu) · `/privacy-center` (hiển thị REF đã che) · `/demo-console` (admin: mode, decision, simulator, fault injection, **Mock CMP → T3** (cấu hình, binding, trạng thái giao), fixture webhook → T3, fixture receipt, timeline, contract inventory, reset).
T3: `http://127.0.0.1:3300/` — bản ghi, binding, consent T3 biết qua webhook, trạng thái chờ, webhook inbox, nhật ký, nút hành động.

## Xem giao diện mobile

Chrome/Edge → `F12` → `Ctrl+Shift+M` → chọn 390×844, 375×812, 768×1024. Screenshot 5 viewport + dashboard T3 ở [docs/screenshots/](docs/screenshots/).

## Cấu hình

Xem [.env.example](.env.example) (tên biến là đề xuất nội bộ). Web và T3 cùng đọc file `.env` ở thư mục gốc.

| Biến | Dùng bởi | Ghi chú |
|---|---|---|
| `APP_MODE` | web, T3 | `MOCK` \| `LIVE` |
| `PORT`, `HOST`, `SESSION_SECRET`, `DB_PATH` | web | `SESSION_SECRET` ≥ 32 ký tự ngẫu nhiên |
| `T3_PORT`, `T3_DB_PATH` | T3 | mặc định `3300`, `./data/t3.db` |
| `T3_SERVICE_URL` | web | URL T3 (backend gửi dữ liệu; mock CMP gửi webhook) |
| `CMP_MOCK_BASE_URL` | T3 | URL mock CMP để gọi Binding/Decision |
| `T3_INGEST_API_KEY` | web, T3 | khóa Customer Backend ↔ T3 (tích hợp nội bộ của khách hàng) |
| `MOCK_T3_API_KEY`, `MOCK_T3_ANALYTICS_WEBHOOK_SECRET`, `MOCK_T3_CRM_WEBHOOK_SECRET` | web (mock CMP), T3 | MOCK: khóa T3 gọi CMP; secret webhook **riêng từng T3** |
| `CMP_SDK_URL`, `CMP_SDK_API_BASE`, `CMP_BANNER_KEY` | web (**public**) | LIVE — tách từ mã nhúng CMP (`src`, `data-api-base`, `data-banner-key`) |
| `CMP_API_BASE_URL`, `CMP_CLIENT_ID`, `CMP_CLIENT_SECRET`, `CMP_WEBHOOK_SECRET`, `CMP_JWKS_URL` | server-only | LIVE |

Thiếu các khóa T3 → dùng giá trị mặc định `dev-only-*` (web và T3 khớp nhau) và in cảnh báo khi khởi động.

### Cấu hình LIVE

1. `APP_MODE=LIVE` + biến `CMP_*`, khởi động lại cả web và T3.
2. Hiện chưa có contract: web → `NOT_CONFIGURED`/`BLOCKED_CONTRACT_MISSING`; `/api/mock-cmp/*` tắt; banner mô phỏng không hiển thị; T3 `/webhooks/cmp/*` → 503; T3 không gọi được Binding/Decision → không hành động (fail closed); backend không gửi dữ liệu cho T3 vì Decision không khả dụng. Mua hàng/tài khoản vẫn hoạt động.
3. Khi có contract (SDK, identity, consent, decision, receipt/JWKS, webhook, binding): cập nhật `server/cmp/contracts.js`, triển khai `server/cmp/live-adapter.js`, `src/cmp/liveAdapter.ts`, phần webhook/binding/decision của `t3-service/app.js` đúng theo contract (D10).

### Demo qua LAN (cảnh báo)

`HOST=0.0.0.0` (và `T3_HOST=0.0.0.0` nếu cần), `npm run build; npm start`, mở `http://<IP>:3000`. Chỉ trong mạng tin cậy, không dữ liệu thật, HTTP không mã hóa, dashboard T3 không có đăng nhập.

## Hướng dẫn demo T01–T18 (MOCK)

Chuẩn bị: `npm run dev`; mở 3 tab — store (khách), store ẩn danh đăng nhập `admin@example.test` → `/demo-console`, và dashboard T3 `http://127.0.0.1:3300`. Trước buổi demo: *Reset dữ liệu demo local* (console) + *Reset dữ liệu T3* (dashboard T3).

| ID | Cách demo |
|---|---|
| T01 | Cửa sổ mới: banner MOCK, mọi mục "Chưa chọn", không có request `/api/cmp/track`, dashboard T3 không có bản ghi. |
| T02 | Chấp nhận/Từ chối → reload: banner không quay lại; phiên khác độc lập. |
| T03 | Đăng nhập/đăng xuất; session rotate; `/account` cần đăng nhập. |
| T04 | Là khách đồng ý Email → đăng nhập: subject AUTHENTICATED khác, Email "Chưa chọn" (không merge). |
| T05 | Đăng nhập `binh.tran` → Privacy Center bật *Email khuyến mãi* → T3 CRM có bản ghi `VERIFIED`, email đã che, **không có SĐT**, webhook `EMAIL-MARKETING v1 GRANTED` → *Gửi email* = ALLOWED. Tắt lại → webhook `WITHDRAWN` → *Gửi email* = BLOCKED (`LOCAL_STATE_WITHDRAWN`). |
| T06 | Console → Fault injection `ERROR`/`TIMEOUT` → simulator ERROR; T3 *Gửi email* → BLOCKED (`DECISION_ERROR`) dù state local GRANTED. |
| T07 | Dashboard T3: *Hủy binding* → hành động BLOCKED (`BINDING_UNLINKED`), quảng cáo `SUBJECT_UNRESOLVED`; *Bind lại* → VERIFIED; *Thử CONFLICT* (cần 2 khách CRM VERIFIED) → CONFLICT, bị chặn. |
| T08 | Dashboard T3 → *Quảng cáo (Decision)*: chỉ gọi Decision API (`DECISION_API_ONLY`). |
| T09 | Console → Receipt fixtures (VALID / REPLAY / sai chữ ký / aud / hết hạn / sai sub / alg=none). |
| T10 | Console → *Webhook fixtures → T3*: hợp lệ 200; sai HMAC / body sửa / quá hạn → 401; trùng → `ACK_DUPLICATE`. Kiểm tra ở *Webhook inbox* của T3. |
| T11 | Console → *GRANTED cũ sau WITHDRAWN* → bước 2 `STALE_IGNORED`. |
| T12 | `$env:APP_MODE="LIVE"; npm start` → web NOT_CONFIGURED, T3 báo CMP NOT_CONFIGURED, webhook 503; không fallback. |
| T13 | Đăng ký, giỏ, checkout (checkbox email không chọn sẵn, không bắt buộc). Tick checkbox → consent + REF → liên hệ được phép chuyển sang T3 CRM. |
| T14 | DevTools 375/390/768/1440/1920: không tràn ngang (store, console, dashboard T3). |
| T15 | Khách thường → `/demo-console` 403; khách vãng lai → chuyển đăng nhập. |
| T16 | Console → Reset: xóa dữ liệu MOCK (consent, REF, binding, delivery, receipt), giữ users/orders. T3 reset riêng. |
| T17 | Khách **vãng lai**: Privacy Center bật SMS → tắt → bật (chưa có dữ liệu ở T3) → console thấy 3 delivery `WAITING_BINDING`. Checkout (nhập SĐT) → backend gửi liên hệ + REF → T3 binding → chỉ bản mới nhất `DELIVERED`, 2 bản cũ `SUPERSEDED`. |
| T18 | Tự động: CSRF, input, giá giả, JSON lỗi, payload lớn; REF giả → `REF_MISMATCH`; sai API key T3/CMP → 401. |

**PASS ở MOCK ≠ PASS ở LIVE.** LIVE T02, T04–T11, T17 chỉ PASS với CMP thật + contract (hiện BLOCKED).

## Giới hạn đã biết

- LIVE (D10) chưa triển khai — thiếu contract; sơ đồ `CMP.drawio` là nguồn thiết kế luồng, chưa phải contract API (không có endpoint, header, schema).
- T3 nhận receipt JWS trong payload webhook nhưng chưa xác minh; việc xác minh receipt hiện do backend web thực hiện.
- Rate-limit đăng nhập in-memory; dashboard T3 không có xác thực (local demo).
- DSAR chưa tích hợp.
