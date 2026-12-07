import crypto from 'node:crypto';

export const newCorrelationId = () => 'corr-' + crypto.randomBytes(6).toString('hex');

/** Ghi event timeline cho console. Không ghi secret hoặc PII thô (chỉ subject đã che). */
export function createEventLog(db, mode) {
  const ins = db.prepare(`INSERT INTO demo_events (mode, type, status, subject_masked, purpose_code, detail, correlation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const list = db.prepare('SELECT * FROM demo_events ORDER BY id DESC LIMIT ?');
  return {
    log({ type, status, subject = null, purpose = null, detail = null, correlationId = null }) {
      ins.run(mode, type, status, subject, purpose, detail == null ? null : typeof detail === 'string' ? detail : JSON.stringify(detail), correlationId);
    },
    recent(limit = 100) {
      return list.all(Math.min(Math.max(Number(limit) || 100, 1), 500)).map((e) => ({
        ...e,
        detail: e.detail && e.detail.startsWith('{') ? safeParse(e.detail) : e.detail,
      }));
    },
  };
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return s; }
}

export function createSettings(db) {
  const get = db.prepare('SELECT value FROM demo_settings WHERE key = ?');
  const set = db.prepare('INSERT INTO demo_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  return {
    get: (k, d = null) => get.get(k)?.value ?? d,
    set: (k, v) => set.run(k, String(v)),
  };
}
