// T09: JWS receipt (MOCK)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startApp, ADMIN } from './helpers.js';
import { signJws, verifyJws } from '../../server/cmp/receipt.js';

let app, adm;
before(async () => {
  app = await startApp();
  adm = app.client();
  await adm.login(ADMIN);
});
after(async () => { await app.close(); });

test('T09: receipt JWS — hợp lệ / sai chữ ký / sai aud / hết hạn / replay / sai sub / alg=none', async () => {
  const run = async (variant) => (await adm.post('/api/demo/actions', { action: 'receipt_fixture', variant })).data.results.map((r) => r.code);
  assert.deepEqual(await run('valid'), ['VALID']);
  assert.deepEqual(await run('replay'), ['VALID', 'REPLAY']);
  assert.deepEqual(await run('bad_signature'), ['BAD_SIGNATURE']);
  assert.deepEqual(await run('bad_audience'), ['BAD_AUDIENCE']);
  assert.deepEqual(await run('expired'), ['EXPIRED']);
  assert.deepEqual(await run('wrong_subject'), ['SUBJECT_MISMATCH']);
  assert.deepEqual(await run('alg_none'), ['ALG_NOT_ALLOWED']);
});

test('T09: receipt từ submit được store xác minh theo subject của session; receipt người khác bị từ chối', async () => {
  const a = await app.client().init();
  const r = await a.consent({ ANALYTICS: true });
  const v = await a.post('/api/cmp/receipts/verify', { receipt: r.data.receipt, transaction_id: r.data.transaction_id });
  assert.equal(v.status, 200);
  assert.equal(v.data.code, 'VALID');
  assert.equal(v.data.claims.consents[0].state, 'GRANTED');
  assert.equal((await a.post('/api/cmp/receipts/verify', { receipt: r.data.receipt })).data.code, 'REPLAY');
  const b = await app.client().init();
  const r2 = await b.consent({ ANALYTICS: false });
  const stolen = await a.post('/api/cmp/receipts/verify', { receipt: r2.data.receipt });
  assert.equal(stolen.status, 422);
  assert.equal(stolen.data.code, 'SUBJECT_MISMATCH');
  assert.equal((await a.post('/api/cmp/receipts/verify', { receipt: 'abc.def' })).data.code, 'MALFORMED');
});

test('T09 (unit): key không tin cậy / HS256 / issuer sai / thiếu transaction bị từ chối', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const other = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'i', aud: 'a', sub: 's', exp: now + 60, iat: now, jti: 'j', transaction_id: 't' };
  const opts = { jwks: { keys: [jwk] }, algorithms: ['ES256'], issuer: 'i', audience: 'a', expectedSub: 's' };
  assert.equal(verifyJws(signJws(claims, { privateKey, kid: 'k1' }), opts).code, 'VALID');
  assert.equal(verifyJws(signJws(claims, { privateKey: other.privateKey, kid: 'k1' }), opts).code, 'BAD_SIGNATURE');
  assert.equal(verifyJws(signJws(claims, { privateKey, kid: 'k2' }), opts).code, 'UNKNOWN_KEY');
  assert.equal(verifyJws(signJws({ ...claims, iss: 'x' }, { privateKey, kid: 'k1' }), opts).code, 'BAD_ISSUER');
  const hs = Buffer.from(JSON.stringify({ alg: 'HS256', kid: 'k1' })).toString('base64url') + '.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.sig';
  assert.equal(verifyJws(hs, opts).code, 'ALG_NOT_ALLOWED');
  assert.equal(verifyJws(signJws({ ...claims, transaction_id: undefined }, { privateKey, kid: 'k1' }), opts).code, 'MISSING_TRANSACTION');
});
