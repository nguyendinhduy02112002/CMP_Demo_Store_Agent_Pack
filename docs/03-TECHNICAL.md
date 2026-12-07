# 03 — Kiến trúc đơn giản
Node.js LTS tương thích dependency, npm, React + Vite + TypeScript, Tailwind, Lucide, Express, SQLite (ưu tiên node:sqlite nếu Node hỗ trợ ổn định; nếu không chọn driver tương thích và ghi lý do). Không cần ORM. Backend JS hoặc TS; ưu tiên JS ESM để giảm cấu hình. React Router, Fetch API. Một package.json ở root, lockfile, script dev chạy Vite và Express đồng thời, Vite proxy /api; production Express phục vụ dist và SPA fallback. Không bắt buộc Docker. Chạy local trên Windows PowerShell.
## Cấu trúc đề xuất
```
src/ (pages, components, features, cmp)
server/ (routes, db, auth, cmp, simulators)
public/
tests/
docs/
.env.example
package.json
```
## Dữ liệu
users, products, orders, order_items, sessions, mock_consents, demo_events, webhook_inbox. Tách mock consent khỏi dữ liệu LIVE. Dùng migration SQL nhỏ, seed idempotent, prepared statements, foreign keys. Mật khẩu hash bằng scrypt với salt ngẫu nhiên. Session cookie HttpOnly, SameSite=Lax, Secure khi HTTPS, rotate khi login, destroy khi logout, session store SQLite; CSRF protection cho thao tác thay đổi trạng thái. Giới hạn login, validate input, không tin giá/ID chủ thể từ browser. Checkout tính giá server-side. Admin console kiểm tra role server-side. Không dùng MemoryStore ngoài thử nghiệm tạm thời.
## API nội bộ demo (không phải CMP API)
GET /api/products, GET /api/products/:id; POST /api/auth/register, /login, /logout (cùng prefix /api/auth); GET /api/auth/me; POST /api/orders; GET /api/orders; GET /api/demo/status, /events; POST /api/demo/actions; POST /api/integrations/cmp/webhook. Thiết kế API mock consent nội bộ riêng, chỉ bật MOCK. Các route demo admin yêu cầu role. Webhook xác thực chữ ký thay vì session; giữ raw body. Không tự phát minh schema LIVE.
## Cấu hình
APP_MODE=MOCK mặc định; PORT, SESSION_SECRET, DB_PATH; CMP_API_BASE_URL, CMP_SDK_URL, CMP_TENANT_ID, CMP_APPLICATION_ID, CMP_PROPERTY_ID, CMP_CLIENT_ID, CMP_CLIENT_SECRET, CMP_WEBHOOK_SECRET, CMP_JWKS_URL. Tên biến là đề xuất nội bộ. Chỉ public config cần thiết tới browser; secret server-only. .gitignore DB, .env, logs. Bind localhost mặc định; hướng dẫn LAN demo có cảnh báo và không dùng dữ liệu thật.
