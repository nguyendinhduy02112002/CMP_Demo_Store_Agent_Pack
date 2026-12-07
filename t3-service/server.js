import fs from 'node:fs';
import { loadDotEnv, buildT3Config } from './config.js';
import { createT3App } from './app.js';

loadDotEnv();
const config = buildT3Config();
// Dùng cho E2E: làm mới DB của T3 trước khi mở.
if (process.env.T3_RESET_ON_START === '1' && config.dbPath !== ':memory:') {
  for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(config.dbPath + suffix)) fs.rmSync(config.dbPath + suffix);
}
const { app } = createT3App(config);

const server = app.listen(config.port, config.host, () => {
  console.log('──────────────────────────────────────────────');
  console.log(' Hệ thống T3 (đối tác xử lý dữ liệu) — service riêng');
  console.log(` APP_MODE = ${config.mode}`);
  console.log(` Dashboard: http://${config.host}:${config.port}/`);
  console.log(` Webhook:   http://${config.host}:${config.port}/webhooks/cmp/{analytics|crm}`);
  console.log(` DB:        ${config.dbPath}  ·  CMP: ${config.cmpBaseUrl}`);
  if (config.usingDevDefaults) console.log(' ⚠ Đang dùng khóa/secret mặc định cho dev — chỉ dùng local.');
  console.log('──────────────────────────────────────────────');
});
const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
