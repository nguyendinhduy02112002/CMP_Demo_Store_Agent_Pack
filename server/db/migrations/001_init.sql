-- 001: schema khởi tạo cho CMP Demo Store (dữ liệu tổng hợp, chỉ dùng cho demo)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
  -- subject_ref giả danh dùng làm định danh chủ thể với CMP (không dùng id/email).
  subject_ref TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  brand TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  original_price INTEGER,
  description TEXT NOT NULL,
  specs TEXT NOT NULL DEFAULT '[]',
  rating REAL NOT NULL DEFAULT 4.5,
  stock INTEGER NOT NULL DEFAULT 50,
  featured INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#2563eb'
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  note TEXT,
  subtotal INTEGER NOT NULL,
  shipping_fee INTEGER NOT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total INTEGER NOT NULL
);

-- Session store SQLite. id lưu dạng SHA-256 của token cookie (không lưu token thô).
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  anon_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- MOCK consent: lịch sử version theo subject + purpose. KHÔNG phải evidence CMP thật.
CREATE TABLE IF NOT EXISTS mock_consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_ref TEXT NOT NULL,
  identity_mode TEXT NOT NULL,
  subject_namespace TEXT NOT NULL,
  purpose_code TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('GRANTED','REJECTED','WITHDRAWN')),
  version INTEGER NOT NULL,
  transaction_id TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (subject_namespace, subject_ref, purpose_code, version)
);
CREATE INDEX IF NOT EXISTS idx_mock_consents_subject ON mock_consents(subject_namespace, subject_ref, purpose_code);

CREATE TABLE IF NOT EXISTS demo_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  subject_masked TEXT,
  purpose_code TEXT,
  detail TEXT,
  correlation_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Inbox webhook: lưu event_id bền vững để xử lý idempotent.
CREATE TABLE IF NOT EXISTS webhook_inbox (
  event_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  result TEXT NOT NULL,
  detail TEXT
);

-- Chống replay receipt (jti đã dùng).
CREATE TABLE IF NOT EXISTS receipt_jti (
  jti TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  subject_ref TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  verified_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- T3 (hệ thống bên thứ ba, ví dụ CRM đối tác) — MOCK.
CREATE TABLE IF NOT EXISTS t3_bindings (
  t3_ref TEXT PRIMARY KEY,
  t3_namespace TEXT NOT NULL,
  display_name TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('UNLINKED','PENDING','VERIFIED','CONFLICT')),
  binding_version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Bản sao trạng thái consent hiện hành phía T3 (được đồng bộ qua webhook / late binding).
CREATE TABLE IF NOT EXISTS t3_consent_cache (
  t3_ref TEXT NOT NULL,
  purpose_code TEXT NOT NULL,
  state TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  binding_version INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (t3_ref, purpose_code)
);

CREATE TABLE IF NOT EXISTS demo_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
