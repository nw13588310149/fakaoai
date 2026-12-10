/*
 * 只在服务端用：账号和登录。
 *   账号：手机号或邮箱，加密码。现在没有短信和邮件验证（没有接第三方），所以不验证号码的归属，也还不能找回密码。
 *   密码：scrypt 加盐后存，库里没有明文。
 *   会话：登录后发一个随机令牌放在 httpOnly 的 Cookie 里，库里只存令牌的哈希；30 天不用就过期。
 * 日志里不记密码和令牌。带 'use client' 的组件不要导入这个文件。
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDb } from './db.ts';

export type Role = 'user' | 'admin';

export interface User {
  id: string;
  account: string;
  name: string;
  createdAt: number;
  role: Role;
  /** 问答点余额 */
  points: number;
  /** 买过的最高档位的编号；没买过是空串 */
  plan: string;
  /** 被管理员停用了：登不上，已经登录的也算没登录 */
  disabled: boolean;
}

/** 浏览器能看到的账号信息 */
export interface PublicUser {
  id: string;
  name: string;
  /** 打了星号的账号 */
  account: string;
  createdAt: number;
  role: Role;
  points: number;
  plan: string;
}

export interface SessionInfo {
  id: string;
  createdAt: number;
  seenAt: number;
  /** 什么设备（从浏览器标识里认出来的一句话） */
  device: string;
  /** 是不是发这次请求的这台设备 */
  current: boolean;
}

export const SESSION_COOKIE = 'fakao_sid';
const DAY = 24 * 60 * 60 * 1000;
export const SESSION_MS = 30 * DAY;
/** 一个账号最多同时登录几台设备：超过了把最久没用的挤掉 */
export const MAX_SESSIONS = 8;

/* ---------- 账号和密码的规矩 ---------- */

const PHONE = /^1[3-9]\d{9}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

/** 账号写法对不对：手机号（11 位）或邮箱。对就返回统一写法（去空格、邮箱转小写），不对返回 null */
export function normalizeAccount(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/[\s-]/g, '');
  if (PHONE.test(text)) return text;
  const lower = raw.trim().toLowerCase();
  return lower.length <= 80 && EMAIL.test(lower) ? lower : null;
}

/** 密码哪里不合规矩；合规矩返回 null */
export function passwordProblem(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length < 8) return '密码至少 8 位。';
  if (raw.length > 72) return '密码最多 72 位。';
  if (!/[a-zA-Z]/.test(raw) || !/\d/.test(raw)) return '密码里要既有字母又有数字。';
  return null;
}

/** 昵称：去掉首尾空格，最多 20 个字；空的返回 null */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20);
  return name || null;
}

/** 给别人看的账号写法：中间打星号 */
export function maskAccount(account: string): string {
  if (PHONE.test(account)) return `${account.slice(0, 3)}****${account.slice(7)}`;
  const [name, domain] = account.split('@');
  return `${name.slice(0, 2)}***@${domain ?? ''}`;
}

/**
 * 注册时没填昵称，给一个看得出是谁的默认昵称：手机号用后 4 位（考生1234），邮箱用 @ 前面的名字（考生zhang，最多 8 个字）。
 * 只留字母、数字、下划线和汉字，取不出来就叫「考生」。
 */
export function defaultName(account: string): string {
  if (PHONE.test(account)) return `考生${account.slice(-4)}`;
  const local = (account.split('@')[0] ?? '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 8);
  return local ? `考生${local}` : '考生';
}

/** 发给浏览器的账号信息：账号打星号，不带密码相关的任何东西 */
export const publicUser = (user: User): PublicUser => ({ id: user.id, name: user.name, account: maskAccount(user.account), createdAt: user.createdAt, role: user.role, points: user.points, plan: user.plan });

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')): { pass: string; salt: string } {
  return { pass: scryptSync(password, salt, 64).toString('hex'), salt };
}

