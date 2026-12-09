/*
 * 浏览器端的账号和同步：调 /api/auth/*、/api/sync、/api/feedback，把本地存储和服务器上的数据对齐。
 * 不登录一切照常（数据只在这台设备上）；登录后，本地每改一次，过几秒同步到服务器，打开页面时先取一次服务器上的。
 * 用谁的、怎么合并的规则在 lib/sync-shared.ts（有测试）；这个文件只管读写浏览器存储和发请求。
 */
import { readStamps, STAMP_KEY } from './progress-store.ts';
import type { Stamps } from './progress-store.ts';
import { isSyncKey, LOCAL_PREFIX, resolveItem, SYNC_LIMITS } from './sync-shared.ts';
import type { SyncItem } from './sync-shared.ts';

export interface Account {
  id: string;
  name: string;
  /** 打了星号的手机号或邮箱 */
  account: string;
  createdAt: number;
  /** admin = 管理员，能进管理端 */
  role: 'user' | 'admin';
  /** 问答点余额（问 AI 用） */
  points: number;
  /** 买过的最高档位的编号；没买过是空串 */
  plan: string;
}

export interface Device {
  id: string;
  createdAt: number;
  seenAt: number;
  device: string;
  current: boolean;
}

export interface Me {
  user: Account | null;
  sessions: Device[];
}

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<Result<T>> {
  try {
    const res = await fetch(url, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
    const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!res.ok || !data) return { ok: false, status: res.status, message: data?.message || '出错了，稍后再试。' };
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, message: '连不上服务器，检查一下网络。' };
  }
}

/** 调本站的接口（管理端、套餐页也用它） */
export const api = call;

export const fetchMe = (): Promise<Result<Me>> => call<Me>('/api/auth/session');

export interface ExamCountdown {
  examDate: string | null;
  serverNow: number;
  daysLeft: number | null;
}
export const fetchExamCountdown = (): Promise<Result<ExamCountdown>> => call<ExamCountdown>('/api/exam-date');
export const login = (account: string, password: string): Promise<Result<Me>> => call<Me>('/api/auth/session', 'POST', { account, password });
export const register = (account: string, password: string, name: string): Promise<Result<Me>> => call<Me>('/api/auth/account', 'POST', { account, password, name });
export const logout = (): Promise<Result<{ ok: true }>> => call('/api/auth/session', 'DELETE');
export const kickDevice = (id: string): Promise<Result<{ sessions: Device[] }>> => call(`/api/auth/session?id=${encodeURIComponent(id)}`, 'DELETE');
export const rename = (name: string): Promise<Result<Me>> => call<Me>('/api/auth/account', 'PATCH', { name });
export const changePassword = (oldPassword: string, newPassword: string): Promise<Result<Me>> => call<Me>('/api/auth/account', 'PATCH', { oldPassword, newPassword });
export const deleteAccount = (password: string): Promise<Result<{ ok: true }>> => call('/api/auth/account', 'DELETE', { password });
export const sendFeedback = (kind: string, text: string, contact: string, page: string): Promise<Result<{ ok: true }>> => call('/api/feedback', 'POST', { kind, text, contact, page });

/* ---------- 套餐、订单、问答点 ---------- */

export interface PlanInfo {
  id: string;
  name: string;
  /** 价格，单位是分 */
  price: number;
  points: number;
  blurb: string;
  features: string[];
  enabled: boolean;
  sort: number;
}

export interface MyOrder {
  id: string;
  planId: string;
  planName: string;
  price: number;
  points: number;
  status: 'pending' | 'paid' | 'cancelled';
  createdAt: number;
  handledAt: number | null;
}

export interface PointEntry {
  delta: number;
  balance: number;
  reason: string;
  ref: string;
  at: number;
}

export interface Wallet {
  plans: PlanInfo[];
  /** 管理员写的收款说明（怎么付款、付完找谁） */
  payNote: string;
  askCost: number;
  points: number;
  plan: string;
  log: PointEntry[];
}

export const fetchWallet = (): Promise<Result<Wallet>> => call<Wallet>('/api/plans');
export const fetchOrders = (): Promise<Result<{ orders: MyOrder[] }>> => call('/api/orders');
export const placeOrder = (planId: string): Promise<Result<{ order: MyOrder }>> => call('/api/orders', 'POST', { planId });
export const cancelMyOrder = (id: string): Promise<Result<{ ok: true }>> => call(`/api/orders?id=${encodeURIComponent(id)}`, 'DELETE');

