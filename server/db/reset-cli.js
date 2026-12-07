// Xóa file DB local và tạo lại schema + seed. Chỉ ảnh hưởng dữ liệu demo local.
import fs from 'node:fs';
import { loadDotEnv, buildConfig } from '../config.js';
import { openDb } from './index.js';
import { seed } from './seed.js';

loadDotEnv();
const config = buildConfig();
// DB web store + mock CMP, và DB riêng của hệ thống T3.
const t3Db = process.env.T3_DB_PATH || './data/t3.db';
for (const base of [config.dbPath, t3Db]) {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = base + suffix;
    if (fs.existsSync(f)) fs.rmSync(f);
  }
}
const db = openDb(config.dbPath);
seed(db);
db.close();
console.log(`Đã tạo lại DB demo tại ${config.dbPath} và xóa DB T3 tại ${t3Db} (T3 tự tạo lại khi khởi động)`);