export function checkPassword(password: string, pass: string, salt: string): boolean {
  const got = scryptSync(password, salt, 64);
  const want = Buffer.from(pass, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
const newId = (bytes = 12): string => randomBytes(bytes).toString('base64url');

/** 从浏览器标识里认出「什么系统上的什么浏览器」，认不出就写「未知设备」 */
export function deviceOf(agent: string): string {
  const os = /Windows/.test(agent) ? 'Windows' : /iPhone|iPad/.test(agent) ? 'iPhone / iPad' : /Android/.test(agent) ? '安卓' : /Mac OS X|Macintosh/.test(agent) ? 'Mac' : /Linux/.test(agent) ? 'Linux' : '';
  const browser = /MicroMessenger/.test(agent) ? '微信' : /Edg\//.test(agent) ? 'Edge' : /Chrome\//.test(agent) ? 'Chrome' : /Firefox\//.test(agent) ? 'Firefox' : /Safari\//.test(agent) ? 'Safari' : '';
  return [os, browser].filter(Boolean).join(' · ') || '未知设备';
}

/* ---------- 账号 ---------- */

interface UserRow {
  id: string;
  account: string;
  name: string;
  pass: string;
  salt: string;
  created_at: number;
  role: string;
  points: number;
  plan: string;
  disabled: number;
}
const toUser = (row: UserRow): User => ({ id: row.id, account: row.account, name: row.name, createdAt: row.created_at, role: row.role === 'admin' ? 'admin' : 'user', points: Number(row.points) || 0, plan: row.plan ?? '', disabled: Number(row.disabled) === 1 });

/** 按编号取账号（要最新的问答点余额、身份时用） */
export function userById(id: string): User | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  return row ? toUser(row) : null;
}

/** 注册。账号已经有人用了返回 null */
export function createUser(account: string, password: string, name: string, now: number): User | null {
  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE account = ?').get(account)) return null;
  const { pass, salt } = hashPassword(password);
  const user: User = { id: newId(), account, name, createdAt: now, role: 'user', points: 0, plan: '', disabled: false };
  db.prepare('INSERT INTO users (id, account, name, pass, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(user.id, account, name, pass, salt, now);
  return user;
}

/** 账号和密码对不对。账号不存在时也算一遍哈希，免得从响应快慢看出账号在不在 */
export function verifyLogin(account: string, password: string): User | null {
  const row = getDb().prepare('SELECT * FROM users WHERE account = ?').get(account) as UserRow | undefined;
  if (!row) {
    scryptSync(password, 'no-such-account', 64);
    return null;
  }
  return checkPassword(password, row.pass, row.salt) ? toUser(row) : null;
}

export function passwordMatches(userId: string, password: string): boolean {
  const row = getDb().prepare('SELECT pass, salt FROM users WHERE id = ?').get(userId) as { pass: string; salt: string } | undefined;
  return Boolean(row && checkPassword(password, row.pass, row.salt));
}

export function renameUser(userId: string, name: string): void {
  getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(name, userId);
}

/** 改密码，并把其他设备都下线（keepSessionId 是改密码的这台，留着） */
export function changePassword(userId: string, password: string, keepSessionId: string): void {
  const { pass, salt } = hashPassword(password);
  const db = getDb();
  db.prepare('UPDATE users SET pass = ?, salt = ? WHERE id = ?').run(pass, salt, userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').run(userId, keepSessionId);
}

/** 注销：账号、会话、同步到服务器的数据一起删掉（表之间有级联删除）。浏览器本地的数据不动 */
export function deleteUser(userId: string): void {
  getDb().prepare('DELETE FROM users WHERE id = ?').run(userId);
}

/* ---------- 会话 ---------- */

/** 登录成功后开一个会话，返回要放进 Cookie 的令牌 */
export function createSession(userId: string, agent: string, now: number): { token: string; id: string; expiresAt: number } {
  const db = getDb();
  const token = newId(32);
  const id = newId(9);
  const expiresAt = now + SESSION_MS;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('INSERT INTO sessions (token, id, user_id, created_at, seen_at, expires_at, agent) VALUES (?, ?, ?, ?, ?, ?, ?)').run(hashToken(token), id, userId, now, now, expiresAt, agent.slice(0, 300));
  const extra = db.prepare('SELECT id FROM sessions WHERE user_id = ? ORDER BY seen_at DESC LIMIT -1 OFFSET ?').all(userId, MAX_SESSIONS) as { id: string }[];
  for (const old of extra) db.prepare('DELETE FROM sessions WHERE id = ?').run(old.id);
  return { token, id, expiresAt };
}

/** 这个令牌是谁的。过期或不存在返回 null。每隔一小时顺手把「最近用过」和过期时间往后推 */
export function sessionOf(token: string | undefined, now: number): { user: User; sessionId: string } | null {
  if (!token) return null;
  const db = getDb();
  const row = db.prepare('SELECT s.id AS sid, s.seen_at, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(hashToken(token)) as (UserRow & { sid: string; seen_at: number; expires_at: number }) | undefined;
  if (!row || row.expires_at < now || Number(row.disabled) === 1) return null;
  if (now - row.seen_at > 60 * 60 * 1000) db.prepare('UPDATE sessions SET seen_at = ?, expires_at = ? WHERE id = ?').run(now, now + SESSION_MS, row.sid);
  return { user: toUser(row), sessionId: row.sid };
}

export function listSessions(userId: string, currentId: string, now: number): SessionInfo[] {
  const rows = getDb().prepare('SELECT id, created_at, seen_at, agent FROM sessions WHERE user_id = ? AND expires_at >= ? ORDER BY seen_at DESC').all(userId, now) as { id: string; created_at: number; seen_at: number; agent: string }[];
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, seenAt: r.seen_at, device: deviceOf(r.agent), current: r.id === currentId }));
}

/** 让一台设备下线（只能动自己账号下的）。返回有没有删到 */
export function dropSession(userId: string, sessionId: string): boolean {
  return Number(getDb().prepare('DELETE FROM sessions WHERE user_id = ? AND id = ?').run(userId, sessionId).changes) > 0;
}

/* ---------- 请求和 Cookie ---------- */

/** 从请求的 Cookie 里取出会话令牌 */
export function tokenFrom(request: Request): string | undefined {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === SESSION_COOKIE) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

const isHttps = (request: Request): boolean => (request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '')) === 'https';

