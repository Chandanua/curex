import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '../..');

// Tiny .env loader (no dependency). Real environment variables win.
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv(path.join(ROOT, '.env'));
loadEnv(path.join(ROOT, 'server', '.env'));

const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

const demoMode = bool(process.env.DEMO_MODE, true);
const dbFile = process.env.DB_FILE === ':memory:' ? ':memory:' : path.resolve(ROOT, process.env.DB_FILE || 'server/data/trustmed2.db');

export const config = {
  port: num(process.env.PORT, 4000),
  host: process.env.HOST || '0.0.0.0',
  jwtSecret: process.env.JWT_SECRET || 'trustmed-dev-secret-change-me',
  dbFile,
  uploadDir: dbFile === ':memory:' ? path.resolve(ROOT, 'server/data/uploads-test') : path.join(path.dirname(dbFile), 'uploads'),
  samplesDir: path.join(ROOT, 'server', 'samples'),
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-flash-latest',
  demoMode,
  clientDist: path.join(ROOT, 'client', 'dist'),
  datasetFile: path.join(ROOT, 'dataset', 'sample-data.json'),
  stalePriceDays: 90,
  maxUploadMb: num(process.env.MAX_UPLOAD_MB, 12),
  // Dose reminders. Demo mode uses short timers so the missed-dose flow can be shown in minutes.
  timing: {
    missAfterMin: num(process.env.MISS_AFTER_MIN, demoMode ? 3 : 30),
    snoozeMin: num(process.env.SNOOZE_MIN, demoMode ? 1 : 10),
    maxSnooze: num(process.env.MAX_SNOOZE, demoMode ? 2 : 3),
  },
  // A review answered within this many minutes earns the "quick response" credit.
  quickReviewMin: num(process.env.QUICK_REVIEW_MIN, demoMode ? 30 : 240),
  // Doses in a row (patient adherence) that earn the plan's doctor an outcome credit.
  adherenceStreak: num(process.env.ADHERENCE_STREAK, demoMode ? 3 : 14),
  lowStockDays: num(process.env.LOW_STOCK_DAYS, 3),
};
