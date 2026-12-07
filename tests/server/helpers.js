import { buildConfig } from '../../server/config.js';
import { createApp } from '../../server/app.js';
import { buildT3Config } from '../../t3-service/config.js';
import { createT3App } from '../../t3-service/app.js';

export const PASSWORD = 'Demo@12345';
export const CUSTOMER = 'an.nguyen@example.test';
export const CUSTOMER2 = 'binh.tran@example.test';
export const ADMIN = 'admin@example.test';
export const SECRETS = {
  T3_INGEST_API_KEY: 'test-ingest-key',
  MOCK_T3_API_KEY: 'test-t3-cmp-key',
  MOCK_T3_ANALYTICS_WEBHOOK_SECRET: 'test-analytics-secret',
  MOCK_T3_CRM_WEBHOOK_SECRET: 'test-crm-secret',
};

const listen = (app) => new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});

/**
 * Khởi động web (+ mock CMP) và — tùy chọn — hệ thống T3 riêng, mỗi bên DB in-memory riêng, cổng ngẫu nhiên.
 * withT3=false: T3 không chạy (để kiểm thử T3 mất kết nối).
 */
export async function startApp(env = {}, { withT3 = true } = {}) {
  let t3 = null;
  if (withT3) {
    const t3cfg = buildT3Config({ APP_MODE: env.APP_MODE || 'MOCK', T3_DB_PATH: ':memory:', ...SECRETS });
    const t3app = createT3App(t3cfg, { quiet: true });
    const server = await listen(t3app.app);
    t3 = { config: t3cfg, db: t3app.db, server, base: `http://127.0.0.1:${server.address().port}`, close: t3app.close };
  }
  const config = buildConfig({
    APP_MODE: 'MOCK', DB_PATH: ':memory:', SESSION_SECRET: 'x'.repeat(40), ...SECRETS,
    T3_SERVICE_URL: t3 ? t3.base : 'http://127.0.0.1:9', ...env,
  });
  const { app, ctx, close } = createApp(config, { quiet: true });
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;
  if (t3) t3.config.cmpBaseUrl = base; // T3 gọi Binding/Decision API của mock CMP
  return {
    base, ctx, config, t3,
    client: (b = base) => new Client(b),
    t3client: () => new Client(t3.base),
    async close() {
      await new Promise((r) => server.close(r));
      close();
      if (t3) {
        await new Promise((r) => t3.server.close(r));
        t3.close();
      }
    },
  };
}

/** HTTP client tối giản có cookie jar + CSRF token. */
export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
    this.csrf = null;
  }
  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  async req(method, path, body, { headers = {}, csrf = true } = {}) {
    const h = { ...headers };
    if (this.cookies.size) h.cookie = this.cookieHeader();
    if (body !== undefined) h['content-type'] = 'application/json';
    if (csrf && method !== 'GET' && this.csrf && !('x-csrf-token' in h)) h['x-csrf-token'] = this.csrf;
    const res = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/Max-Age=0/.test(c)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const data = await res.json().catch(() => null);
    if (data?.csrfToken) this.csrf = data.csrfToken;
    return { status: res.status, data, headers: res.headers };
  }
  get(p, o) { return this.req('GET', p, undefined, o); }
  post(p, b = {}, o) { return this.req('POST', p, b, o); }
  async init() { await this.get('/api/auth/me'); return this; }
  async login(email, password = PASSWORD) {
    if (!this.csrf) await this.init();
    return this.post('/api/auth/login', { email, password });
  }
  consent(choices, source) { return this.post('/api/mock-cmp/consents', { choices, source }); }
  async state(code) {
    const r = await this.get('/api/mock-cmp/consents');
    return r.data.purposes.find((p) => p.code === code);
  }
}
