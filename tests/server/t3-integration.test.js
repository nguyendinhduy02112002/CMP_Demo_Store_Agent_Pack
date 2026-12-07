// Luồng theo sơ đồ CMP (SYS-01, REF-00/01/02/05/06/07):
//   Web/App → Customer Backend → T3 (dữ liệu + REF, sau Decision)    và    CMP → T3 (Consent Webhook trực tiếp)
// T3 là service riêng (t3-service, DB riêng). MOCK: T07, T08, T10, T11, T17 + REF-02/REF-06.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startApp, ADMIN, CUSTOMER, CUSTOMER2, SECRETS } from './helpers.js';
import { signMockWebhook } from '../../server/cmp/webhook.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

const deliver = async () => {
  await app.ctx.mockT3.flush({ force: true });
  await app.ctx.mockT3.flush({ force: true });
};
const t3State = async () => (await fetch(app.t3.base + '/api/state')).json();
const t3Action = async (record_id, action) => (await fetch(app.t3.base + '/api/actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ record_id, action }) })).json();
const deliveries = (where = '') => app.ctx.db.prepare(`SELECT * FROM mock_deliveries ${where} ORDER BY id`).all();

async function customer(email) {
  const c = app.client();
  await c.login(email);
  return c;
}

test('REF-01/02: chưa consent → backend không gửi gì cho T3; consent → CMP cấp REF theo từng T3', async () => {
  const c = await app.client().init();
  const blocked = await c.post('/api/cmp/track', { path: '/', ref: 'REF-guessed-123456' });
  assert.equal(blocked.data.status, 'BLOCKED');
  assert.equal((await t3State()).records.length, 0, 'T3 không nhận dữ liệu khi chưa có consent');

  const r = await c.consent({ ANALYTICS: true, 'EMAIL-MARKETING': false });
  assert.match(r.data.refs.analytics, /^REF-/);
  assert.match(r.data.refs.crm, /^REF-/);
  assert.notEqual(r.data.refs.analytics, r.data.refs.crm, 'REF riêng cho từng T3');
  const again = await c.get('/api/mock-cmp/consents');
  assert.equal(again.data.refs.analytics, r.data.refs.analytics, 'REF ổn định cho cùng subject + T3');
});

test('REF-02: backend đối chiếu REF — REF giả/không thuộc phiên → REF_MISMATCH, không gửi', async () => {
  const a = await app.client().init();
  const ra = await a.consent({ ANALYTICS: true });
  const b = await app.client().init();
  await b.consent({ ANALYTICS: true });
  const stolen = await b.post('/api/cmp/track', { path: '/x', ref: ra.data.refs.analytics });
  assert.equal(stolen.data.status, 'REF_MISMATCH');
  const missing = await b.post('/api/cmp/track', { path: '/x' });
  assert.equal(missing.data.status, 'MISSING_REF');
  const ok = await a.post('/api/cmp/track', { path: '/products', ref: ra.data.refs.analytics });
  assert.equal(ok.status, 202);
  assert.equal(ok.data.status, 'SENT');
});

test('CMP → T3 trực tiếp: webhook ANALYTICS giao tới T3 (CMP_REF) và T3 áp state; rút lại → T3 dừng nhận dữ liệu', async () => {
  const c = await app.client().init();
  const r = await c.consent({ ANALYTICS: true });
  const ref = r.data.refs.analytics;
  await c.post('/api/cmp/track', { path: '/', ref });
  await deliver();
  const d = deliveries(`WHERE ref = '${ref}'`);
  assert.equal(d.length, 1);
  assert.equal(d[0].status, 'DELIVERED');
  assert.equal(d[0].subject_reference, ref, 'CMP_REF mode gửi REF');
  let rec = (await t3State()).records.find((x) => x.integration === 'analytics' && x.analytics_events > 0 && x.states.some((s) => s.state === 'GRANTED'));
  assert.ok(rec);
  assert.equal((await t3Action(rec.id, 'analytics_report')).status, 'ALLOWED');

  await c.consent({ ANALYTICS: false });
  await deliver();
  const st = await t3State();
  rec = st.records.find((x) => x.id === rec.id);
  assert.equal(rec.states.find((s) => s.purpose === 'ANALYTICS').state, 'WITHDRAWN');
  assert.equal((await t3Action(rec.id, 'analytics_report')).status, 'BLOCKED');
  // Backend cũng không gửi nữa
  assert.equal((await c.post('/api/cmp/track', { path: '/', ref })).data.status, 'BLOCKED');
});

test('REF-06: webhook tới TRƯỚC dữ liệu → T3 lưu trạng thái chờ; dữ liệu tới sau → áp trạng thái mới nhất', async () => {
  const c = await app.client().init();
  const r = await c.consent({ PERSONALIZATION: true, ANALYTICS: true });
  await deliver();
  const ref = r.data.refs.analytics;
  const inbox = (await t3State()).inbox.filter((i) => i.integration === 'analytics');
  assert.ok(inbox.some((i) => i.result === 'ACK_PERSISTED_PENDING'));
  assert.ok((await t3State()).pending_states.length > 0);
  await c.post('/api/cmp/track', { path: '/', ref });
  const rec = (await t3State()).records.find((x) => x.integration === 'analytics' && x.states.length === 2);
  assert.ok(rec, 'bản ghi mới có ngay 2 state đã nhận trước đó');
});

test('T13 + REF-02: checkout với REF CRM — chỉ gửi trường được phép (email khi chỉ có EMAIL-MARKETING)', async () => {
  const c = await customer(CUSTOMER);
  const r = await c.consent({ 'EMAIL-MARKETING': true, 'SMS-MARKETING': false });
  const order = await c.post('/api/orders', {
    items: [{ productId: 2, quantity: 1 }], t3_ref: r.data.refs.crm,
    recipient: { name: 'An Nguyễn', email: 'an.order@example.test', phone: '0901000001', address: '1 Đường Demo, Quận 1, TP.HCM' },
  });
  assert.equal(order.status, 201);
  assert.equal(order.data.crm_transfer.status, 'SENT');
  const rec = (await t3State()).records.find((x) => x.integration === 'crm');
  assert.ok(rec.email, 'có email');
  assert.equal(rec.phone, null, 'không gửi SĐT khi chưa đồng ý SMS');
  assert.equal(rec.binding_status, 'VERIFIED', 'T3 đăng ký binding REF ↔ External ID với CMP');
  assert.match(rec.external_id, /^CRM-/);
  // Đơn hàng không phụ thuộc T3: không có REF → vẫn tạo đơn
  const o2 = await c.post('/api/orders', { items: [{ productId: 2, quantity: 1 }], recipient: { name: 'An Nguyễn', email: 'a@example.test', phone: '0901000001', address: '1 Đường Demo, Quận 1, TP.HCM' } });
  assert.equal(o2.status, 201);
  assert.equal(o2.data.crm_transfer.status, 'SKIPPED_NO_REF');
});

test('T17 + REF-06 (EXTERNAL_REF): event chờ binding; binding xong chỉ giao state MỚI NHẤT, không replay lịch sử', async () => {
  const c = await customer(CUSTOMER2);
  const r1 = await c.consent({ 'SMS-MARKETING': true });
  await c.consent({ 'SMS-MARKETING': false });
  await c.consent({ 'SMS-MARKETING': true }); // GRANTED v3
  await deliver();
  const ref = r1.data.refs.crm;
  let d = deliveries(`WHERE ref = '${ref}' AND purpose_code = 'SMS-MARKETING'`);
  assert.deepEqual(d.map((x) => x.status), ['WAITING_BINDING', 'WAITING_BINDING', 'WAITING_BINDING'], 'chưa binding → chưa giao');

  const sync = await c.post('/api/cmp/t3/crm-sync', { ref });
  assert.equal(sync.data.status, 'SENT');
  await deliver();
  d = deliveries(`WHERE ref = '${ref}' AND purpose_code = 'SMS-MARKETING'`);
  assert.deepEqual(d.map((x) => x.status), ['SUPERSEDED', 'SUPERSEDED', 'DELIVERED']);
  assert.equal(d[2].state_version, 3);
  const rec = (await t3State()).records.find((x) => x.integration === 'crm' && x.phone);
  assert.match(d[2].subject_reference, /^CRM-/, 'EXTERNAL_REF gửi External ID của T3');
  assert.equal(rec.states.find((s) => s.purpose === 'SMS-MARKETING').state_version, 3);
  assert.equal((await t3Action(rec.id, 'sms')).status, 'ALLOWED');
});

test('T07: binding VERIFIED mới được hành động; UNLINKED/CONFLICT → chặn; Decision với External ID chưa bind → DENY', async () => {
  const st = await t3State();
  const crm = st.records.filter((x) => x.integration === 'crm');
  assert.ok(crm.length >= 2);
  const smsRec = crm.find((x) => x.phone);
  const other = crm.find((x) => x.id !== smsRec.id);

  assert.equal((await t3Action(smsRec.id, 'unlink')).status, 'UNLINKED');
  const blocked = await t3Action(smsRec.id, 'sms');
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(blocked.reason, 'BINDING_UNLINKED');
  const ads = await t3Action(smsRec.id, 'ads');
  assert.equal(ads.decision.reason, 'SUBJECT_UNRESOLVED');
  assert.equal((await t3Action(smsRec.id, 'rebind')).status, 'VERIFIED');
  assert.equal((await t3Action(smsRec.id, 'sms')).status, 'ALLOWED');

  const conflict = await t3Action(other.id, 'conflict_test');
  assert.equal(conflict.status, 'CONFLICT');
  assert.equal((await t3Action(other.id, 'email')).reason, 'BINDING_CONFLICT');
  assert.equal((await t3Action(other.id, 'rebind')).status, 'VERIFIED');
});

test('T08: T3 không thu thập consent quảng cáo → chỉ dựa vào Decision API', async () => {
  const st = await t3State();
  const rec = st.records.find((x) => x.integration === 'crm' && x.phone);
  const before = await t3Action(rec.id, 'ads');
  assert.equal(before.status, 'BLOCKED');
  assert.equal(before.check, 'DECISION_API_ONLY');
  const c = await customer(CUSTOMER2);
  await c.consent({ THIRD_PARTY_ADVERTISING: true });
  assert.equal((await t3Action(rec.id, 'ads')).status, 'ALLOWED');
});

test('T06 tại T3: Decision lỗi/timeout → T3 fail closed dù state local GRANTED', async () => {
  const adm = await customer(ADMIN);
  const rec = (await t3State()).records.find((x) => x.integration === 'crm' && x.phone);
  await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'ERROR' });
  const r = await t3Action(rec.id, 'sms');
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.reason, 'DECISION_ERROR');
  await adm.post('/api/demo/actions', { action: 'set_fault', fault: 'NONE' });
});

