# 07 — Definition of Done
- npm install và npm run dev chạy được trên Windows; npm run build, npm start và npm test được kiểm tra thực tế.
- Website có đầy đủ P0, responsive theo viewport, đăng ký/login/checkout hoạt động với SQLite.
- MOCK có lifecycle consent, simulator, console, nhãn rõ; LIVE thiếu contract báo NOT_CONFIGURED, không fallback.
- Không secret trong client/git/log; session, role, CSRF, input và fail-closed được kiểm thử.
- README có prerequisites, lệnh chạy, URL, demo credentials (chỉ local), cách mở mobile viewport, cấu hình LIVE, hướng dẫn demo theo T01–T18.
- Có .env.example, lockfile, schema/seed, test report, screenshot desktop/mobile, contract inventory và PROGRESS.md.
- Báo cáo phân biệt hoàn thành MOCK và LIVE; không đánh dấu hoàn thành toàn bộ tích hợp khi còn blocker.
- Không bắt buộc Docker; không sửa CMP source. Không tự commit/push.
