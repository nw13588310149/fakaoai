/*
 * 只在服务端用：套餐、订单、问答点、可配置的参数，和管理端用到的查询。
 *
 * 问答点：每个账号一个余额（users.points）。问 AI 一次扣若干点，新注册送若干点，买套餐送若干点，管理员可以手动加减。
 *   每一次增减都记在 point_log 里（改了多少、改完余额多少、为什么、谁改的），余额和流水在同一个事务里写。
 * 套餐：默认两档（入门、旗舰），价格、送多少点、说明、是否上架都能在管理端改。价格以「分」存，不用小数。
 * 订单：现在没有接在线支付（要商户号）。用户下单后是「待确认」，按管理端配置的收款说明付款；管理员确认收到以后改成「已到账」，这时才给问答点。
 *   订单里记着下单当时的价格和点数，以后改套餐不影响已经下的单。注销账号不删订单和流水（对账要用）。
 * 带 'use client' 的组件不要导入这个文件。
 */
import { randomBytes } from 'node:crypto';
import { getDb } from './db.ts';

export interface Plan {
  id: string;
  name: string;
  /** 价格，单位是分 */
  price: number;
  /** 买了送多少问答点 */
  points: number;
  blurb: string;
  features: string[];
  /** 上架着没有：下架的用户看不到、买不了 */
  enabled: boolean;
  sort: number;
}

export type OrderStatus = 'pending' | 'paid' | 'cancelled';

export interface Order {
  id: string;
  userId: string;
  account: string;
  planId: string;
  planName: string;
  price: number;
  points: number;
  status: OrderStatus;
  createdAt: number;
  handledAt: number | null;
  note: string;
}

export interface Config {
  /** 新注册送多少问答点 */
  signupPoints: number;
  /** 问 AI 一次扣多少点 */
  askCost: number;
  /** 收款说明：用户下单后看到的一段话（怎么付款、付完找谁） */
  payNote: string;
  /** 全国统一法考日期（YYYY-MM-DD），留空表示暂未公布 */
  examDate: string;
}

export const DEFAULT_CONFIG: Config = { signupPoints: 20, askCost: 1, payNote: '', examDate: '2027-09-18' };

const DEFAULT_PLANS: Plan[] = [
  { id: 'starter', name: '入门', price: 19900, points: 2000, blurb: '够一轮复习用', features: ['问答点不过期'], enabled: true, sort: 1 },
  { id: 'flagship', name: '旗舰', price: 49900, points: 6000, blurb: '问得多、想备足的选这个', features: ['问答点不过期'], enabled: true, sort: 2 },
];

export const LIMITS = { price: 10_000_000, points: 10_000_000, name: 20, blurb: 60, feature: 40, features: 8, payNote: 600, pendingOrders: 3, note: 200 };

const newId = (bytes = 9): string => randomBytes(bytes).toString('base64url');
const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max) : '');
const isoDate = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s === '') return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? s : null;
};

/* ---------- 可配置的参数 ---------- */

export function getConfig(): Config {
  const rows = getDb().prepare('SELECT key, value FROM config').all() as { key: string; value: string }[];
  const stored: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      stored[r.key] = JSON.parse(r.value) as unknown;
    } catch {
      /* 坏掉的项用默认值 */
    }
  }
  return {
    signupPoints: int(stored.signupPoints, 0, LIMITS.points) ?? DEFAULT_CONFIG.signupPoints,
    askCost: int(stored.askCost, 0, 1000) ?? DEFAULT_CONFIG.askCost,
    payNote: typeof stored.payNote === 'string' ? stored.payNote : DEFAULT_CONFIG.payNote,
    examDate: isoDate(stored.examDate) ?? DEFAULT_CONFIG.examDate,
  };
}

/** 改配置。只收认识的项，写得不对的返回问题说明；成功返回 null */
export function setConfig(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return '格式不对。';
  const input = raw as Record<string, unknown>;
  const next: Partial<Config> = {};
  if (input.signupPoints !== undefined) {
    const v = int(input.signupPoints, 0, LIMITS.points);
    if (v === null) return '注册赠送的问答点要是 0 或正整数。';
    next.signupPoints = v;
  }
  if (input.askCost !== undefined) {
    const v = int(input.askCost, 0, 1000);
    if (v === null) return '每次提问扣的点数要是 0 到 1000 的整数。';
    next.askCost = v;
  }
  if (input.payNote !== undefined) next.payNote = text(input.payNote, LIMITS.payNote);
  if (input.examDate !== undefined) {
    const v = isoDate(input.examDate);
    if (v === null) return '统一法考日期格式不对，请填 YYYY-MM-DD 或留空。';
    next.examDate = v;
  }
  const put = getDb().prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  for (const [key, value] of Object.entries(next)) put.run(key, JSON.stringify(value));
  return null;
}

