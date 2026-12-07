import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Nạp .env nếu có (Node >= 20.12 hỗ trợ process.loadEnvFile). Không ghi đè biến đã đặt. */
export function loadDotEnv(file = '.env') {
  const p = path.resolve(file);
  if (fs.existsSync(p) && typeof process.loadEnvFile === 'function') process.loadEnvFile(p);
}

/** Giá trị mặc định cho dev local (web và t3-service phải khớp nhau). KHÔNG dùng ngoài máy local. */
export const DEV_DEFAULTS = {
  T3_INGEST_API_KEY: 'dev-only-t3-ingest-key',
  MOCK_T3_API_KEY: 'dev-only-mock-t3-cmp-key',
  MOCK_T3_ANALYTICS_WEBHOOK_SECRET: 'dev-only-analytics-webhook-secret',
  MOCK_T3_CRM_WEBHOOK_SECRET: 'dev-only-crm-webhook-secret',
};

// Lấy từ mã nhúng CMP: <script src="CMP_SDK_URL" data-api-base="CMP_SDK_API_BASE" data-banner-key="CMP_BANNER_KEY">
const LIVE_PUBLIC_KEYS = ['CMP_SDK_URL', 'CMP_SDK_API_BASE', 'CMP_BANNER_KEY'];
const LIVE_SERVER_KEYS = ['CMP_API_BASE_URL', 'CMP_CLIENT_ID', 'CMP_CLIENT_SECRET', 'CMP_WEBHOOK_SECRET', 'CMP_JWKS_URL'];

export function buildConfig(env = process.env) {
  const rawMode = String(env.APP_MODE || 'MOCK').trim().toUpperCase();
  if (rawMode !== 'MOCK' && rawMode !== 'LIVE') {
    throw new Error(`APP_MODE không hợp lệ: "${rawMode}". Chỉ chấp nhận MOCK hoặc LIVE.`);
  }
  let sessionSecret = env.SESSION_SECRET || '';
  const weakSecret = sessionSecret.length < 32 || sessionSecret.startsWith('change-me');
  if (!sessionSecret) sessionSecret = crypto.randomBytes(32).toString('hex');

  const live = {};
  for (const k of [...LIVE_PUBLIC_KEYS, ...LIVE_SERVER_KEYS]) live[k] = (env[k] || '').trim();

  return {
    mode: rawMode,
    port: Number(env.PORT || 3000),
    host: env.HOST || '127.0.0.1',
    sessionSecret,
    weakSessionSecret: weakSecret,
    dbPath: env.DB_PATH || './data/demo.db',
    // Kết nối tới hệ thống T3 riêng (t3-service). Giá trị mặc định CHỈ dùng cho dev local.
    t3: {
      serviceUrl: env.T3_SERVICE_URL || `http://127.0.0.1:${env.T3_PORT || 3300}`,
      // Customer Backend → T3 (kênh nghiệp vụ giữa các hệ thống của khách hàng, không phải CMP).
      ingestApiKey: env.T3_INGEST_API_KEY || DEV_DEFAULTS.T3_INGEST_API_KEY,
      // MOCK CMP ↔ T3: khóa T3 gọi Binding/Decision API và secret ký webhook theo từng T3.
      cmpApiKey: env.MOCK_T3_API_KEY || DEV_DEFAULTS.MOCK_T3_API_KEY,
      webhookSecrets: {
        analytics: env.MOCK_T3_ANALYTICS_WEBHOOK_SECRET || DEV_DEFAULTS.MOCK_T3_ANALYTICS_WEBHOOK_SECRET,
        crm: env.MOCK_T3_CRM_WEBHOOK_SECRET || DEV_DEFAULTS.MOCK_T3_CRM_WEBHOOK_SECRET,
      },
    },
    live,
    livePublicKeys: LIVE_PUBLIC_KEYS,
    liveServerKeys: LIVE_SERVER_KEYS,
  };
}

/** Chỉ những giá trị an toàn để gửi tới browser. Không bao giờ chứa secret. */
export function publicConfig(config) {
  const out = { mode: config.mode };
  if (config.mode === 'LIVE') {
    out.live = {};
    for (const k of LIVE_PUBLIC_KEYS) out.live[k] = config.live[k] || null;
  }
  return out;
}
