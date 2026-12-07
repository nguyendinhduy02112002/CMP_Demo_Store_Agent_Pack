import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** T3 Database — tách biệt hoàn toàn với DB của web store và mock CMP. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  integration TEXT NOT NULL,
  ref TEXT NOT NULL,
  external_id TEXT,
  name TEXT,
  email TEXT,
  phone TEXT,
  binding_status TEXT NOT NULL,
  binding_version INTEGER,
  binding_detail TEXT,
  last_order TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (integration, ref),
  UNIQUE (integration, external_id)
);
-- Trạng thái consent T3 biết được qua webhook, theo Subject Reference (REF hoặc External ID).
-- Có thể tồn tại TRƯỚC khi có bản ghi dữ liệu (pending, REF-06).
CREATE TABLE IF NOT EXISTS consent_states (
  integration TEXT NOT NULL,
  subject_reference TEXT NOT NULL,
  purpose TEXT NOT NULL,
  state TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (integration, subject_reference, purpose)
);
-- event_id đã xử lý (idempotent).
CREATE TABLE IF NOT EXISTS inbox (
  event_id TEXT PRIMARY KEY,
  integration TEXT NOT NULL,
  subject_reference TEXT,
  purpose TEXT,
  state TEXT,
  state_version INTEGER,
  result TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL,
  event TEXT NOT NULL,
  path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  integration TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export function openT3Db(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
