// MOCK: T01, T02, T04, T05, T06, T16
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, CUSTOMER, CUSTOMER2, ADMIN } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

const CONSENT_CODES = ['ANALYTICS', 'PERSONALIZATION', 'EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING'];

test('T01: khách lần đầu — mode MOCK, không có consent mặc định, analytics/cá nhân hóa bị chặn', async () => {
  const c = await app.client().init();
  assert.deepEqual((await c.get('/api/cmp/config')).data, { mode: 'MOCK' });
  const r = await c.get('/api/mock-cmp/consents');
  assert.equal(r.data.has_decision, false);
  assert.equal(r.data.subject.identity_mode, 'ANONYMOUS');
  for (const p of r.data.purposes.filter((x) => x.basis === 'CONSENT')) assert.equal(p.state, null, `${p.code} không được mặc định`);
  // Mục đích thiết yếu tách biệt khỏi consent
  assert.deepEqual(r.data.purposes.filter((x) => x.basis === 'ESSENTIAL').map((x) => x.code), ['ACCOUNT_MANAGEMENT', 'ORDER_PROCESSING', 'CUSTOMER_SUPPORT']);
  const track = await c.post('/api/cmp/track', { event: 'page_view' });
  assert.equal(track.data.status, 'BLOCKED');
  const rec = await c.get('/api/cmp/recommendations');
  assert.equal(rec.data.status, 'DENY');
  assert.deepEqual(rec.data.items, []);
  // Thiết yếu vẫn ALLOW
  assert.equal((await c.post('/api/cmp/decision', { purpose: 'ORDER_PROCESSING' })).data.decision, 'ALLOW');
});

test('T02: guest grant/reject → reload (cùng session) giữ trạng thái; session khác độc lập', async () => {
  const c = await app.client().init();
  const r = await c.consent({ ANALYTICS: true, 'EMAIL-MARKETING': false, 'SMS-MARKETING': false, PERSONALIZATION: true, THIRD_PARTY_ADVERTISING: false });
  assert.equal(r.status, 200);
  assert.equal(r.data.changes.length, 5);
  assert.ok(r.data.receipt, 'có receipt');
  // "reload"
  const again = await c.get('/api/mock-cmp/consents');
  assert.equal(again.data.has_decision, true);
  assert.equal(again.data.purposes.find((p) => p.code === 'ANALYTICS').state, 'GRANTED');
  assert.equal(again.data.purposes.find((p) => p.code === 'EMAIL-MARKETING').state, 'REJECTED');
  assert.equal((await c.post('/api/cmp/track', { path: '/', ref: r.data.refs.analytics })).data.status, 'SENT', 'analytics → T3 sau khi có consent');
  // Session khác
  const other = await app.client().init();
  assert.equal((await other.get('/api/mock-cmp/consents')).data.has_decision, false);
  // Không ghi trùng khi không đổi
  const same = await c.consent({ ANALYTICS: true });
  assert.equal(same.data.changes.length, 0);
  assert.equal(same.data.receipt, null);
  // Mục đích thiết yếu/không hợp lệ bị bỏ qua
  const ess = await c.consent({ ORDER_PROCESSING: false, FOO: true, ANALYTICS: 'yes' });
  assert.equal(ess.data.changes.length, 0);
});

test('T04: guest consent rồi login → không tự merge subject; logout → context mới', async () => {
  const c = await app.client().init();
  await c.consent({ 'EMAIL-MARKETING': true });
  const guestSubject = (await c.get('/api/cmp/subject')).data.subject;
  assert.equal(guestSubject.identity_mode, 'ANONYMOUS');
  await c.login(CUSTOMER2);
  const s = await c.get('/api/mock-cmp/consents');
  assert.equal(s.data.subject.identity_mode, 'AUTHENTICATED');
  assert.notEqual(s.data.subject.subject_ref_masked, guestSubject.subject_ref_masked);
  assert.equal(s.data.purposes.find((p) => p.code === 'EMAIL-MARKETING').state, null, 'consent ẩn danh không được gộp vào tài khoản');
  await c.post('/api/auth/logout');
  await c.init();
  const after = await c.get('/api/mock-cmp/consents');
  assert.equal(after.data.subject.identity_mode, 'ANONYMOUS');
  assert.notEqual(after.data.subject.subject_ref_masked, guestSubject.subject_ref_masked);
  assert.equal(after.data.has_decision, false);
});

