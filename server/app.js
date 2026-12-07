import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDb } from './db/index.js';
import { seed } from './db/seed.js';
import { createSessionManager, csrfProtection, createLoginLimiter } from './auth/session.js';
import { createEventLog, createSettings } from './cmp/events.js';
import { createMockAdapter } from './cmp/mock-adapter.js';
import { createLiveAdapter } from './cmp/live-adapter.js';
import { createMockT3 } from './cmp/mock-t3.js';
import { createT3Transfer } from './integrations/t3-transfer.js';
import { mockCmpT3Routes } from './routes/mock-cmp-t3.js';
import { authRoutes } from './routes/auth.js';
import { shopRoutes } from './routes/shop.js';
import { cmpRoutes, mockCmpRoutes } from './routes/cmp.js';
import { demoRoutes } from './routes/demo.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp(config, { quiet = false } = {}) {
  const db = openDb(config.dbPath);
  seed(db);
  const events = createEventLog(db, config.mode);
  const settings = createSettings(db);
  const sessions = createSessionManager(db, config);
  sessions.purgeExpired();
  const limiter = createLoginLimiter();

  // MOCK CMP (giả lập CMP SaaS): consent + tích hợp T3 (REF, binding, giao webhook trực tiếp tới t3-service).
  const mockT3 = config.mode === 'MOCK' ? createMockT3({ db, config, events }) : null;
  const adapter = config.mode === 'MOCK' ? createMockAdapter({ db, settings, mockT3 }) : createLiveAdapter({ config });
  // Customer Backend → T3 (dữ liệu nghiệp vụ + REF), luôn qua Decision trước.
  const t3Transfer = createT3Transfer({ config, adapter, events });

  const ctx = { db, config, adapter, sessions, events, settings, mockT3, t3Transfer, limiter };
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (!quiet) {
      const t = Date.now();
      res.on('finish', () => {
        if (req.path.startsWith('/api')) console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - t}ms`);
      });
    }
    next();
  });

  // Theo sơ đồ: CMP gửi Consent Webhook TRỰC TIẾP cho T3 (t3-service) — web store không nhận webhook.
  app.use(express.json({ limit: '50kb' }));
  // API mock CMP dành cho T3 (Binding/Decision) — xác thực bằng API key, không dùng session/CSRF.
  if (config.mode === 'MOCK') app.use('/api/mock-cmp/t3', mockCmpT3Routes(ctx));

  app.use(sessions.middleware);
  app.use('/api', csrfProtection);

  app.get('/api/health', (_req, res) => res.json({ ok: true, mode: config.mode }));
  app.use('/api/auth', authRoutes(ctx));
  app.use('/api', shopRoutes(ctx));
  app.use('/api/cmp', cmpRoutes(ctx));
  if (config.mode === 'MOCK') {
    app.use('/api/mock-cmp', mockCmpRoutes(ctx));
  } else {
    app.use('/api/mock-cmp', (_req, res) => res.status(404).json({ error: 'MOCK_DISABLED', message: 'APP_MODE=LIVE: API mock bị tắt. Không fallback.' }));
  }
  app.use('/api/demo', demoRoutes(ctx));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

  // Production: phục vụ dist + SPA fallback.
  const dist = path.join(root, 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    const originOf = (u) => { try { return u ? ' ' + new URL(u).origin : ''; } catch { return ''; } };
    const live = config.mode === 'LIVE';
    // LIVE: cho phép tải SDK CMP (script-src) và SDK gọi API CMP (connect-src: GetConfiguration/SubmitConsent).
    const csp = ["default-src 'self'", "img-src 'self' data:", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
      "connect-src 'self'" + (live ? originOf(config.live.CMP_SDK_API_BASE) : ''), "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'",
      "script-src 'self'" + (live ? originOf(config.live.CMP_SDK_URL) : '')];
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.set('Content-Security-Policy', csp.join('; '));
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'BAD_JSON', message: 'JSON không hợp lệ.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
    console.error('Lỗi server:', err?.message);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  });

  return { app, ctx, close: () => { mockT3?.stop(); db.close(); } };
}
