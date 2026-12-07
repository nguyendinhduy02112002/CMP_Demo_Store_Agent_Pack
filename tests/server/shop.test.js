// T13 (register/cart/checkout không cần marketing consent), T18 (giá giả, server tính giá)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, CUSTOMER } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

const recipient = { name: 'Nguyễn Văn Test', email: 'buyer@example.test', phone: '0901234567', address: '12 Đường Demo, Quận 1, TP.HCM' };

test('Seed: >= 20 sản phẩm, >= 5 danh mục; seed idempotent', async () => {
  const c = app.client();
  const p = await c.get('/api/products');
  assert.ok(p.data.products.length >= 20);
  const cats = await c.get('/api/categories');
  assert.ok(cats.data.categories.length >= 5);
  const { seed } = await import('../../server/db/seed.js');
  seed(app.ctx.db);
  assert.equal((await c.get('/api/products')).data.products.length, p.data.products.length);
  const users = app.ctx.db.prepare('SELECT role, COUNT(*) n FROM users GROUP BY role').all();
  assert.ok(users.find((u) => u.role === 'customer').n >= 3);
  assert.equal(users.find((u) => u.role === 'admin').n, 1);
});

test('Catalog: search, filter, sort, chi tiết, 404', async () => {
  const c = app.client();
  const s = await c.get('/api/products?q=aurora');
  assert.ok(s.data.products.length > 0 && s.data.products.every((p) => /aurora/i.test(p.name + p.brand + p.description)));
  const f = await c.get('/api/products?category=laptop&sort=price_asc');
  const prices = f.data.products.map((p) => p.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  assert.ok(f.data.products.every((p) => p.category_id === 'laptop'));
  const wild = await c.get('/api/products?q=%25');
  assert.equal(wild.data.products.length, 0, 'ký tự % phải được escape');
  assert.equal((await c.get('/api/products/1')).status, 200);
  assert.equal((await c.get('/api/products/99999')).status, 404);
  assert.equal((await c.get('/api/products/abc')).status, 404);
});

test('T13: khách đặt hàng không cần consent marketing; T18: bỏ qua giá client gửi lên', async () => {
  const c = await app.client().init();
  const prod = (await c.get('/api/products/1')).data.product;
  const r = await c.post('/api/orders', { items: [{ productId: 1, quantity: 2, price: 1 }], recipient, total: 1 });
  assert.equal(r.status, 201);
  assert.equal(r.data.order.subtotal, prod.price * 2);
  assert.equal(r.data.order.total, prod.price * 2); // > 500k → miễn phí ship
  assert.equal(r.data.order.items[0].unit_price, prod.price);
  // Không có consent nào được tạo
  const cs = await c.get('/api/mock-cmp/consents');
  assert.equal(cs.data.has_decision, false);
});

test('T13: phí ship cho đơn nhỏ, gộp dòng trùng, validation, số lượng giới hạn', async () => {
  const c = await app.client().init();
  const cheap = (await c.get('/api/products?sort=price_asc')).data.products[0];
  assert.ok(cheap.price < 500000);
  const r = await c.post('/api/orders', { items: [{ productId: cheap.id, quantity: 1 }], recipient });
  assert.equal(r.data.order.shipping_fee, 30000);
  assert.equal(r.data.order.total, cheap.price + 30000);

  const bad = await c.post('/api/orders', { items: [{ productId: 1, quantity: 0 }], recipient: { name: '', email: 'x', phone: '1', address: 'ngắn' } });
  assert.equal(bad.status, 400);
  for (const k of ['name', 'email', 'phone', 'address', 'items']) assert.ok(bad.data.fields[k], `thiếu lỗi ${k}`);
  assert.equal((await c.post('/api/orders', { items: [{ productId: 1, quantity: 11 }], recipient })).status, 400);
  assert.equal((await c.post('/api/orders', { items: [{ productId: 424242, quantity: 1 }], recipient })).status, 400);
  assert.equal((await c.post('/api/orders', { items: [], recipient })).status, 400);
});

test('T13: đăng ký → đặt hàng → xem lịch sử đơn của chính mình', async () => {
  const c = await app.client().init();
  await c.post('/api/auth/register', { name: 'Người Mua', email: 'buyer2@example.test', phone: '0987654321', password: 'abc12345' });
  const o = await c.post('/api/orders', { items: [{ productId: 3, quantity: 1 }], recipient });
  assert.equal(o.status, 201);
  const list = await c.get('/api/orders');
  assert.equal(list.data.orders.length, 1);
  assert.equal(list.data.orders[0].code, o.data.order.code);
  // Người khác không thấy đơn này
  const other = app.client();
  await other.login(CUSTOMER);
  assert.ok(!(await other.get('/api/orders')).data.orders.some((x) => x.code === o.data.order.code));
});