async function postWebhook(integration, evt, { secret = SECRETS.MOCK_T3_ANALYTICS_WEBHOOK_SECRET, ts, bodyOverride } = {}) {
  const raw = JSON.stringify(evt);
  const r = await fetch(`${app.t3.base}/webhooks/cmp/${integration}`, { method: 'POST', headers: { 'content-type': 'application/json', ...signMockWebhook(secret, raw, evt.event_id, ts) }, body: bodyOverride ?? raw });
  return { status: r.status, data: await r.json() };
}
const evt = (state, version, reference = 'REF-webhooktest01') => ({
  event_id: 'evt-' + crypto.randomUUID(), event_type: 'consent.state_changed', t3_id: 'analytics', reference_mode: 'CMP_REF',
  subject_reference: reference, purpose_code: 'ANALYTICS', state, state_version: version,
});

test('T10 tại T3: hợp lệ 200; sai HMAC/body sửa/quá hạn/thiếu header/secret của T3 khác → 401; trùng → không side effect', async () => {
  const e1 = evt('GRANTED', 1);
  assert.equal((await postWebhook('analytics', e1)).data.result, 'ACK_PERSISTED_PENDING');
  assert.equal((await postWebhook('analytics', evt('WITHDRAWN', 2), { secret: 'wrong' })).status, 401);
  assert.equal((await postWebhook('analytics', evt('WITHDRAWN', 2), { secret: SECRETS.MOCK_T3_CRM_WEBHOOK_SECRET })).status, 401, 'secret riêng theo từng T3');
  const e2 = evt('WITHDRAWN', 2);
  const tampered = await postWebhook('analytics', e2, { bodyOverride: JSON.stringify({ ...e2, state: 'GRANTED' }) });
  assert.equal(tampered.data.result, 'BAD_SIGNATURE');
  assert.equal((await postWebhook('analytics', evt('WITHDRAWN', 3), { ts: Math.floor(Date.now() / 1000) - 301 })).data.result, 'TIMESTAMP_OUT_OF_WINDOW');
  const noHdr = await fetch(`${app.t3.base}/webhooks/cmp/analytics`, { method: 'POST', body: '{}' });
  assert.equal(noHdr.status, 401);
  const inboxBefore = app.t3.db.prepare('SELECT COUNT(*) n FROM inbox').get().n;
  const dup = await postWebhook('analytics', e1);
  assert.equal(dup.status, 200);
  assert.equal(dup.data.result, 'ACK_DUPLICATE');
  assert.equal(app.t3.db.prepare('SELECT COUNT(*) n FROM inbox').get().n, inboxBefore);
  // Fixture từ console bắn vào T3
  const adm = await customer(ADMIN);
  const fx = await adm.post('/api/demo/actions', { action: 'webhook_fixture', variant: 'duplicate' });
  assert.equal(fx.data.steps[1].response.result, 'ACK_DUPLICATE');
  assert.equal((await adm.post('/api/demo/actions', { action: 'webhook_fixture', variant: 'bad_signature' })).data.steps[0].http_status, 401);
});

