/*
 * 只在服务端用：数据库。用 Node 自带的 SQLite（node:sqlite），一个文件，不用另装数据库。
 * 文件默认在 apps/web/var/fakao.db（var/ 不进版本库），可以用环境变量 FAKAO_DB 改；测试里用 ':memory:'。
 * 账号、会话、同步数据、反馈只经过这个文件和 lib/auth.ts 读写，套餐、订单、问答点、管理端的查询在 lib/billing.ts：以后换成 PostgreSQL，只换这三个文件。
 * 带 'use client' 的组件和它们引用的文件不要导入这个文件。
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SYNC_LIMITS } from './sync-shared.ts';
import type { SyncItem } from './sync-shared.ts';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    account TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    pass TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    agent TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS kv (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, key)
  );
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    contact TEXT NOT NULL,
    page TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    points INTEGER NOT NULL,
    blurb TEXT NOT NULL,
    features TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    sort INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    points INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    handled_at INTEGER,
    handled_by TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
  CREATE INDEX IF NOT EXISTS orders_status ON orders(status, created_at);
  CREATE TABLE IF NOT EXISTS point_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    delta INTEGER NOT NULL,
    balance INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT NOT NULL,
    at INTEGER NOT NULL,
    by_user TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS point_log_user ON point_log(user_id, id);
  CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

/* 老的数据库文件里 users 表没有这几列：补上。role = user / admin；points = 问答点余额；plan = 买过的最高档位的编号（没买过是空）；disabled = 被管理员停用 */
function migrate(db: DatabaseSync): void {
  const cols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name));
  if (!cols.has('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  if (!cols.has('points')) db.exec('ALTER TABLE users ADD COLUMN points INTEGER NOT NULL DEFAULT 0');
  if (!cols.has('plan')) db.exec("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT ''");
  if (!cols.has('disabled')) db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
}

/* 开发时模块会被重新加载：连接挂在全局上，免得每改一次代码多开一个 */
const holder = globalThis as { __fakaoDb?: { file: string; db: DatabaseSync } };

export function dbFile(): string {
  return process.env.FAKAO_DB || path.join(process.cwd(), 'var', 'fakao.db');
}

export function getDb(): DatabaseSync {
  const file = dbFile();
  if (holder.__fakaoDb?.file === file) return holder.__fakaoDb.db;
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  migrate(db);
  holder.__fakaoDb = { file, db };
  return db;
}

/* ---------- 同步数据：每个账号一组「键 → 值」，值是浏览器本地存的那份 JSON ---------- */

/** 这个账号存在服务器上的全部数据 */
export function readSync(userId: string): SyncItem[] {
  const rows = getDb().prepare('SELECT key, value, at FROM kv WHERE user_id = ? ORDER BY key').all(userId) as { key: string; value: string | null; at: number }[];
  return rows.map((r) => ({ key: r.key, value: r.value === null ? null : (JSON.parse(r.value) as unknown), at: r.at }));
}

/**
 * 存一批。每一项只在「不比服务器上的旧」时才写进去；服务器上更新的那几项原样返回，让浏览器拿回去。
 * 键太多（超过上限）时，新增的键不收，返回里的 rejected 写明几项没收。
 */
export function writeSync(userId: string, items: readonly SyncItem[]): { stored: number; rejected: number; newer: SyncItem[] } {
  const db = getDb();
  const find = db.prepare('SELECT value, at FROM kv WHERE user_id = ? AND key = ?');
  const put = db.prepare('INSERT INTO kv (user_id, key, value, at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, at = excluded.at');
  let count = (db.prepare('SELECT COUNT(*) AS n FROM kv WHERE user_id = ?').get(userId) as { n: number }).n;
  const newer: SyncItem[] = [];
  let stored = 0;
  let rejected = 0;
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const old = find.get(userId, item.key) as { value: string | null; at: number } | undefined;
      if (old && old.at > item.at) {
        newer.push({ key: item.key, value: old.value === null ? null : (JSON.parse(old.value) as unknown), at: old.at });
        continue;
      }
      if (!old && count >= SYNC_LIMITS.keys) {
        rejected++;
        continue;
      }
      put.run(userId, item.key, item.value === null ? null : JSON.stringify(item.value), item.at);
      if (!old) count++;
      stored++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { stored, rejected, newer };
}

/* ---------- 反馈 ---------- */

export function addFeedback(entry: { userId: string | null; at: number; kind: string; text: string; contact: string; page: string }): void {
  getDb().prepare('INSERT INTO feedback (user_id, at, kind, text, contact, page) VALUES (?, ?, ?, ?, ?, ?)').run(entry.userId, entry.at, entry.kind, entry.text, entry.contact, entry.page);
}

export function countFeedback(): number {
  return (getDb().prepare('SELECT COUNT(*) AS n FROM feedback').get() as { n: number }).n;
}
