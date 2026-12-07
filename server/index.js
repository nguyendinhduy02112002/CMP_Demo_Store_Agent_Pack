import { loadDotEnv, buildConfig } from './config.js';
import { createApp } from './app.js';

loadDotEnv();
const config = buildConfig();
const { app } = createApp(config);

const server = app.listen(config.port, config.host, () => {
  console.log('──────────────────────────────────────────────');
  console.log(` ABC Retail — CMP Demo Store`);
  console.log(` APP_MODE = ${config.mode}${config.mode === 'MOCK' ? ' (mô phỏng, không phải CMP thật)' : ''}`);
  console.log(` API:  http://${config.host}:${config.port}/api/health`);
  console.log(` DB:   ${config.dbPath}`);
  if (config.weakSessionSecret) console.log(' ⚠ SESSION_SECRET yếu/chưa đặt — chỉ dùng cho demo local.');
  if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
    console.log(' ⚠ Đang bind ngoài localhost — chỉ dùng trong mạng tin cậy, không nhập dữ liệu thật.');
  }
  if (config.mode === 'LIVE') {
    const missing = [...config.livePublicKeys, ...config.liveServerKeys].filter((k) => !config.live[k]);
    console.log(` LIVE: thiếu cấu hình: ${missing.length ? missing.join(', ') : 'không'}; contract CMP: CHƯA XÁC MINH → NOT_CONFIGURED/BLOCKED`);
  }
  console.log('──────────────────────────────────────────────');
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
