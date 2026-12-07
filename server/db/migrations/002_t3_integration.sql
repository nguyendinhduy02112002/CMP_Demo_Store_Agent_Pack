-- 002: Theo sơ đồ CMP (SYS-01/04, REF-00..07): T3 là hệ thống RIÊNG, nhận webhook trực tiếp từ CMP.
-- Bỏ các bảng T3 mô phỏng chung DB với web store.
DROP TABLE IF EXISTS t3_consent_cache;
DROP TABLE IF EXISTS t3_bindings;
DROP TABLE IF EXISTS webhook_inbox;

-- ===== MOCK CMP (giả lập phía CMP SaaS, KHÔNG phải dữ liệu của web store) =====
-- Cấu hình tích hợp T3 (giả lập CMP Admin Portal: APP-03).
CREATE TABLE IF NOT EXISTS mock_t3_integrations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  reference_mode TEXT NOT NULL CHECK (reference_mode IN ('CMP_REF','EXTERNAL_REF')),
  purposes TEXT NOT NULL,
  webhook_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
);

-- REF ngẫu nhiên (CSPRNG) theo CMP Subject + T3 (REF-01).
CREATE TABLE IF NOT EXISTS mock_subject_refs (
  ref TEXT PRIMARY KEY,
  t3_id TEXT NOT NULL REFERENCES mock_t3_integrations(id),
  subject_namespace TEXT NOT NULL,
  subject_ref TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (t3_id, subject_namespace, subject_ref)
);

-- Binding REF ↔ External ID do T3 đăng ký qua Binding API (EXTERNAL_REF mode).
CREATE TABLE IF NOT EXISTS mock_bindings (
  t3_id TEXT NOT NULL,
  ref TEXT NOT NULL REFERENCES mock_subject_refs(ref),
  external_id TEXT NOT NULL,
  binding_version INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (t3_id, ref),
  UNIQUE (t3_id, external_id)
);
CREATE TABLE IF NOT EXISTS mock_binding_versions (
  t3_id TEXT NOT NULL,
  ref TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (t3_id, ref)
);

-- Trạng thái giao webhook (mô phỏng tối thiểu Delivery Worker; không phải Outbox của CMP).
CREATE TABLE IF NOT EXISTS mock_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  t3_id TEXT NOT NULL,
  ref TEXT NOT NULL,
  purpose_code TEXT NOT NULL,
  state TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  transaction_id TEXT,
  receipt TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','RETRYING','WAITING_BINDING','DELIVERED','FAILED','SUPERSEDED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  subject_reference TEXT,
  last_http_status INTEGER,
  last_result TEXT,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mock_deliveries_status ON mock_deliveries(status, next_attempt_at);