/** 「199」「199.5」：把分写成元 */
export const yuan = (cents: number): string => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

/* 会话的 Cookie 脚本读不到，所以在本机另记一个「这台设备登录着」的记号：打开页面时有它才去同步。不含任何凭证 */
const FLAG = 'fakao:account';
export function hasAccountFlag(): boolean {
  try {
    return window.localStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}
export function setAccountFlag(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(FLAG, '1');
    else window.localStorage.removeItem(FLAG);
  } catch {
    /* 记不上就下次打开时不自动同步，进「我的」还能手动同步 */
  }
}

/* ---------- 同步 ---------- */

/** 本地存的值：绝大多数是 JSON；「正在练哪份题库」直接存的是编号这个字符串 */
function decode(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}
const encode = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value));

/** 这台设备上参加同步的每一项，连同最后改动的时间。删掉的项（只剩时间记号）值是 null。没有时间记号的老数据算很早以前改的 */
export function localItems(stamps: Stamps = readStamps()): Map<string, SyncItem> {
  const items = new Map<string, SyncItem>();
  const store = window.localStorage;
  for (let i = 0; i < store.length; i++) {
    const full = store.key(i);
    if (!full || !full.startsWith(LOCAL_PREFIX)) continue;
    const key = full.slice(LOCAL_PREFIX.length);
    if (!isSyncKey(key)) continue;
    const text = store.getItem(full);
    if (text === null || text.length > SYNC_LIMITS.valueBytes) continue;
    items.set(key, { key, value: decode(text), at: stamps[key]?.at ?? 1 });
  }
  for (const [key, mark] of Object.entries(stamps)) if (mark.gone && isSyncKey(key) && !items.has(key)) items.set(key, { key, value: null, at: mark.at });
  return items;
}

export interface SyncResult {
  ok: boolean;
  /** 这台设备上有几项被服务器的数据改了（大于 0 时页面要重新读本地数据） */
  pulled: number;
  pushed: number;
  /** 没登录（或者登录过期了） */
  loggedOut?: boolean;
  message?: string;
}

/* 这台设备上次是和哪个账号对齐的（账号编号，不是凭证）。换了账号，各项「上次对齐的时间」就都不算数了 */
const SYNC_USER = 'fakao:sync-user';

/*
 * 必须登录以后，一台设备上可能先后登录不同的人。规矩：
 *   退出登录：先把没同步的改动存上去，再退出，再清掉这台设备上的学习数据（数据在账号里，下次登录会取回来）。
 *   登录：设备上留着的数据如果是另一个账号的，先清掉，不混进现在这个账号；
 *         没有账号记号的（以前不用登录时留下的、或者注销账号后留下的）算这台设备主人自己的，合进账号。
 */

/** 清掉这台设备上参加同步的学习数据和它们的修改时间记录。外观、设备编号这些不动 */
export function clearLocalData(): void {
  try {
    const store = window.localStorage;
    const drop: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const full = store.key(i);
      if (full && full.startsWith(LOCAL_PREFIX) && isSyncKey(full.slice(LOCAL_PREFIX.length))) drop.push(full);
    }
    for (const key of drop) store.removeItem(key);
    store.removeItem(STAMP_KEY);
    store.removeItem(SYNC_USER);
    window.sessionStorage.removeItem('fakao:exam-run');
  } catch {
    /* 存储用不了时本来也没存下什么 */
  }
}

/** 登录成功后、第一次同步前调：设备上留着的是另一个账号的数据就清掉 */
export function dropOthersData(userId: string): void {
  try {
    const last = window.localStorage.getItem(SYNC_USER);
    if (last && last !== userId) clearLocalData();
  } catch {
    /* 同上 */
  }
}

/** 注销账号以后调：设备上的数据留着，去掉「它是哪个账号的」记号，下次在这台设备登录或注册时合进那个账号 */
export function forgetSyncUser(): void {
  try {
    window.localStorage.removeItem(SYNC_USER);
  } catch {
    /* 同上 */
  }
}

/**
 * 退出登录。先同步；同步没成功就不退（退了会丢掉还没存上去的改动），返回的 message 说明原因；force = 丢掉也要退。
 * 登录已经过期的（服务器不认了）直接清掉本机数据。
 */
