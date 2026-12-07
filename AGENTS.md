# Quy tắc chung cho AI Agent
- Đọc CLAUDE.md và docs theo thứ tự. Khi có mâu thuẫn, dừng phần bị ảnh hưởng và ghi blocker; yêu cầu mới nhất của người dùng được ưu tiên.
- Kiểm tra workspace và git status; bảo toàn thay đổi hiện có. Tạo project cmp-demo-store độc lập nếu workspace chưa có project.
- Không over-engineering: không microservice, Redis, message broker, ORM nặng, Docker bắt buộc hoặc monorepo framework.
- Không đưa secret vào client, log, git. Chỉ dùng dữ liệu tổng hợp. Không gửi email/SMS hoặc thanh toán thật.
- MOCK và LIVE tách biệt; không fallback ngầm. Không đánh dấu test PASS nếu chưa chạy.
- Mỗi task có code, kiểm thử, kết quả và cập nhật PROGRESS.md. Không tự commit/push.