test('T05: grant marketing → withdraw → simulator email bị chặn; version tăng dần, lịch sử đầy đủ', async () => {
  const cust = app.client();
  await cust.login(CUSTOMER);
  await cust.consent({ 'EMAIL-MARKETING': true });
  const adm = app.client();
  await adm.login(ADMIN);
  const userId = app.ctx.db.prepare('SELECT id FROM users WHERE email = ?').get(CUSTOMER).id;
  const target = { kind: 'user', userId };
  const ok = await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'email', target });
  assert.equal(ok.data.status, 'ALLOWED');

  const w = await cust.consent({ 'EMAIL-MARKETING': false });
  assert.equal(w.data.changes[0].state, 'WITHDRAWN');
  assert.equal(w.data.changes[0].version, 2);
  const blocked = await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'email', target });
  assert.equal(blocked.data.status, 'BLOCKED');
  assert.equal(blocked.data.decision.reason, 'CONSENT_WITHDRAWN');

  const regrant = await cust.consent({ 'EMAIL-MARKETING': true });
  assert.equal(regrant.data.changes[0].version, 3);
  const hist = (await cust.get('/api/mock-cmp/history')).data.history.filter((h) => h.purpose_code === 'EMAIL-MARKETING');
  assert.deepEqual(hist.map((h) => h.state), ['GRANTED', 'WITHDRAWN', 'GRANTED']);
  // Chức năng thiết yếu không bị chặn bởi marketing
  await cust.consent({ 'EMAIL-MARKETING': false });
  const ord = await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'order_processing', target });
  assert.equal(ord.data.status, 'ALLOWED');
});

test('T06: Decision ALLOW/DENY/TIMEOUT/ERROR — chỉ ALLOW chạy, lỗi fail closed', async () => {
  const adm = app.client();
  await adm.login(ADMIN);
  await adm.consent({ 'SMS-MARKETING': true, THIRD_PARTY_ADVERTISING: false });
  const sim = (s) => adm.post('/api/demo/actions', { action: 'simulate', simulator: s, target: { kind: 'self' } });
  assert.equal((await sim('sms')).data.status, 'ALLOWED');
  assert.equal((await sim('ads')).data.status, 'BLOCKED');

  await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'TIMEOUT' });
  const t0 = Date.now();
  const to = await sim('sms');
  assert.equal(to.data.status, 'ERROR');
  assert.equal(to.data.decision.reason, 'TIMEOUT');
  assert.ok(Date.now() - t0 < 3500, 'timeout phải cắt sớm');

  await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'ERROR' });
  const er = await sim('sms');
  assert.equal(er.data.status, 'ERROR');
  assert.equal(er.data.decision.reason, 'UPSTREAM_ERROR');
  // Tracking analytics cũng fail closed khi lỗi
  await adm.consent({ ANALYTICS: true });
  assert.equal((await adm.post('/api/cmp/track', {})).data.status, 'ERROR');

  await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'NONE' });
  assert.equal((await sim('sms')).data.status, 'ALLOWED');
  assert.equal((await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'BOGUS' })).status, 400);
});

test('T16: reset demo — chỉ xóa dữ liệu MOCK/local, giữ users/orders, giữ phiên admin', async () => {
  const adm = app.client();
  await adm.login(ADMIN);
  await adm.consent({ ANALYTICS: true });
  const usersBefore = app.ctx.db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const r = await adm.post('/api/demo/actions', { action: 'reset' });
  assert.equal(r.status, 200);
  assert.ok(r.data.cleared.includes('mock_consents'));
  assert.ok(r.data.cleared.includes('mock_subject_refs'));
  assert.equal(app.ctx.db.prepare('SELECT COUNT(*) n FROM mock_consents').get().n, 0);
  assert.equal(app.ctx.db.prepare('SELECT COUNT(*) n FROM users').get().n, usersBefore);
  assert.equal((await adm.get('/api/demo/status')).status, 200, 'phiên admin vẫn còn');
});

test('Simulator & console: action/purpose không hợp lệ → 400', async () => {
  const adm = app.client();
  await adm.login(ADMIN);
  assert.equal((await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'rm -rf' })).status, 400);
  assert.equal((await adm.post('/api/demo/actions', { action: 'check_decision', purpose: 'X' })).status, 400);
  assert.equal((await adm.post('/api/demo/actions', { action: 'nope' })).status, 400);
  assert.equal((await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'email', target: { kind: 'user', userId: 9999 } })).status, 404);
  assert.ok(CONSENT_CODES.length === 5);
});