export async function signOut(force = false): Promise<Result<{ ok: true }>> {
  const synced = await syncNow();
  if (!synced.ok && !synced.loggedOut && !force) return { ok: false, status: 0, message: '有改动还没同步上去，现在退出会丢掉它们。检查一下网络再试。' };
  if (!synced.loggedOut) {
    const out = await logout();
    if (!out.ok && out.status !== 401 && !force) return out;
  }
  setAccountFlag(false);
  clearLocalData();
  return { ok: true, data: { ok: true } };
}

/**
 * 把这台设备和服务器对齐一次：取回服务器上的，逐项比较（规则在 lib/sync-shared.ts），该写本地的写本地，该发给服务器的发过去。
 * 对齐的这一小会儿里本地又改了的项不动它（不覆盖、也不算已对齐），留给下一次。
 */
export async function syncNow(): Promise<SyncResult> {
  const got = await call<{ user?: string; items: SyncItem[] }>('/api/sync');
  if (!got.ok) {
    if (got.status === 401) setAccountFlag(false);
    return { ok: false, pulled: 0, pushed: 0, loggedOut: got.status === 401, message: got.status === 401 ? '登录过期了，请重新登录。' : got.message };
  }
  let pulled = 0;
  let pushed = 0;
  try {
    const store = window.localStorage;
    const started = readStamps();
    const user = got.data.user ?? '';
    const sameUser = user !== '' && store.getItem(SYNC_USER) === user;
    const baseOf = (key: string): number | undefined => (sameUser ? started[key]?.synced : undefined);
    const local = localItems(started);
    const remote = new Map(got.data.items.map((item) => [item.key, item]));
    /* 这次对齐好的项：键 → 对齐成了哪一份 */
    const settled = new Map<string, SyncItem>();
    const touched = (key: string): boolean => (readStamps()[key]?.at ?? 0) !== (started[key]?.at ?? 0);

    const applyLocal = (item: SyncItem): void => {
      if (touched(item.key)) return;
      const before = local.get(item.key)?.value ?? null;
      /* 学习时长每次用都现读本地的，别的设备记的并进来不用让页面重新读 */
      if (item.key !== 'time' && JSON.stringify(before) !== JSON.stringify(item.value)) pulled++;
      if (item.value === null) store.removeItem(LOCAL_PREFIX + item.key);
      else store.setItem(LOCAL_PREFIX + item.key, encode(item.value));
      settled.set(item.key, item);
    };
    /* 把对齐好的记进时间记录：重新读一遍，途中本地又改过的项保留它新的时间，只记下「对齐到了哪」 */
    const commit = (): void => {
      const fresh = readStamps();
      if (!sameUser) for (const mark of Object.values(fresh)) delete mark.synced;
      for (const [key, item] of settled) {
        if ((fresh[key]?.at ?? 0) !== (started[key]?.at ?? 0)) fresh[key] = { ...fresh[key], synced: item.at };
        else fresh[key] = { at: item.at, synced: item.at, ...(item.value === null ? { gone: true as const } : {}) };
      }
      store.setItem(STAMP_KEY, JSON.stringify(fresh));
      if (user) store.setItem(SYNC_USER, user);
    };

    const push: SyncItem[] = [];
    for (const key of new Set([...local.keys(), ...remote.keys()])) {
      const resolved = resolveItem(local.get(key), remote.get(key), baseOf(key));
      if (!resolved) continue;
      if (resolved.winner === 'same') settled.set(key, remote.get(key) ?? resolved.item);
      if (resolved.winner === 'remote' || resolved.winner === 'merged') applyLocal(resolved.item);
      if (resolved.winner === 'local' || resolved.winner === 'merged') push.push(resolved.item);
    }
    for (let i = 0; i < push.length; i += SYNC_LIMITS.batch) {
      const batch = push.slice(i, i + SYNC_LIMITS.batch);
      const sent = await call<{ newer: SyncItem[]; rejected: number }>('/api/sync', 'PUT', { items: batch });
      if (!sent.ok) {
        commit();
        return { ok: false, pulled, pushed, message: sent.message };
      }
      const newer = new Set(sent.data.newer.map((item) => item.key));
      for (const item of batch) if (!newer.has(item.key)) settled.set(item.key, item);
      /* 发的这会儿另一台设备先存了更新的：这几项这次不算对齐，下一次再比 */
      for (const key of newer) settled.delete(key);
      pushed += batch.length - newer.size;
    }
    commit();
  } catch {
    return { ok: false, pulled, pushed, message: '浏览器的存储写不进去（空间满了，或者开着无痕模式）。' };
  }
  return { ok: true, pulled, pushed };
}