/* ---------- 套餐 ---------- */

interface PlanRow {
  id: string;
  name: string;
  price: number;
  points: number;
  blurb: string;
  features: string;
  enabled: number;
  sort: number;
}

function toPlan(row: PlanRow): Plan {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(row.features) as unknown;
    if (Array.isArray(parsed)) features = parsed.filter((f): f is string => typeof f === 'string');
  } catch {
    /* 坏掉就当没有 */
  }
  return { id: row.id, name: row.name, price: row.price, points: row.points, blurb: row.blurb, features, enabled: row.enabled === 1, sort: row.sort };
}

/* 第一次用到时放进默认的两档；以后管理员改成什么就是什么，不再覆盖 */
function seedPlans(now: number): void {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) AS n FROM plans').get() as { n: number }).n > 0) return;
  const put = db.prepare('INSERT INTO plans (id, name, price, points, blurb, features, enabled, sort, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const p of DEFAULT_PLANS) put.run(p.id, p.name, p.price, p.points, p.blurb, JSON.stringify(p.features), p.enabled ? 1 : 0, p.sort, now);
}

/** 套餐列表，按顺序排。all = 连下架的也要（管理端用） */
export function listPlans(all = false, now = Date.now()): Plan[] {
  seedPlans(now);
  const rows = getDb().prepare(`SELECT * FROM plans ${all ? '' : 'WHERE enabled = 1'} ORDER BY sort, price`).all() as unknown as PlanRow[];
  return rows.map(toPlan);
}

/** 改一档套餐（按编号；编号不存在就是新加一档）。写得不对返回问题说明，成功返回改完的套餐 */
export function savePlan(raw: unknown, now: number): Plan | string {
  if (!raw || typeof raw !== 'object') return '格式不对。';
  const input = raw as Record<string, unknown>;
  const id = typeof input.id === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(input.id) ? input.id : null;
  if (!id) return '套餐编号要是小写字母开头的英文、数字或短横线，2 到 24 位。';
  const name = text(input.name, LIMITS.name);
  if (!name) return '套餐要有名字。';
  const price = int(input.price, 0, LIMITS.price);
  if (price === null) return '价格不对（按分算，要是 0 或正整数）。';
  const points = int(input.points, 0, LIMITS.points);
  if (points === null) return '赠送的问答点要是 0 或正整数。';
  const features = (Array.isArray(input.features) ? input.features : [])
    .map((f) => text(f, LIMITS.feature))
    .filter(Boolean)
    .slice(0, LIMITS.features);
  const plan: Plan = { id, name, price, points, blurb: text(input.blurb, LIMITS.blurb), features, enabled: input.enabled !== false, sort: int(input.sort, 0, 999) ?? 99 };
  seedPlans(now);
  getDb()
    .prepare('INSERT INTO plans (id, name, price, points, blurb, features, enabled, sort, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, price = excluded.price, points = excluded.points, blurb = excluded.blurb, features = excluded.features, enabled = excluded.enabled, sort = excluded.sort, updated_at = excluded.updated_at')
    .run(plan.id, plan.name, plan.price, plan.points, plan.blurb, JSON.stringify(plan.features), plan.enabled ? 1 : 0, plan.sort, now);
  return plan;
}

/* ---------- 问答点 ---------- */

/** signup 注册赠送 / order 买套餐 / ask 问 AI 扣的 / refund 没问成退回的 / admin 管理员手动加减 */
export type PointReason = 'signup' | 'order' | 'ask' | 'refund' | 'admin';

/**
 * 给一个账号加或减问答点，记一条流水。返回改完的余额；要减的比余额多（不够扣）或者账号不存在返回 null，什么都不动。
 * 已经在事务里的调用方传 inTx = true。
 */
export function changePoints(userId: string, delta: number, reason: PointReason, ref: string, by: string, now: number, inTx = false): number | null {
  const db = getDb();
  if (!inTx) db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT points FROM users WHERE id = ?').get(userId) as { points: number } | undefined;
    const balance = row ? row.points + delta : -1;
    if (!row || balance < 0) {
      if (!inTx) db.exec('ROLLBACK');
      return null;
    }
    db.prepare('UPDATE users SET points = ? WHERE id = ?').run(balance, userId);
    if (delta !== 0) db.prepare('INSERT INTO point_log (user_id, delta, balance, reason, ref, at, by_user) VALUES (?, ?, ?, ?, ?, ?, ?)').run(userId, delta, balance, reason, ref, now, by);
    if (!inTx) db.exec('COMMIT');
    return balance;
  } catch (e) {
    if (!inTx) db.exec('ROLLBACK');
    throw e;
  }
}