test('T11 tại T3: GRANTED cũ đến sau WITHDRAWN mới → STALE_IGNORED, không rollback', async () => {
  const ref = 'REF-ordertest001';
  assert.equal((await postWebhook('analytics', evt('WITHDRAWN', 5, ref))).data.result, 'ACK_PERSISTED_PENDING');
  assert.equal((await postWebhook('analytics', evt('GRANTED', 4, ref))).data.result, 'STALE_IGNORED');
  const s = app.t3.db.prepare("SELECT state, state_version FROM consent_states WHERE subject_reference = ?").get(ref);
  assert.deepEqual({ ...s }, { state: 'WITHDRAWN', state_version: 5 });
  const adm = await customer(ADMIN);
  const fx = await adm.post('/api/demo/actions', { action: 'webhook_fixture', variant: 'out_of_order' });
  assert.deepEqual(fx.data.steps.map((x) => x.response.result), ['ACK_PERSISTED_PENDING', 'STALE_IGNORED']);
});

test('Ingest T3: sai API key → 401; REF sai định dạng → 400', async () => {
  const bad = await fetch(`${app.t3.base}/api/ingest/crm`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': 'nope' }, body: JSON.stringify({ ref: 'REF-abcdefgh' }) });
  assert.equal(bad.status, 401);
  const badRef = await fetch(`${app.t3.base}/api/ingest/crm`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': SECRETS.T3_INGEST_API_KEY }, body: JSON.stringify({ ref: 'x' }) });
  assert.equal(badRef.status, 400);
  // API mock CMP cho T3: sai key → 401
  const cmp = await fetch(`${app.base}/api/mock-cmp/t3/decision`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer wrong', 'x-mock-t3-id': 'crm' }, body: '{}' });
  assert.equal(cmp.status, 401);
});

test('Console: overview CMP→T3 và trạng thái T3 service', async () => {
  const adm = await customer(ADMIN);
  const s = await adm.get('/api/demo/status');
  assert.equal(s.data.t3_service.reachable, true);
  const o = await adm.get('/api/demo/cmp-t3');
  assert.deepEqual(o.data.integrations.map((i) => i.reference_mode), ['CMP_REF', 'EXTERNAL_REF']);
  assert.ok(!JSON.stringify(o.data).includes(SECRETS.MOCK_T3_CRM_WEBHOOK_SECRET), 'không lộ secret');
  assert.ok(o.data.deliveries.length > 0);
});

test('T3 mất kết nối: CMP thử lại (RETRYING), backend báo T3_ERROR, đơn hàng vẫn thành công', async () => {
  const down = await startApp({}, { withT3: false });
  try {
    const c = down.client();
    await c.login(CUSTOMER);
    const r = await c.consent({ 'EMAIL-MARKETING': true, ANALYTICS: true });
    await down.ctx.mockT3.flush({ force: true });
    await down.ctx.mockT3.flush({ force: true });
    const d = down.ctx.db.prepare("SELECT status, last_result FROM mock_deliveries WHERE t3_id = 'analytics'").get();
    assert.equal(d.status, 'RETRYING');
    assert.equal(d.last_result, 'T3_UNREACHABLE');
    const o = await c.post('/api/orders', { items: [{ productId: 1, quantity: 1 }], t3_ref: r.data.refs.crm, recipient: { name: 'An Nguyễn', email: 'a@example.test', phone: '0901000001', address: '1 Đường Demo, Quận 1, TP.HCM' } });
    assert.equal(o.status, 201);
    assert.equal(o.data.crm_transfer.status, 'T3_ERROR');
  } finally {
    await down.close();
  }
});

test('T17 qua checkout khách vãng lai: SMS grant→withdraw→grant chờ binding; checkout gửi SĐT + REF → chỉ giao bản mới nhất', async () => {
  const g = await app.client().init();
  const r = await g.consent({ 'SMS-MARKETING': true });
  await g.consent({ 'SMS-MARKETING': false });
  await g.consent({ 'SMS-MARKETING': true });
  await deliver();
  const ref = r.data.refs.crm;
  assert.deepEqual(deliveries(`WHERE ref = '${ref}'`).map((x) => x.status), ['WAITING_BINDING', 'WAITING_BINDING', 'WAITING_BINDING']);
  const o = await g.post('/api/orders', { items: [{ productId: 4, quantity: 1 }], t3_ref: ref, recipient: { name: 'Khách Vãng Lai', email: 'guest.t17@example.test', phone: '0907000111', address: '9 Đường Demo, Quận 3, TP.HCM' } });
  assert.equal(o.data.crm_transfer.status, 'SENT');
  await deliver();
  assert.deepEqual(deliveries(`WHERE ref = '${ref}'`).map((x) => x.status), ['SUPERSEDED', 'SUPERSEDED', 'DELIVERED']);
  const rec = (await t3State()).records.find((x) => x.name === 'Khách Vãng Lai');
  assert.equal(rec.email, null, 'không gửi email khi chưa đồng ý EMAIL-MARKETING');
  assert.ok(rec.phone);
  assert.equal(rec.states.find((s) => s.purpose === 'SMS-MARKETING').state_version, 3);
});
