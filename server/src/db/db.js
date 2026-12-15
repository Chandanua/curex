// Thin synchronous wrapper around sql.js (SQLite compiled to WebAssembly).
// Pure JavaScript: installs on Windows without Visual Studio build tools.
// Changes are flushed to the .db file shortly after each write (open it with DB Browser for SQLite).
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { SCHEMA } from './schema.js';

let db = null;
let file = null;
let dirty = false;
let timer = null;

export async function openDb(dbFile) {
  const SQL = await initSqlJs();
  file = dbFile && dbFile !== ':memory:' ? dbFile : null;
  db = file && fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

function norm(params) {
  const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  if (Array.isArray(params)) return params.map(fix);
  const o = {};
  for (const [k, v] of Object.entries(params || {})) o[/^[:$@]/.test(k) ? k : '$' + k] = fix(v);
  return o;
}

export function all(sql, params = []) {
  if (!db) return []; // database already closed (shutdown)
  const stmt = db.prepare(sql);
  try {
    stmt.bind(norm(params));
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  return all(sql, params)[0];
}

export function run(sql, params = []) {
  if (!db) return { changes: 0 };
  db.run(sql, norm(params));
  const changes = db.getRowsModified();
  markDirty();
  return { changes };
}

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    markDirty();
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function markDirty() {
  dirty = true;
  if (!file || timer) return;
  timer = setTimeout(flush, 400);
}

export function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!file || !dirty || !db) return;
  dirty = false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = db.export(); // note: export() resets pragmas, so re-apply
  db.exec('PRAGMA foreign_keys = ON;');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, Buffer.from(data));
  fs.renameSync(tmp, file);
}

export function closeDb() {
  flush();
  if (db) db.close();
  db = null;
}

export function dbSizeBytes() {
  return file && fs.existsSync(file) ? fs.statSync(file).size : 0;
}

// JSON column helpers
export const toJson = (v) => JSON.stringify(v ?? null);
export function parseJson(v, fallback) {
  if (v == null || v === '') return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
}
