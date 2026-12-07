import { hashPassword } from '../auth/password.js';
import { newSubjectRef } from '../cmp/subject.js';
import { tx } from './index.js';

export const DEMO_PASSWORD = 'Demo@12345';

export const DEMO_USERS = [
  { name: 'Nguyễn Văn An', email: 'an.nguyen@example.test', phone: '0901000001', role: 'customer' },
  { name: 'Trần Thị Bình', email: 'binh.tran@example.test', phone: '0901000002', role: 'customer' },
  { name: 'Lê Hoàng Cường', email: 'cuong.le@example.test', phone: '0901000003', role: 'customer' },
  { name: 'Quản trị Demo', email: 'admin@example.test', phone: '0901000099', role: 'admin' },
];

const CATEGORIES = [
  ['phone', 'Điện thoại', 'smartphone', 1],
  ['laptop', 'Laptop', 'laptop', 2],
  ['tablet', 'Máy tính bảng', 'tablet', 3],
  ['audio', 'Âm thanh', 'headphones', 4],
  ['watch', 'Đồng hồ thông minh', 'watch', 5],
  ['accessory', 'Phụ kiện', 'cable', 6],
];

// [sku, name, category, brand, price, original, rating, featured, color, description, specs]
const PRODUCTS = [
  ['PH-001', 'Aurora X15 Pro 256GB', 'phone', 'Aurora', 24990000, 27990000, 4.8, 1, '#2563eb', 'Màn hình OLED 6,7 inch 120Hz, camera 50MP chống rung quang học, pin 5000mAh sạc nhanh 65W.', ['OLED 6,7 inch 120Hz', 'Chip Octa-core 4nm', 'RAM 12GB', 'Pin 5000mAh']],
  ['PH-002', 'Aurora X15 128GB', 'phone', 'Aurora', 18490000, 19990000, 4.6, 0, '#0ea5e9', 'Phiên bản tiêu chuẩn với thiết kế mỏng nhẹ, camera kép 50MP và màn hình 6,4 inch sắc nét.', ['OLED 6,4 inch 90Hz', 'RAM 8GB', 'Pin 4500mAh']],
  ['PH-003', 'Nimbus A54 5G', 'phone', 'Nimbus', 8990000, 9990000, 4.5, 1, '#14b8a6', 'Điện thoại 5G tầm trung, pin hai ngày, kháng nước IP67.', ['AMOLED 6,5 inch', '5G', 'IP67', 'Pin 5000mAh']],
  ['PH-004', 'Nimbus Lite 4', 'phone', 'Nimbus', 4290000, null, 4.3, 0, '#22c55e', 'Lựa chọn giá tốt cho học sinh, sinh viên với màn hình lớn và loa kép.', ['LCD 6,6 inch', 'RAM 6GB', 'Pin 5000mAh']],
  ['PH-005', 'Vega Fold Z', 'phone', 'Vega', 39990000, 42990000, 4.7, 0, '#6366f1', 'Điện thoại gập màn hình 7,6 inch, đa nhiệm như máy tính bảng.', ['Màn hình gập 7,6 inch', 'RAM 12GB', 'Bản lề không khe hở']],
  ['LT-001', 'Stratos Book 14 Air', 'laptop', 'Stratos', 21990000, 23990000, 4.7, 1, '#3b82f6', 'Laptop mỏng nhẹ 1,2kg, pin 15 giờ, phù hợp làm việc văn phòng và học tập.', ['14 inch 2.2K', 'RAM 16GB', 'SSD 512GB', '1,2kg']],
  ['LT-002', 'Stratos Book 16 Pro', 'laptop', 'Stratos', 38990000, null, 4.8, 0, '#1e40af', 'Hiệu năng cao cho sáng tạo nội dung với màn hình 16 inch 120Hz chuẩn màu.', ['16 inch 3K 120Hz', 'RAM 32GB', 'SSD 1TB']],
  ['LT-003', 'Titan G15 Gaming', 'laptop', 'Titan', 29490000, 32990000, 4.6, 1, '#dc2626', 'Laptop gaming card đồ họa rời, tản nhiệt buồng hơi, bàn phím RGB.', ['15,6 inch 165Hz', 'GPU rời 8GB', 'RAM 16GB']],
  ['LT-004', 'Orbit Chromebook 11', 'laptop', 'Orbit', 6490000, null, 4.2, 0, '#64748b', 'Laptop nhỏ gọn cho học trực tuyến, khởi động nhanh, pin bền.', ['11,6 inch HD', 'RAM 4GB', 'eMMC 64GB']],
  ['TB-001', 'Aurora Tab S9', 'tablet', 'Aurora', 15990000, 17490000, 4.7, 1, '#7c3aed', 'Máy tính bảng 11 inch kèm bút cảm ứng, phù hợp ghi chú và giải trí.', ['11 inch 120Hz', 'Bút cảm ứng', 'RAM 8GB']],
  ['TB-002', 'Nimbus Pad 10', 'tablet', 'Nimbus', 5990000, null, 4.4, 0, '#a855f7', 'Máy tính bảng gia đình, loa bốn kênh, chế độ trẻ em.', ['10,4 inch 2K', 'Loa 4 kênh', 'Pin 7000mAh']],
  ['TB-003', 'Vega Pad Mini', 'tablet', 'Vega', 8490000, 8990000, 4.5, 0, '#8b5cf6', 'Kích thước 8,3 inch nhỏ gọn, cầm một tay, đọc sách thoải mái.', ['8,3 inch', 'RAM 6GB', '5G tùy chọn']],
  ['AU-001', 'Sonic Buds Pro 2', 'audio', 'Sonic', 3490000, 3990000, 4.6, 1, '#f59e0b', 'Tai nghe true wireless chống ồn chủ động, pin tổng 30 giờ.', ['ANC', 'Bluetooth 5.3', 'Pin 30 giờ']],
  ['AU-002', 'Sonic Studio Max', 'audio', 'Sonic', 7990000, null, 4.8, 0, '#ea580c', 'Tai nghe chụp tai cao cấp, âm thanh không gian, đệm tai memory foam.', ['Chụp tai', 'ANC', 'Pin 40 giờ']],
  ['AU-003', 'Echo Mini Speaker', 'audio', 'Echo', 1290000, 1490000, 4.4, 0, '#f97316', 'Loa bluetooth chống nước IP67, nhỏ gọn mang đi dã ngoại.', ['IP67', 'Pin 12 giờ', '10W']],
  ['AU-004', 'Echo Soundbar 300', 'audio', 'Echo', 5490000, 6290000, 4.5, 0, '#b45309', 'Loa thanh 3.1 kênh cho TV, kết nối HDMI eARC.', ['3.1 kênh', 'HDMI eARC', '300W']],
  ['WT-001', 'Pulse Watch 6', 'watch', 'Pulse', 6990000, 7490000, 4.6, 1, '#e11d48', 'Đồng hồ thông minh đo nhịp tim, SpO2, GPS tích hợp, màn hình AMOLED.', ['AMOLED 1,4 inch', 'GPS', 'Chống nước 5ATM']],
  ['WT-002', 'Pulse Band 3', 'watch', 'Pulse', 990000, null, 4.3, 0, '#f43f5e', 'Vòng đeo sức khỏe pin 14 ngày, theo dõi giấc ngủ.', ['Pin 14 ngày', 'Theo dõi giấc ngủ']],
  ['WT-003', 'Nimbus Watch GT', 'watch', 'Nimbus', 4490000, 4990000, 4.5, 0, '#be123c', 'Thiết kế cổ điển, pin 2 tuần, hơn 100 chế độ thể thao.', ['Pin 14 ngày', '100+ chế độ', 'Mặt kính sapphire']],
  ['AC-001', 'Sạc nhanh GaN 65W', 'accessory', 'Volt', 690000, 890000, 4.7, 0, '#0891b2', 'Củ sạc GaN 3 cổng nhỏ gọn, sạc laptop và điện thoại cùng lúc.', ['65W', '2 USB-C + 1 USB-A']],
  ['AC-002', 'Pin dự phòng 20000mAh', 'accessory', 'Volt', 790000, null, 4.5, 1, '#0284c7', 'Pin dự phòng sạc nhanh 22,5W, màn hình hiển thị phần trăm pin.', ['20000mAh', '22,5W', 'Màn hình LED']],
  ['AC-003', 'Ốp lưng Aurora X15 Pro', 'accessory', 'Aurora', 390000, null, 4.2, 0, '#475569', 'Ốp lưng silicon mềm, chống sốc 4 góc.', ['Silicon', 'Chống sốc']],
  ['AC-004', 'Chuột không dây Stratos M2', 'accessory', 'Stratos', 590000, 690000, 4.4, 0, '#334155', 'Chuột im lặng, kết nối Bluetooth và USB receiver.', ['Bluetooth + 2.4GHz', 'Pin AA 12 tháng']],
  ['AC-005', 'Bàn phím cơ K68', 'accessory', 'Titan', 1490000, 1790000, 4.6, 0, '#111827', 'Bàn phím cơ 68 phím, hot-swap, đèn nền trắng.', ['68 phím', 'Hot-swap', 'USB-C']],
];

/** Seed idempotent: chỉ chèn khi chưa có. */
export function seed(db) {
  tx(db, () => {
    const insCat = db.prepare('INSERT OR IGNORE INTO categories (id, name, icon, sort_order) VALUES (?, ?, ?, ?)');
    for (const c of CATEGORIES) insCat.run(...c);

    const insProd = db.prepare(`INSERT OR IGNORE INTO products
      (sku, name, category_id, brand, price, original_price, rating, featured, color, description, specs)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of PRODUCTS) insProd.run(...p.slice(0, 10), JSON.stringify(p[10]));

    const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');
    const insUser = db.prepare('INSERT INTO users (name, email, phone, password_hash, role, subject_ref) VALUES (?, ?, ?, ?, ?, ?)');
    for (const u of DEMO_USERS) {
      if (!exists.get(u.email)) insUser.run(u.name, u.email, u.phone, hashPassword(DEMO_PASSWORD), u.role, newSubjectRef());
    }
  });
}
