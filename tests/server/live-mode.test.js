// T12: LIVE thiếu config hoặc mất kết nối → báo lỗi, KHÔNG fallback MOCK
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, ADMIN } from './helpers.js';
import { buildConfig, publicConfig } from '../../server/config.js';

const apps = [];
after(async () => { for (const a of apps) await a.close(); });

test('T12: LIVE thiếu cấu hình → NOT_CONFIGURED ở mọi chức năng, mock API bị tắt', async () => {
  const app = await startApp({ APP_MODE: 'LIVE' });
  apps.push(app);
  const c = await app.client().init();
  assert.deepEqual((await c.get('/api/cmp/config')).data.mode, 'LIVE');
  const mock = await c.get('/api/mock-cmp/consents');
  assert.equal(mock.status, 404);
  assert.equal(mock.data.error, 'MOCK_DISABLED');
  assert.equal((await c.post('/api/mock-cmp/consents', { choices: { ANALYTICS: true } })).status, 404);

  const d = await c.post('/api/cmp/decision', { purpose: 'EMAIL-MARKETING' });
  assert.equal(d.data.decision, 'NOT_CONFIGURED');
  assert.equal(d.data.allowed, false);
  assert.equal((await c.post('/api/cmp/track', {})).data.status, 'NOT_CONFIGURED');
  const rv = await c.post('/api/cmp/receipts/verify', { receipt: 'a.b.c' });
  assert.equal(rv.status, 503);
  assert.equal(rv.data.code, 'NOT_CONFIGURED');
  // Web store không còn nhận webhook (CMP gửi thẳng cho T3); T3 ở LIVE chưa có contract → 503
  assert.ok([403, 404].includes((await fetch(app.base + '/api/integrations/cmp/webhook', { method: 'POST', body: '{}' })).status), 'endpoint đã gỡ');
  assert.equal((await fetch(app.t3.base + '/webhooks/cmp/crm', { method: 'POST', body: '{}' })).status, 503);
  assert.ok([403, 404].includes((await fetch(app.base + '/api/mock-cmp/t3/decision', { method: 'POST', body: '{}' })).status), 'API mock CMP cho T3 không tồn tại ở LIVE');

  const adm = app.client();
  await adm.login(ADMIN);
  const s = await adm.get('/api/demo/status');
  assert.equal(s.data.mode, 'LIVE');
  assert.equal(s.data.adapter.api, 'NOT_CONFIGURED');
  assert.equal(s.data.adapter.contract_verified, false);
  assert.ok(s.data.contracts.every((x) => x.status === 'MISSING'));
  const sim = await adm.post('/api/demo/actions', { action: 'simulate', simulator: 'email', target: { kind: 'self' } });
  assert.equal(sim.data.status, 'NOT_CONFIGURED');
  // Thiết yếu cũng không gọi được CMP nhưng storefront vẫn hoạt động (đặt hàng không phụ thuộc CMP)
  const order = await c.post('/api/orders', { items: [{ productId: 1, quantity: 1 }], recipient: { name: 'Test Live', email: 'l@example.test', phone: '0901234567', address: '1 Đường Live, Quận 1' } });
  assert.equal(order.status, 201);
  assert.equal((await adm.post('/api/demo/actions', { action: 'webhook_fixture', variant: 'valid' })).data.status, 'NOT_CONFIGURED');
  // Reset ở LIVE không xóa evidence
  const rs = await adm.post('/api/demo/actions', { action: 'reset' });
  assert.ok(!rs.data.cleared.includes('mock_consents'));
  assert.equal((await adm.get('/api/demo/cmp-t3')).data.status, 'NOT_CONFIGURED');
});

test('T12: LIVE đủ cấu hình nhưng chưa có contract → BLOCKED; CMP không truy cập được → báo UNREACHABLE', async () => {
  const env = {
    APP_MODE: 'LIVE', CMP_API_BASE_URL: 'http://127.0.0.1:9', CMP_SDK_URL: 'https://sdk.invalid/sdk.js', CMP_SDK_API_BASE: 'https://sdk.invalid',
    CMP_BANNER_KEY: 'BNR-TEST', CMP_CLIENT_ID: 'cid', CMP_CLIENT_SECRET: 'super-secret-value', CMP_WEBHOOK_SECRET: 'wh-secret-value', CMP_JWKS_URL: 'https://jwks.invalid',
  };
  const app = await startApp(env);
  apps.push(app);
  const adm = app.client();
  await adm.login(ADMIN);
  const s = await adm.get('/api/demo/status');
  assert.equal(s.data.adapter.api, 'BLOCKED_CONTRACT_MISSING');
  assert.equal(s.data.adapter.reachability.reachable, false);
  const body = JSON.stringify(s.data);
  assert.ok(!body.includes('super-secret-value') && !body.includes('wh-secret-value'), 'không lộ secret');
  const d = await adm.post('/api/cmp/decision', { purpose: 'ANALYTICS' });
  assert.equal(d.data.decision, 'BLOCKED');
  assert.equal(d.data.allowed, false);
  // Config public chỉ chứa key public
  const cfg = (await adm.get('/api/cmp/config')).data;
  assert.deepEqual(Object.keys(cfg.live).sort(), ['CMP_BANNER_KEY', 'CMP_SDK_API_BASE', 'CMP_SDK_URL']);
});

test('Config: APP_MODE không hợp lệ bị từ chối; publicConfig không chứa secret', () => {
  assert.throws(() => buildConfig({ APP_MODE: 'HYBRID' }));
  const cfg = buildConfig({ APP_MODE: 'LIVE', CMP_CLIENT_SECRET: 's3cr3t' });
  assert.ok(!JSON.stringify(publicConfig(cfg)).includes('s3cr3t'));
  assert.equal(buildConfig({}).mode, 'MOCK');
});