export interface PointEntry {
  delta: number;
  balance: number;
  reason: string;
  ref: string;
  at: number;
}

export function pointLog(userId: string, limit = 30): PointEntry[] {
  return getDb().prepare('SELECT delta, balance, reason, ref, at FROM point_log WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit) as unknown as PointEntry[];
}

/* ---------- 订单 ---------- */

interface OrderRow {
  id: string;
  user_id: string;
  account: string;
  plan_id: string;
  plan_name: string;
  price: number;
  points: number;
  status: string;
  created_at: number;
  handled_at: number | null;
  note: string;
}
const toOrder = (r: OrderRow): Order => ({ id: r.id, userId: r.user_id, account: r.account, planId: r.plan_id, planName: r.plan_name, price: r.price, points: r.points, status: r.status === 'paid' ? 'paid' : r.status === 'cancelled' ? 'cancelled' : 'pending', createdAt: r.created_at, handledAt: r.handled_at, note: r.note });

/** 下单。套餐不存在或下架了返回 'no_plan'；还没处理的单太多返回 'too_many' */
export function createOrder(user: { id: string; account: string }, planId: unknown, now: number): Order | 'no_plan' | 'too_many' {
  const plan = listPlans(false, now).find((p) => p.id === planId);
  if (!plan) return 'no_plan';
  const db = getDb();
  const pending = (db.prepare("SELECT COUNT(*) AS n FROM orders WHERE user_id = ? AND status = 'pending'").get(user.id) as { n: number }).n;
  if (pending >= LIMITS.pendingOrders) return 'too_many';
  /* 订单号：日期加随机数，方便用户付款时报给管理员 */
  const d = new Date(now);
  const id = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${newId(5).replace(/[-_]/g, 'x').toUpperCase()}`;
  db.prepare("INSERT INTO orders (id, user_id, account, plan_id, plan_name, price, points, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)").run(id, user.id, user.account, plan.id, plan.name, plan.price, plan.points, now);
  return { id, userId: user.id, account: user.account, planId: plan.id, planName: plan.name, price: plan.price, points: plan.points, status: 'pending', createdAt: now, handledAt: null, note: '' };
}

export function listOrders(filter: { userId?: string; status?: string; q?: string }, limit: number, offset: number): { total: number; orders: Order[] } {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filter.userId) {
    where.push('user_id = ?');
    args.push(filter.userId);
  }
  if (filter.status === 'pending' || filter.status === 'paid' || filter.status === 'cancelled') {
    where.push('status = ?');
    args.push(filter.status);
  }
  if (filter.q) {
    where.push('(account LIKE ? OR id LIKE ?)');
    args.push(`%${filter.q}%`, `%${filter.q}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM orders ${clause}`).get(...args) as { n: number }).n;
  const rows = db.prepare(`SELECT * FROM orders ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset) as unknown as OrderRow[];
  return { total, orders: rows.map(toOrder) };
}

/**
 * 管理员确认收到款：订单改成已到账，给账号加问答点，记下档位。只有「待确认」的单能确认，所以重复点不会重复加点。
 * 返回改完的订单；订单不存在、不是待确认、账号已经注销了返回原因。
 */
