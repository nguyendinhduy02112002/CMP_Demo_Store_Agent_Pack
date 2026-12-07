# Tiến độ

Cập nhật: 26/11/2026. **MOCK: hoàn thành (P0 + D09). LIVE: chưa tích hợp — BLOCKED do chưa có contract CMP.**
Kết quả kiểm thử (sau D12): `npm test` 45/45 PASS (sau D15), `npm run test:e2e` 17/17 PASS (sau D16) — chi tiết ở [docs/TEST-REPORT.md](docs/TEST-REPORT.md).
Giờ thực tế là ước lượng thời gian làm việc của agent trong một phiên liên tục (không phải giờ developer).

| Task | Status | Actual hours | Evidence / blocker |
|---|---|---|---|
| D01 | DONE | ~0.5 | `package.json` (1 package, lockfile), `vite.config.ts` (proxy `/api`), `tsconfig.json`, `.env.example`, `.gitignore`, `server/config.js`, `server/index.js`. Script dev/build/start/test/test:e2e/db:reset. Kiểm tra: `npm install`, `npm run dev`, `npm run build`, `npm start` chạy được trên Windows. |
| D02 | DONE | ~1 | `server/db/` (node:sqlite, `migrations/001_init.sql`, seed idempotent: 24 sản phẩm, 6 danh mục, 3 khách + 1 admin, T3), `server/auth/` (scrypt, session store SQLite + rotate, CSRF + Origin, login limiter), `server/routes/auth.js`. Test: `tests/server/auth-security.test.js`. |
| D03 | DONE | ~1 | `src/components/Layout.tsx` (header/search/category nav, footer, bottom nav mobile), `ProductCard`, `ProductImage` (placeholder tự tạo), `src/pages/Home.tsx`, `Products.tsx` (search/filter/sort), `ProductDetail.tsx`. Screenshot 5 viewport. |
| D04 | DONE | ~1 | `src/pages/Cart.tsx`, `Checkout.tsx`, `Auth.tsx`, `Account.tsx`, `src/features/*Context.tsx`, `server/routes/shop.js` (giá tính ở server). Test: `tests/server/shop.test.js`, E2E T13. |
| D05 | DONE | ~1.5 | Backend `server/cmp/{purposes,subject,mock-adapter,receipt,events}.js`, `server/routes/cmp.js`; frontend `src/cmp/` (adapter interface, mockAdapter, ConsentContext, ConsentBanner, PreferencesDialog), `src/pages/PrivacyCenter.tsx`, `PrivacyPolicy.tsx`. Test: `consent-mock.test.js`, E2E T01/T02/T05/T14. |
| D06 | DONE | ~1 | `server/cmp/decision.js` (timeout 1,5 s, fail closed), `server/simulators/index.js`, `server/routes/demo.js`, `src/pages/DemoConsole.tsx` (mode, status, subject, decision, simulator, fault injection, timeline, reset). Test: T05/T06/T15/T16. |
| D07 | DONE | ~0.5 | `server/cmp/live-adapter.js`, `src/cmp/liveAdapter.ts`, `server/cmp/contracts.js` (inventory), CSP cho `CMP_SDK_URL`. LIVE trả NOT_CONFIGURED/BLOCKED, không fallback. Test: `tests/server/live-mode.test.js` + kiểm tra trình duyệt LIVE. |
| D08 | DONE | ~1.5 | `tests/server/*.test.js` (31 test), `tests/e2e/storefront.spec.ts`, `responsive.spec.ts` (15 test), `playwright.config.ts`, `docs/screenshots/`, `docs/TEST-REPORT.md`, `README.md`. Lệnh: `npm test`, `npm run test:e2e`. Sửa 1 lỗi crash điều hướng (xem TEST-REPORT). |
| D09 | DONE → thay thế bởi D12 | ~1 | `server/simulators/t3.js` (binding UNLINKED/PENDING/VERIFIED/CONFLICT, late binding chỉ đồng bộ state hiện hành), `server/cmp/webhook.js` (fixture HMAC nội bộ, cửa sổ 5 phút, idempotent, state_version), receipt fixtures trong console. Test: `tests/server/t3-webhook-receipt.test.js` (T07–T11, T17). |
| D10 | BLOCKED | 0 | **Blocker:** chưa có contract CMP được phê duyệt (SDK, identity/TBA, consent, decision, receipt/JWKS, webhook, binding). Không tự phát minh endpoint/schema theo AGENTS.md/docs/04. Skeleton sẵn sàng để triển khai khi có contract. |
| D12 | DONE (MOCK) | ~2 | **Yêu cầu mới của người dùng + sơ đồ `CMP.drawio` (18 trang).** T3 tách thành service riêng `t3-service/` (process, cổng 3300, DB `data/t3.db`, secret riêng): nhận Consent Webhook **trực tiếp từ CMP** (HMAC, 5 phút, idempotent, thứ tự version, trạng thái chờ khi chưa có bản ghi), nhận dữ liệu + REF từ Customer Backend, gọi Binding/Decision API, dashboard riêng. Mock CMP: REF theo Subject + T3 (`server/cmp/mock-t3.js`), Binding/Decision API cho T3 (`server/routes/mock-cmp-t3.js`), giao webhook tối thiểu (retry, `WAITING_BINDING`, late binding chỉ giao bản mới nhất). Customer Backend → T3 (`server/integrations/t3-transfer.js`): Decision trước, đối chiếu REF, tối thiểu hóa dữ liệu. Migration `002_t3_integration.sql`. Gỡ T3 mô phỏng chung DB và endpoint webhook phía store. Test: `tests/server/t3-integration.test.js` (14), `tests/e2e/t3-flow.spec.ts` (2). |
| D13 | BLOCKED (phía CMP) | ~1 | **LIVE — chỉ luồng thu thập consent qua CMP Web SDK v1** (mã nhúng người dùng cung cấp). `src/cmp/liveAdapter.ts` chèn `<script src data-api-base data-banner-key>`, dùng API công khai `window.CMP` (ready, getConsentState, on('consent:change'), openPreferences); banner/preferences do SDK vẽ và tự submit. Biến public mới: `CMP_SDK_URL`, `CMP_SDK_API_BASE`, `CMP_BANNER_KEY` (bỏ `CMP_TENANT_ID/APPLICATION_ID/PROPERTY_ID`). CSP: thêm origin SDK vào script-src, origin API vào connect-src. Privacy Center LIVE hiển thị state SDK + nút mở tùy chọn CMP; footer có nút tùy chọn. Decision/receipt/webhook/T3 vẫn NOT_CONFIGURED. Kiểm thử: `npm test` 40/40 PASS; trình duyệt thật (Playwright, `http://localhost:5173`): SDK tải 200, GetConfiguration 200 nhưng **banner không hiện** — `CMP.ready` reject `configuration-shape`. **Blocker:** API CMP trả kiểu ABP `{ result: {...}, success }` trong khi SDK đọc `config.banner` ở cấp ngoài → cần sửa ở CMP (không sửa trong demo). Ghi chú: CMP chỉ cho origin `http://localhost:5173` (`127.0.0.1` bị từ chối 500). |
| D14 | DONE | ~0.1 | Thêm mã mục đích `MKT-PERSONAL` (do CMP thật cấu hình) vào danh sách purpose của T3 CRM (`t3-service/config.js` INTEGRATIONS.crm) để webhook `/webhooks/cmp/crm` chấp nhận event mục đích này. Chưa thêm vào consent MOCK của web store. `npm test` 40/40 PASS. |
| D15 | DONE (chờ event thật để chốt định dạng) | ~0.5 | **T3 nhận Consent Webhook từ CMP thật (LIVE).** `t3-service/live-webhook.js`: xác minh `X-CMP-Signature` (HMAC-SHA256 trên nguyên văn body; thử khóa utf8/base64-decoded, chữ ký hex/base64, tiền tố `sha256=`/`v1=`; ghi biến thể khớp), đọc field theo nhiều tên khả dĩ (chưa có tên field chính thức), chống trùng theo mã giao dịch + mã consent, lọc theo `T3_CMP_APPLICATION_ID`, state luôn GRANTED (CMP không phát webhook khi từ chối). Event không map được vẫn ACK và lưu nguyên văn (`ACK_STORED_UNMAPPED`). Debug `T3_WEBHOOK_DEBUG=1` in header/body ra terminal + dashboard. Env mới: `T3_CRM_CMP_WEBHOOK_SECRET`, `T3_ANALYTICS_CMP_WEBHOOK_SECRET`, `T3_CMP_APPLICATION_ID`, `T3_WEBHOOK_DEBUG`. Test: `tests/server/t3-live-webhook.test.js` (5). `npm test` 45/45 PASS. |
| D16 | DONE | ~0.2 | Đổi mã mục đích sang dạng có dấu `-` cho khớp CMP: `EMAIL-MARKETING`, `SMS-MARKETING` (người dùng đổi toàn project). Sửa lỗi parse: bọc nháy các key object chứa `-` (`src/pages/Checkout.tsx`, `tests/server/consent-mock.test.js`, `tests/server/t3-integration.test.js`). `tsc` OK, `npm test` 45/45, `npm run test:e2e` 17/17 PASS. Dữ liệu cũ trong `data/*.db` còn mã `_` → chạy `npm run db:reset` nếu dùng MOCK. |
| D11 | DONE (MOCK) | ~0.5 | Regression toàn bộ (31 + 15 PASS), chạy thử `npm run dev`/`npm start`, rehearsal kịch bản T01–T18 qua test tự động + console. Rehearsal LIVE chưa thể thực hiện (phụ thuộc D10). |

