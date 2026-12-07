import fs from 'node:fs';
import path from 'node:path';

/** Hệ thống T3 (đối tác xử lý dữ liệu) — cấu hình RIÊNG, không dùng chung code cấu hình với web store. */
export function loadDotEnv(file = '.env') {
  const p = path.resolve(file);
  if (fs.existsSync(p) && typeof process.loadEnvFile === 'function') process.loadEnvFile(p);
}

// Phải khớp giá trị mặc định dev của web/mock CMP. CHỈ dùng trên máy local.
const DEV = {
  T3_INGEST_API_KEY: 'dev-only-t3-ingest-key',
  MOCK_T3_API_KEY: 'dev-only-mock-t3-cmp-key',
  MOCK_T3_ANALYTICS_WEBHOOK_SECRET: 'dev-only-analytics-webhook-secret',
  MOCK_T3_CRM_WEBHOOK_SECRET: 'dev-only-crm-webhook-secret',
};

export function buildT3Config(env = process.env) {
  const mode = String(env.APP_MODE || 'MOCK').trim().toUpperCase();
  if (mode !== 'MOCK' && mode !== 'LIVE') throw new Error(`APP_MODE không hợp lệ: ${mode}`);
  const usingDevDefaults = Object.keys(DEV).some((k) => !env[k]);
  return {
    mode,
    port: Number(env.T3_PORT || 3300),
    host: env.T3_HOST || env.HOST || '127.0.0.1',
    dbPath: env.T3_DB_PATH || './data/t3.db',
    cmpBaseUrl: (env.CMP_MOCK_BASE_URL || `http://127.0.0.1:${env.PORT || 3000}`).replace(/\/$/, ''),
    cmpApiKey: env.MOCK_T3_API_KEY || DEV.MOCK_T3_API_KEY,
    ingestApiKey: env.T3_INGEST_API_KEY || DEV.T3_INGEST_API_KEY,
    webhookSecrets: {
      analytics: env.MOCK_T3_ANALYTICS_WEBHOOK_SECRET || DEV.MOCK_T3_ANALYTICS_WEBHOOK_SECRET,
      crm: env.MOCK_T3_CRM_WEBHOOK_SECRET || DEV.MOCK_T3_CRM_WEBHOOK_SECRET,
    },
    // LIVE: secret của connector CMP thật (Tích hợp hệ thống → Kết nối hạ nguồn), mỗi T3 một connector.
    cmpWebhookSecrets: {
      analytics: env.T3_ANALYTICS_CMP_WEBHOOK_SECRET || '',
      crm: env.T3_CRM_CMP_WEBHOOK_SECRET || '',
    },
    // Connector CMP chưa lọc theo ứng dụng → T3 tự bỏ qua event của ứng dụng khác (để trống = không lọc).
    cmpApplicationId: (env.T3_CMP_APPLICATION_ID || '').trim(),
    webhookDebug: env.T3_WEBHOOK_DEBUG === '1',
    usingDevDefaults,
  };
}

/** Hai tích hợp T3 minh họa hai Reference Mode trong sơ đồ (APP-03, REF-05). */
export const INTEGRATIONS = {
  analytics: { id: 'analytics', name: 'T3 Analytics', reference_mode: 'CMP_REF', purposes: ['ANALYTICS', 'PERSONALIZATION'] },
  crm: { id: 'crm', name: 'T3 CRM / Marketing', reference_mode: 'EXTERNAL_REF', purposes: ['EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING', 'MKT-PERSONAL'] },
};
