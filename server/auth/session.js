import crypto from 'node:crypto';

export const SESSION_COOKIE = 'abc_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Session store SQLite. Cookie chứa token ngẫu nhiên; DB chỉ lưu HMAC(token) để token bị lộ từ DB không dùng được.
 */
export function createSessionManager(db, config) {
  const hashToken = (token) => crypto.createHmac('sha256', config.sessionSecret).update(token).digest('hex');
  const q = {
    get: db.prepare('SELECT * FROM sessions WHERE id = ?'),
    insert: db.prepare('INSERT INTO sessions (id, user_id, csrf_token, anon_ref, expires_at) VALUES (?, ?, ?, ?, ?)'),
    del: db.prepare('DELETE FROM sessions WHERE id = ?'),
    setAnon: db.prepare('UPDATE sessions SET anon_ref = ? WHERE id = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    user: db.prepare('SELECT id, name, email, phone, role, subject_ref, created_at FROM users WHERE id = ?'),
  };

  function setCookie(req, res, token, maxAgeMs) {
    const parts = [`${SESSION_COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
    if (req.secure) parts.push('Secure');
    res.append('Set-Cookie', parts.join('; '));
  }

  function create(req, res, userId = null) {
    const token = crypto.randomBytes(32).toString('base64url');
    const id = hashToken(token);
    const csrf = crypto.randomBytes(24).toString('base64url');
    q.insert.run(id, userId, csrf, null, Date.now() + SESSION_TTL_MS);
    setCookie(req, res, token, SESSION_TTL_MS);
    const s = q.get.get(id);
    attach(req, s);
    return s;
  }

  function attach(req, s) {
    req.session = s || null;
    req.user = s && s.user_id ? q.user.get(s.user_id) || null : null;
  }

  function destroy(req, res) {
    if (req.session) q.del.run(req.session.id);
    res.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    attach(req, null);
  }

  const middleware = (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    let s = null;
    if (token && /^[A-Za-z0-9_-]{20,100}$/.test(token)) {
      s = q.get.get(hashToken(token)) || null;
      if (s && s.expires_at < Date.now()) {
        q.del.run(s.id);
        s = null;
      }
    }
    attach(req, s);
    req.ensureSession = () => req.session || create(req, res, null);
    next();
  };

  return {
    middleware,
    /** Rotate session khi login: hủy session cũ (kể cả anon_ref) và tạo session mới gắn user. */
    rotateForUser(req, res, userId) {
      if (req.session) q.del.run(req.session.id);
      return create(req, res, userId);
    },
    destroy,
    /** Định danh giả danh cho khách vãng lai, phạm vi = phiên trình duyệt hiện tại. */
    ensureAnonRef(req) {
      const s = req.ensureSession();
      if (s.anon_ref) return s.anon_ref;
      const ref = 'anon-' + crypto.randomBytes(12).toString('hex');
      q.setAnon.run(ref, s.id);
      s.anon_ref = ref;
      return ref;
    },
    purgeExpired() { q.purge.run(Date.now()); },
  };
}

/** CSRF (synchronizer token) + kiểm tra Origin cho request thay đổi trạng thái. */
export function csrfProtection(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { /* invalid */ }
    if (host !== req.headers.host) return res.status(403).json({ error: 'CSRF_ORIGIN_MISMATCH', message: 'Nguồn yêu cầu không hợp lệ.' });
  }
  if (!req.session || !safeEqual(req.get('x-csrf-token'), req.session.csrf_token)) {
    return res.status(403).json({ error: 'CSRF_INVALID', message: 'Phiên đã hết hạn hoặc token bảo mật không hợp lệ. Vui lòng tải lại trang.' });
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập.' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ tài khoản admin demo được truy cập.' });
  next();
}

/** Giới hạn đăng nhập sai (in-memory, đủ cho demo local một tiến trình). */
export function createLoginLimiter({ maxPerKey = 5, maxPerIp = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();
  const bump = (k) => {
    const now = Date.now();
    const e = hits.get(k);
    if (!e || e.reset < now) hits.set(k, { n: 1, reset: now + windowMs });
    else e.n++;
  };
  const count = (k) => {
    const e = hits.get(k);
    return e && e.reset >= Date.now() ? e.n : 0;
  };
  return {
    isBlocked(ip, email) { return count(`k:${ip}|${email}`) >= maxPerKey || count(`ip:${ip}`) >= maxPerIp; },
    fail(ip, email) { bump(`k:${ip}|${email}`); bump(`ip:${ip}`); },
    success(ip, email) { hits.delete(`k:${ip}|${email}`); },
    reset() { hits.clear(); },
  };
}
