import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../auth/session.js';
import { tx } from '../db/index.js';
import { str, normPhone, validateContact, badRequest } from './validate.js';
import { resolveSubjectContext } from '../cmp/subject.js';

export const FREE_SHIP_THRESHOLD = 500000;
export const SHIPPING_FEE = 30000;

const mapProduct = (p) => p && {
  id: p.id, sku: p.sku, name: p.name, category_id: p.category_id, category_name: p.category_name,
  brand: p.brand, price: p.price, original_price: p.original_price, description: p.description,
  specs: JSON.parse(p.specs || '[]'), rating: p.rating, stock: p.stock, featured: !!p.featured, color: p.color,
};

export function shopRoutes({ db, sessions, t3Transfer }) {
  const r = Router();
  const SELECT = 'SELECT p.*, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id';
  const q = {
    cats: db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count FROM categories c ORDER BY sort_order`),
    one: db.prepare(`${SELECT} WHERE p.id = ?`),
    related: db.prepare(`${SELECT} WHERE p.category_id = ? AND p.id <> ? ORDER BY p.featured DESC, p.rating DESC LIMIT 4`),
    insOrder: db.prepare(`INSERT INTO orders (code, user_id, recipient_name, email, phone, address, note, subtotal, shipping_fee, total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insItem: db.prepare('INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total) VALUES (?, ?, ?, ?, ?, ?)'),
    decStock: db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?'),
    myOrders: db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50'),
    items: db.prepare('SELECT product_id, product_name, unit_price, quantity, line_total FROM order_items WHERE order_id = ?'),
  };

  r.get('/categories', (_req, res) => res.json({ categories: q.cats.all() }));

  r.get('/products', (req, res) => {
    const where = [];
    const params = [];
    const search = str(req.query.q, 100);
    const category = str(req.query.category, 40);
    if (search) {
      const lk = "LIKE ? ESCAPE '\\'";
      where.push(`(p.name ${lk} OR p.brand ${lk} OR p.description ${lk})`);
      const like = `%${search.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      params.push(like, like, like);
    }
    if (category) { where.push('p.category_id = ?'); params.push(category); }
    if (req.query.featured === '1') where.push('p.featured = 1');
    const min = Number(req.query.min), max = Number(req.query.max);
    if (Number.isFinite(min) && min > 0) { where.push('p.price >= ?'); params.push(Math.floor(min)); }
    if (Number.isFinite(max) && max > 0) { where.push('p.price <= ?'); params.push(Math.floor(max)); }
    const sorts = { price_asc: 'p.price ASC', price_desc: 'p.price DESC', rating: 'p.rating DESC', name: 'p.name ASC' };
    const order = sorts[req.query.sort] || 'p.featured DESC, p.id ASC';
    const sql = `${SELECT}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 100`;
    res.json({ products: db.prepare(sql).all(...params).map(mapProduct) });
  });

  r.get('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'NOT_FOUND', message: 'Không tìm thấy sản phẩm.' });
    const p = q.one.get(id);
    if (!p) return res.status(404).json({ error: 'NOT_FOUND', message: 'Không tìm thấy sản phẩm.' });
    res.json({ product: mapProduct(p), related: q.related.all(p.category_id, p.id).map(mapProduct) });
  });

  // Checkout giả lập: giá và tổng tiền luôn tính ở server từ DB; bỏ qua mọi giá client gửi lên.
  r.post('/orders', async (req, res) => {
    const body = req.body || {};
    const rc = body.recipient || {};
    const recipient = {
      name: str(rc.name, 100), email: str(rc.email, 254).toLowerCase(), phone: normPhone(rc.phone),
      address: str(rc.address, 300), note: str(rc.note, 300),
    };
    const errors = validateContact(recipient, 'Tên người nhận');
    if (recipient.address.length < 10) errors.address = 'Địa chỉ cần tối thiểu 10 ký tự.';
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) errors.items = 'Giỏ hàng trống hoặc không hợp lệ.';
    const merged = new Map();
    for (const it of rawItems) {
      const pid = Number(it?.productId);
      const qty = Number(it?.quantity);
      if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 10) {
        errors.items = 'Sản phẩm hoặc số lượng không hợp lệ (1–10).';
        break;
      }
      merged.set(pid, Math.min(10, (merged.get(pid) || 0) + qty));
    }
    if (Object.keys(errors).length) return badRequest(res, errors);

    const lines = [];
    for (const [pid, qty] of merged) {
      const p = q.one.get(pid);
      if (!p) return badRequest(res, { items: `Sản phẩm #${pid} không tồn tại.` });
      if (p.stock < qty) return res.status(409).json({ error: 'OUT_OF_STOCK', message: `"${p.name}" không đủ hàng.` });
      lines.push({ p, qty, total: p.price * qty });
    }
    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    const shipping = subtotal >= FREE_SHIP_THRESHOLD ? 0 : SHIPPING_FEE;
    const code = 'ABC' + new Date().toISOString().slice(2, 10).replaceAll('-', '') + crypto.randomBytes(3).toString('hex').toUpperCase();

    try {
      const orderId = tx(db, () => {
        const info = q.insOrder.run(code, req.user?.id ?? null, recipient.name, recipient.email, recipient.phone, recipient.address, recipient.note || null, subtotal, shipping, subtotal + shipping);
        const id = Number(info.lastInsertRowid);
        for (const l of lines) {
          if (q.decStock.run(l.qty, l.p.id, l.qty).changes !== 1) throw Object.assign(new Error('OUT_OF_STOCK'), { product: l.p.name });
          q.insItem.run(id, l.p.id, l.p.name, l.p.price, l.qty, l.total);
        }
        return id;
      });
      // Đơn hàng (thiết yếu) đã lưu. Chuyển liên hệ sang T3 CRM CHỈ khi có REF và Decision cho phép.
      let crm_transfer = { status: 'SKIPPED_NO_REF' };
      const t3Ref = str(body.t3_ref, 80);
      if (t3Ref) {
        crm_transfer = await t3Transfer.transfer({
          subject: resolveSubjectContext(req, sessions), integration: 'crm', ref: t3Ref, reason: 'CHECKOUT',
          build: (allowed) => {
            const profile = t3Transfer.crmProfile(allowed, recipient);
            return Object.keys(profile).length ? { profile, source: 'CHECKOUT', last_order: { code, total: subtotal + shipping } } : null;
          },
        });
      }
      res.status(201).json({
        crm_transfer: { status: crm_transfer.status },
        order: {
          id: orderId, code, subtotal, shipping_fee: shipping, total: subtotal + shipping, status: 'CONFIRMED',
          items: lines.map((l) => ({ product_id: l.p.id, product_name: l.p.name, unit_price: l.p.price, quantity: l.qty, line_total: l.total })),
        },
      });
    } catch (e) {
      if (e.message === 'OUT_OF_STOCK') return res.status(409).json({ error: 'OUT_OF_STOCK', message: `"${e.product}" không đủ hàng.` });
      throw e;
    }
  });

  r.get('/orders', requireAuth, (req, res) => {
    const orders = q.myOrders.all(req.user.id).map((o) => ({ ...o, items: q.items.all(o.id) }));
    res.json({ orders });
  });

  return r;
}
