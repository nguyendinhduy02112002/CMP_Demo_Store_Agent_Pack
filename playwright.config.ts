import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;
const T3_PORT = 3310;
const SHARED = {
  APP_MODE: 'MOCK',
  T3_SERVICE_URL: `http://127.0.0.1:${T3_PORT}`,
  CMP_MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
  T3_DB_PATH: './test-results/e2e-t3.db',
  T3_INGEST_API_KEY: 'e2e-ingest',
  MOCK_T3_API_KEY: 'e2e-t3-cmp',
  MOCK_T3_ANALYTICS_WEBHOOK_SECRET: 'e2e-analytics-secret',
  MOCK_T3_CRM_WEBHOOK_SECRET: 'e2e-crm-secret',
};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'vi-VN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Hai hệ thống riêng: web store (+ mock CMP) và T3, mỗi bên DB riêng, tạo lại mỗi lần chạy. Yêu cầu đã `npm run build`.
  webServer: [
    {
      command: 'node --disable-warning=ExperimentalWarning server/db/reset-cli.js && node --disable-warning=ExperimentalWarning server/index.js',
      url: `http://127.0.0.1:${PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...SHARED, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: './test-results/e2e.db', T3_DB_PATH: './test-results/not-used-by-web.db', SESSION_SECRET: 'e2e-session-secret-0123456789abcdef0123' },
    },
    {
      command: 'node --disable-warning=ExperimentalWarning t3-service/server.js',
      url: `http://127.0.0.1:${T3_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...SHARED, PORT: String(PORT), T3_PORT: String(T3_PORT), T3_DB_PATH: './test-results/e2e-t3.db', T3_RESET_ON_START: '1' },
    },
  ],
});