## Thay đổi so với docs 03/04 (theo yêu cầu mới nhất của người dùng)

- docs/03 liệt kê `POST /api/integrations/cmp/webhook` ở web store; sơ đồ và yêu cầu mới: CMP gửi webhook **trực tiếp cho T3** → endpoint chuyển sang `t3-service` (`/webhooks/cmp/{analytics|crm}`), bảng `webhook_inbox` chuyển sang DB của T3.
- docs/04 không cho triển khai lại Outbox của CMP: mock CMP chỉ có phần giao webhook **tối thiểu** (bảng `mock_deliveries`, retry đơn giản) để T3 nhận được event ở MOCK; có nhãn rõ trong code/console.

## Contract inventory

Chưa có contract CMP thực tế. Nguồn thiết kế hiện có: `CMP.drawio` (18 trang: SYS-01..04, APP-01..03, CFG-01/02/04, REF-00/01/02/05/06/07, DS-01/02) — mô tả **luồng** (REF, Binding API, Decision API, Consent Webhook, ACK/NOT_FOUND, Reference Mode), **chưa có** endpoint, header, schema, thuật toán ký → các mục dưới vẫn MISSING. Bảng này cũng hiển thị trong Demo Console (`server/cmp/contracts.js`).

| ID | Contract | Cần cho (method adapter nội bộ) | Nguồn | Version | Trạng thái xác minh |
|---|---|---|---|---|---|
| SDK | CMP Web SDK (UI banner/preferences) | initialize, openPreferences, readConsent (submit do UI SDK) | `https://localhost:44302/sdk/v1/cmp.js` (đọc source; mã nhúng của người dùng) | v1 / contractVersion 1 | PARTIAL — API `window.CMP` xác định từ source; chưa chạy được do response bị bọc ABP |
| IDENTITY | Identity / Trusted Backend Assertion | resolveSubjectContext (AUTHENTICATED), subject_ref/identity_mode/subject_namespace | — | — | MISSING |
| CONSENT | Consent read/submit API (server-side) | readConsent, submitConsent | — | — | MISSING |
| DECISION | Decision API (ALLOW/DENY) | checkDecision | — | — | MISSING |
| RECEIPT | JWS Receipt + JWKS (alg, iss, aud, claims, kid rotation) | verifyReceipt | — | — | MISSING |
| WEBHOOK | Consent Webhook CMP → T3 (header, canonicalization, HMAC, payload, retry, ACK/NOT_FOUND) | t3-service `/webhooks/cmp/*` | CMP.drawio REF-05/07 (luồng) | — | MISSING (chưa có spec) |
| BINDING | T3 Binding API (REF ↔ External ID) | t3-service: đăng ký/hủy binding | CMP.drawio REF-00/06 (luồng) | — | MISSING (chưa có API spec) |
| T3-DECISION | Decision API cho T3 (theo Subject Reference) | t3-service: kiểm tra trước hành động | CMP.drawio SYS-01, REF-02 (luồng) | — | MISSING (chưa có API spec) |
| REF | Cấp REF theo Subject + T3, trả qua SDK | web/backend: chuyển REF cho T3 | CMP.drawio REF-01/02 (luồng) | — | MISSING (chưa có format/field) |
| DSAR | Yêu cầu quyền chủ thể | P1 — chỉ khi có contract | — | — | MISSING |

Các giá trị đang dùng ở MOCK (issuer `urn:mock-cmp:abc-retail-demo`, audience `abc-retail-store`, ES256, header `X-Mock-CMP-*`, namespace `abc-retail:*`, mã mục đích) là **fixture nội bộ của demo**, không phải contract CMP.

## Cần từ phía CMP để làm D10

OpenAPI/SDK docs có version cho các mục trên, tenant/application/property test, client credentials test, JWKS URL + issuer/audience, đặc tả webhook (header, chuỗi ký, encoding, retry), và quy trình binding T3.
