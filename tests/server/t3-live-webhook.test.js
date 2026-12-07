// T3 LIVE: nhận Consent Webhook từ CMP thật (X-CMP-Signature = HMAC-SHA256 trên nguyên văn body).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createT3App } from '../../t3-service/app.js';
import { buildT3Config } from '../../t3-service/config.js';
import { verifyCmpSignature, mapCmpEvent } from '../../t3-service/live-webhook.js';

const SECRET = crypto.randomBytes(32).toString('base64');
let server, base;

before(async () => {
  const config = buildT3Config({ APP_MODE: 'LIVE', T3_DB_PATH: ':memory:', T3_CRM_CMP_WEBHOOK_SECRET: SECRET, T3_CMP_APPLICATION_ID: 'APP-DEMO' });
  const { app } = createT3App(config, { quiet: true });
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));

const sign = (body, key = Buffer.from(SECRET, 'utf8')) => crypto.createHmac('sha256', key).update(body).digest('hex');
const send = async (integration, obj, sig) => {
  const body = JSON.stringify(obj);
  const r = await fetch(`${base}/webhooks/cmp/${integration}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(sig === null ? {} : { 'X-CMP-Signature': sig ?? sign(body) }) }, body,
  });
  return { status: r.status, data: await r.json() };
};
const evt = (over = {}) => ({ consentCode: 'MKT-PERSONAL', version: 2, purposeCode: 'MKT-PERSONAL', applicationCode: 'APP-DEMO', transactionId: 'TX-' + crypto.randomUUID(), subjectReference: 'SUBJ-abc123456789', ...over });

test('LIVE: chữ ký đúng → ACK, lưu state GRANTED; gửi lại cùng giao dịch → ACK_DUPLICATE', async () => {
  const e = evt();
  const r = await send('crm', e);
  assert.equal(r.status, 200);
  assert.equal(r.data.result, 'ACK_PERSISTED_PENDING');
  const again = await send('crm', e);
  assert.equal(again.data.result, 'ACK_DUPLICATE');
  const st = await (await fetch(base + '/api/state')).json();
  assert.ok(st.pending_states.some((s) => s.purpose === 'MKT-PERSONAL' && s.state === 'GRANTED'));
});

test('LIVE: thiếu/sai chữ ký → 401; event ứng dụng khác bị bỏ qua; mã không thuộc CRM → lưu UNMAPPED', async () => {
  assert.equal((await send('crm', evt(), null)).status, 401);
  assert.equal((await send('crm', evt(), 'deadbeef')).data.result, 'BAD_SIGNATURE');
  assert.equal((await send('crm', evt({ applicationCode: 'APP-OTHER' }))).data.result, 'IGNORED_OTHER_APPLICATION');
  assert.equal((await send('crm', evt({ consentCode: 'OTHER', purposeCode: 'OTHER' }))).data.result, 'ACK_STORED_UNMAPPED');
});

test('LIVE: connector chưa có secret → 503 NOT_CONFIGURED', async () => {
  assert.equal((await send('analytics', evt())).status, 503);
});

test('verifyCmpSignature nhận các biến thể hex/base64, có/không tiền tố, khóa utf8/base64-decoded', () => {
  const body = Buffer.from('{"a":1}');
  const utf = crypto.createHmac('sha256', Buffer.from(SECRET, 'utf8')).update(body).digest();
  const dec = crypto.createHmac('sha256', Buffer.from(SECRET, 'base64')).update(body).digest();
  assert.equal(verifyCmpSignature(SECRET, body, utf.toString('hex')), 'utf8/hex');
  assert.equal(verifyCmpSignature(SECRET, body, 'sha256=' + utf.toString('base64')), 'utf8/base64');
  assert.equal(verifyCmpSignature(SECRET, body, dec.toString('hex').toUpperCase()), 'base64-decoded/hex');
  assert.equal(verifyCmpSignature(SECRET, body, 'v1=' + '0'.repeat(64)), null);
});

test('mapCmpEvent đọc field camelCase/snake_case và lồng trong data', () => {
  const m = mapCmpEvent({ data: { consent_code: 'MKT-PERSONAL', subject_reference: 'S1', transaction_id: 'T1', purposes: [{ code: 'MKT-PERSONAL' }] } });
  assert.equal(m.consent_code, 'MKT-PERSONAL');
  assert.deepEqual(m.purposes, ['MKT-PERSONAL']);
  assert.equal(m.subject_reference, 'S1');
  assert.equal(m.transaction_id, 'T1');
});
