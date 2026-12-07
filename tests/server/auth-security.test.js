// T03 (login/logout/session), T15 (console role), T18 (CSRF, input, session)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, CUSTOMER, ADMIN, SECRETS } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

test('T03: login rotate session, cookie HttpOnly/SameSite=Lax, /me không tin ID từ browser, logout xóa context', async () => {
  const c = await app.client().init();
  const guestCookie = c.cookies.get('abc_sid');
  const r = await c.login(CUSTOMER);
  assert.equal(r.status, 200);
  assert.equal(r.data.user.email, CUSTOMER);
  assert.notEqual(c.cookies.get('abc_sid'), guestCookie, 'session phải được rotate khi login');
  const setCookie = r.headers.getSetCookie().join(';');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);

  // Gửi userId/role giả trong body/query không có tác dụng
  const me = await c.get('/api/auth/me?userId=4&role=admin');
  assert.equal(me.data.user.role, 'customer');

  // Cookie session cũ (guest) không còn hợp lệ
  const old = app.client();
  old.cookies.set('abc_sid', guestCookie);
  const oldMe = await old.get('/api/auth/me');
  assert.equal(oldMe.data.user, null);

  const loggedCookie = c.cookies.get('abc_sid');
  const lo = await c.post('/api/auth/logout');
  assert.equal(lo.status, 200);
  const reuse = app.client();
  reuse.cookies.set('abc_sid', loggedCookie);
  assert.equal((await reuse.get('/api/auth/me')).data.user, null, 'session đã logout không dùng lại được');
  assert.equal((await reuse.get('/api/orders')).status, 401);
});

test('T03: sai mật khẩu → 401 thông điệp chung; quá 5 lần → 429', async () => {
  const c = await app.client().init();
  const r = await c.post('/api/auth/login', { email: 'cuong.le@example.test', password: 'wrong-pass1' });
  assert.equal(r.status, 401);
  assert.equal(r.data.message, 'Email hoặc mật khẩu không đúng.');
  for (let i = 0; i < 4; i++) await c.post('/api/auth/login', { email: 'cuong.le@example.test', password: 'wrong-pass1' });
  const blocked = await c.post('/api/auth/login', { email: 'cuong.le@example.test', password: 'Demo@12345' });
  assert.equal(blocked.status, 429);
  app.ctx.limiter.reset();
});

test('T18: CSRF — thiếu/sai token hoặc Origin lạ bị chặn 403', async () => {
  const c = await app.client().init();
  const noTok = await c.post('/api/auth/login', { email: CUSTOMER, password: 'Demo@12345' }, { csrf: false });
  assert.equal(noTok.status, 403);
  assert.equal(noTok.data.error, 'CSRF_INVALID');
  const bad = await c.post('/api/auth/login', { email: CUSTOMER, password: 'Demo@12345' }, { headers: { 'x-csrf-token': 'forged' } });
  assert.equal(bad.status, 403);
  const evil = await c.post('/api/auth/login', { email: CUSTOMER, password: 'Demo@12345' }, { headers: { origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.data.error, 'CSRF_ORIGIN_MISMATCH');
  // Không có session → không có token
  const fresh = app.client();
  assert.equal((await fresh.post('/api/mock-cmp/consents', { choices: { ANALYTICS: true } })).status, 403);
});

test('T18: validate input đăng ký; role không nhận từ client; email trùng 409', async () => {
  const c = await app.client().init();
  const bad = await c.post('/api/auth/register', { name: 'A', email: 'not-an-email', phone: '123', password: 'short' });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.data.fields).sort(), ['email', 'name', 'password', 'phone']);
  const ok = await c.post('/api/auth/register', { name: 'Khách Mới', email: 'new.user@example.test', phone: '0912345678', password: 'abc12345', role: 'admin' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.user.role, 'customer');
  const c2 = await app.client().init();
  const dup = await c2.post('/api/auth/register', { name: 'Khách Mới', email: 'NEW.USER@example.test', phone: '0912345678', password: 'abc12345' });
  assert.equal(dup.status, 409);
});

test('T18: JSON lỗi → 400, payload lớn → 413', async () => {
  const c = await app.client().init();
  const r = await c.req('POST', '/api/auth/login', '{bad json');
  assert.equal(r.status, 400);
  const big = await c.post('/api/auth/login', { email: 'x'.repeat(60000) });
  assert.equal(big.status, 413);
});

test('T15: console API — guest 401, customer 403, admin 200', async () => {
  const guest = await app.client().init();
  assert.equal((await guest.get('/api/demo/status')).status, 401);
  const cust = app.client();
  await cust.login(CUSTOMER);
  assert.equal((await cust.get('/api/demo/status')).status, 403);
  assert.equal((await cust.post('/api/demo/actions', { action: 'reset' })).status, 403);
  const adm = app.client();
  await adm.login(ADMIN);
  const s = await adm.get('/api/demo/status');
  assert.equal(s.status, 200);
  assert.equal(s.data.mode, 'MOCK');
  // Không lộ giá trị secret, chỉ boolean
  assert.ok(Object.values(s.data.config_present).every((v) => typeof v === 'boolean'));
  for (const v of Object.values(SECRETS)) assert.ok(!JSON.stringify(s.data).includes(v), 'không lộ secret');
});

test('Security headers có mặt', async () => {
  const r = await fetch(app.base + '/api/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-powered-by'), null);
});