export function confirmOrder(orderId: string, adminId: string, now: number): Order | 'not_found' | 'not_pending' | 'no_user' {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as OrderRow | undefined;
    const fail = (why: 'not_found' | 'not_pending' | 'no_user') => {
      db.exec('ROLLBACK');
      return why;
    };
    if (!row) return fail('not_found');
    if (row.status !== 'pending') return fail('not_pending');
    if (changePoints(row.user_id, row.points, 'order', row.id, adminId, now, true) === null) return fail('no_user');
    db.prepare("UPDATE orders SET status = 'paid', handled_at = ?, handled_by = ? WHERE id = ?").run(now, adminId, orderId);
    /* 档位：记买过的最贵的那一档 */
    const best = db.prepare("SELECT plan_id FROM orders WHERE user_id = ? AND status = 'paid' ORDER BY price DESC LIMIT 1").get(row.user_id) as { plan_id: string } | undefined;
    db.prepare('UPDATE users SET plan = ? WHERE id = ?').run(best?.plan_id ?? row.plan_id, row.user_id);
    db.exec('COMMIT');
    return toOrder({ ...row, status: 'paid', handled_at: now });
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** 取消一个待确认的单。userId 给了就只能取消自己的（用户自己取消）；不给是管理员取消 */
export function cancelOrder(orderId: string, by: string, now: number, userId?: string): boolean {
  const sql = `UPDATE orders SET status = 'cancelled', handled_at = ?, handled_by = ? WHERE id = ? AND status = 'pending'${userId ? ' AND user_id = ?' : ''}`;
  const args = userId ? [now, by, orderId, userId] : [now, by, orderId];
  return Number(getDb().prepare(sql).run(...args).changes) > 0;
}

/* ---------- 管理端的查询 ---------- */

export interface AdminUser {
  id: string;
  account: string;
  name: string;
  role: 'user' | 'admin';
  points: number;
  plan: string;
  disabled: boolean;
  createdAt: number;
  /** 最近一次用是什么时候（没有登录着的设备是 null） */
  seenAt: number | null;
}

export function listUsers(q: string, limit: number, offset: number): { total: number; users: AdminUser[] } {
  const db = getDb();
  const clause = q ? 'WHERE u.account LIKE ? OR u.name LIKE ?' : '';
  const args = q ? [`%${q}%`, `%${q}%`] : [];
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM users u ${clause}`).get(...args) as { n: number }).n;
  const rows = db
    .prepare(`SELECT u.id, u.account, u.name, u.role, u.points, u.plan, u.disabled, u.created_at, (SELECT MAX(seen_at) FROM sessions s WHERE s.user_id = u.id) AS seen_at FROM users u ${clause} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as { id: string; account: string; name: string; role: string; points: number; plan: string; disabled: number; created_at: number; seen_at: number | null }[];
  return { total, users: rows.map((r) => ({ id: r.id, account: r.account, name: r.name, role: r.role === 'admin' ? 'admin' : 'user', points: r.points, plan: r.plan, disabled: r.disabled === 1, createdAt: r.created_at, seenAt: r.seen_at })) };
}

/** 改身份。不让把最后一个管理员降成普通用户（不然就没人能进管理端了）：这种情况返回 false */
export function setRole(userId: string, role: 'user' | 'admin'): boolean {
  const db = getDb();
  if (role === 'user') {
    const others = (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0 AND id <> ?").get(userId) as { n: number }).n;
    if (others === 0) return false;
  }
  return Number(db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId).changes) > 0;
}

/** 停用或恢复一个账号。停用时把它登录着的设备都下线 */
export function setDisabled(userId: string, disabled: boolean): boolean {
  const db = getDb();
  const changed = Number(db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, userId).changes) > 0;
  if (changed && disabled) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return changed;
}

export interface Overview {
  users: number;
  usersToday: number;
  pendingOrders: number;
  paidOrders: number;
  /** 已到账订单的金额合计，单位是分 */
  revenue: number;
  pointsGranted: number;
  pointsUsed: number;
  asksToday: number;
  feedback: number;
}

export function overview(now: number): Overview {
  const db = getDb();
  const one = (sql: string, ...args: (string | number)[]): number => Number((db.prepare(sql).get(...args) as { n: number | null }).n ?? 0);
  const d = new Date(now);
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return {
    users: one('SELECT COUNT(*) AS n FROM users'),
    usersToday: one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', dayStart),
    pendingOrders: one("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'"),
    paidOrders: one("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'"),
    revenue: one("SELECT SUM(price) AS n FROM orders WHERE status = 'paid'"),
    pointsGranted: one("SELECT SUM(delta) AS n FROM point_log WHERE reason IN ('signup', 'order') OR (reason = 'admin' AND delta > 0)"),
    pointsUsed: -one("SELECT SUM(delta) AS n FROM point_log WHERE reason IN ('ask', 'refund')"),
    asksToday: one("SELECT COUNT(*) AS n FROM point_log WHERE reason = 'ask' AND at >= ?", dayStart) - one("SELECT COUNT(*) AS n FROM point_log WHERE reason = 'refund' AND at >= ?", dayStart),
    feedback: one('SELECT COUNT(*) AS n FROM feedback'),
  };
}

export interface FeedbackEntry {
  id: number;
  at: number;
  kind: string;
  text: string;
  contact: string;
  page: string;
  account: string;
}

export function listFeedback(limit: number, offset: number): { total: number; items: FeedbackEntry[] } {
  const db = getDb();
  const total = (db.prepare('SELECT COUNT(*) AS n FROM feedback').get() as { n: number }).n;
  const items = db.prepare("SELECT f.id, f.at, f.kind, f.text, f.contact, f.page, COALESCE(u.account, '') AS account FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT ? OFFSET ?").all(limit, offset) as unknown as FeedbackEntry[];
  return { total, items };
}