/** 发给浏览器的 Set-Cookie：脚本读不到（HttpOnly），跨站请求不带（SameSite=Lax），https 下只走 https */
export function sessionCookie(request: Request, token: string, expiresAt: number, now: number): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor((expiresAt - now) / 1000))}${isHttps(request) ? '; Secure' : ''}`;
}

export function clearCookie(request: Request): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(request) ? '; Secure' : ''}`;
}

/** 会改数据的请求要来自本站：浏览器带了 Origin 就核对它和 Host 是不是同一个地址 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** 这次请求是哪个账号发的；没登录返回 null */
export function userOf(request: Request, now = Date.now()): { user: User; sessionId: string } | null {
  return sessionOf(tokenFrom(request), now);
}

/* ---------- 防止反复试密码 ---------- */

/** 一段时间里最多失败几次：记在内存里，服务重启就清零 */
export function createAttemptLimiter(max: number, windowMs: number) {
  const fails = new Map<string, number[]>();
  const recent = (key: string, now: number): number[] => (fails.get(key) ?? []).filter((at) => now - at < windowMs);
  return {
    /** 还能不能试 */
    allowed(key: string, now: number): boolean {
      return recent(key, now).length < max;
    },
    /** 记一次失败 */
    fail(key: string, now: number): void {
      fails.set(key, [...recent(key, now), now]);
      if (fails.size > 5000) for (const k of [...fails.keys()].slice(0, 1000)) fails.delete(k);
    },
    /** 成功了：清掉这个键的失败记录 */
    reset(key: string): void {
      fails.delete(key);
    },
  };
}
