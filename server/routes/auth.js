import { Router } from 'express';
import { hashPassword, verifyPassword, DUMMY_HASH } from '../auth/password.js';
import { newSubjectRef, maskRef } from '../cmp/subject.js';
import { str, normPhone, validateContact, badRequest } from './validate.js';

export function authRoutes({ db, sessions, limiter, events }) {
  const r = Router();
  const q = {
    byEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insert: db.prepare('INSERT INTO users (name, email, phone, password_hash, role, subject_ref) VALUES (?, ?, ?, ?, ?, ?)'),
  };
  const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, created_at: u.created_at };

  // Trả về user hiện tại + CSRF token (tạo session khách nếu chưa có).
  r.get('/me', (req, res) => {
    const s = req.ensureSession();
    res.json({ user: publicUser(req.user), csrfToken: s.csrf_token });
  });

  r.post('/register', (req, res) => {
    const name = str(req.body?.name, 100);
    const email = str(req.body?.email, 254).toLowerCase();
    const phone = normPhone(req.body?.phone);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const errors = validateContact({ name, email, phone });
    if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      errors.password = 'Mật khẩu cần 8–128 ký tự, gồm cả chữ và số.';
    }
    if (Object.keys(errors).length) return badRequest(res, errors);
    if (q.byEmail.get(email)) return res.status(409).json({ error: 'EMAIL_EXISTS', message: 'Email đã được đăng ký.', fields: { email: 'Email đã được đăng ký.' } });
    // role luôn là customer — không nhận role từ client.
    const info = q.insert.run(name, email, phone, hashPassword(password), 'customer', newSubjectRef());
    sessions.rotateForUser(req, res, Number(info.lastInsertRowid));
    events.log({ type: 'AUTH', status: 'REGISTERED', subject: maskRef(req.user.subject_ref) });
    res.status(201).json({ user: publicUser(req.user), csrfToken: req.session.csrf_token });
  });

  r.post('/login', (req, res) => {
    const email = str(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    const ip = req.ip || 'unknown';
    if (limiter.isBlocked(ip, email)) {
      return res.status(429).json({ error: 'TOO_MANY_ATTEMPTS', message: 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' });
    }
    const user = email ? q.byEmail.get(email) : null;
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH) && !!user;
    if (!ok) {
      limiter.fail(ip, email);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng.' });
    }
    limiter.success(ip, email);
    const hadAnon = !!req.session?.anon_ref;
    // Rotate session; không merge subject ẩn danh vào tài khoản.
    sessions.rotateForUser(req, res, user.id);
    events.log({ type: 'AUTH', status: 'LOGIN', subject: maskRef(user.subject_ref), detail: { anonymous_subject_merged: false, previous_anonymous_subject: hadAnon } });
    res.json({ user: publicUser(req.user), csrfToken: req.session.csrf_token });
  });

  r.post('/logout', (req, res) => {
    if (req.user) events.log({ type: 'AUTH', status: 'LOGOUT', subject: maskRef(req.user.subject_ref) });
    sessions.destroy(req, res);
    res.json({ ok: true });
  });

  return r;
}
