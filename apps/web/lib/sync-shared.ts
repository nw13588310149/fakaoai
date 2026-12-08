/*
 * 同步：浏览器和服务端都要用的部分（哪些数据同步、大小上限、两边不一致时用谁的）。纯函数，有测试。
 *
 * 做法：数据还是先存浏览器本地（不登录也能用）。登录后，本地每一项（设置、学习档案、某份题库的进度……）对应服务器上的一项，
 * 每项带一个「最后修改时间」。每台设备还记着每一项「上次和服务器对齐时的修改时间」（base），用它分辨两种情况：
 *   1. 上次对齐以后只有一边改过：用改过的那边（也就是谁新用谁）。
 *   2. 两边都改过，或者这台设备从没和这个账号对齐过（第一次登录）：不能简单地谁新用谁——新设备上刚做了两道题再登录，
 *      会把账号里几个月的进度盖掉。这时按数据的种类处理：收藏、笔记两边并起来；进度用学得多的那份；学习档案用经验多的那份；
 *      其余（设置、正在练哪份题库、自己导入的题库）谁新用谁。
 * 错题本、考试记录、学习时长不管哪种情况都两边并起来（它们只增不减，并起来不会错）。
 * 局限：两台设备各自离线做同一份题库，对齐时进度只能留学得多的那份，另一份这段时间的进度会丢（错题、考试记录、时长不丢）。
 */

export const SYNC_LIMITS = {
  /** 一个账号最多多少项 */
  keys: 300,
  /** 一项最大多少字节（自己导入的题库最大，几百 KB） */
  valueBytes: 2_000_000,
  /** 一次请求最多带多少项 */
  batch: 100,
};

/** 本地存储的键都以它开头；同步键是去掉它以后的部分 */
export const LOCAL_PREFIX = 'fakao:';

/* 参加同步的项。外观（theme）是每台设备自己的偏好，不同步 */
const SINGLE = new Set(['settings', 'profile', 'active', 'decks', 'time', 'exams', 'favlaw']);
const PER_DECK = /^(progress|wrong|fav|notes|deck):[^\s]{1,80}$/;

export const isSyncKey = (key: string): boolean => SINGLE.has(key) || PER_DECK.test(key);

export interface SyncItem {
  key: string;
  /** null = 这一项被删掉了（比如删了一份自己的题库、清空了进度） */
  value: unknown;
  /** 最后修改时间（毫秒） */
  at: number;
}

/** 检查浏览器发来的一批：不认识的键、太大的值、时间不对的都丢掉；整个形状不对返回 null */
export function parseSyncItems(raw: unknown, now: number): SyncItem[] | null {
  if (!Array.isArray(raw) || raw.length > SYNC_LIMITS.batch) return null;
  const out: SyncItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { key, value, at } = entry as Partial<SyncItem>;
    if (typeof key !== 'string' || !isSyncKey(key) || seen.has(key)) continue;
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) continue;
    if (value === undefined) continue;
    if (value !== null && JSON.stringify(value).length > SYNC_LIMITS.valueBytes) continue;
    seen.add(key);
    /* 设备的钟拨快了也不让它拿「未来的时间」压住别的设备：最多算到现在 */
    out.push({ key, value: value ?? null, at: Math.min(Math.floor(at), now) });
  }
  return out;
}

/* ---------- 各种数据怎么并 ---------- */

interface WrongLike {
  q: string;
  at: number;
  times: number;
  fixedAt?: number;
}
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isWrongList = (value: unknown): value is WrongLike[] => Array.isArray(value) && value.every((e) => isObject(e) && typeof e.q === 'string' && typeof e.at === 'number');

/** 两本错题本并起来：同一道题留最近答错的那条，错的次数取大的；按最近答错的时间从新到旧排，最多留 200 条 */
export function mergeWrong<T extends WrongLike>(a: readonly T[], b: readonly T[]): T[] {
  const byQ = new Map<string, T>();
  for (const e of [...a, ...b]) {
    const old = byQ.get(e.q);
    if (!old) byQ.set(e.q, e);
    else {
      const newer = e.at > old.at || (e.at === old.at && (e.fixedAt ?? 0) > (old.fixedAt ?? 0)) ? e : old;
      byQ.set(e.q, { ...newer, times: Math.max(e.times || 1, old.times || 1) });
    }
  }
  return [...byQ.values()].sort((x, y) => y.at - x.at).slice(0, 200);
}

interface Dated {
  at: number;
  id?: string;
  q?: string;
}
const idOf = (e: Dated): string => e.id ?? e.q ?? '';
const isDatedList = (value: unknown): value is Dated[] => Array.isArray(value) && value.every((e) => isObject(e) && typeof e.at === 'number' && (typeof e.id === 'string' || typeof e.q === 'string'));

/** 两个列表并起来（收藏、笔记、考试记录：每条有 id 或题号 q，还有时间 at）：同一条留新的，从新到旧排，最多留 cap 条 */
export function unionList<T extends Dated>(a: readonly T[], b: readonly T[], cap = 1000): T[] {
  const byId = new Map<string, T>();
  for (const e of [...a, ...b]) {
    const old = byId.get(idOf(e));
    if (!old || e.at > old.at) byId.set(idOf(e), e);
  }
  return [...byId.values()].sort((x, y) => y.at - x.at).slice(0, cap);
}

/** 学习时长：哪天 → 哪台设备 → 毫秒。每台设备只改自己那一格，所以每格取大的就是两边并起来 */
export type TimeLog = Record<string, Record<string, number>>;
const isTimeLog = (value: unknown): value is TimeLog => isObject(value) && Object.values(value).every((day) => isObject(day) && Object.values(day).every((ms) => typeof ms === 'number'));
export function mergeTime(a: TimeLog, b: TimeLog): TimeLog {
  const out: TimeLog = {};
  for (const day of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    out[day] = {};
    for (const device of [...new Set([...Object.keys(a[day] ?? {}), ...Object.keys(b[day] ?? {})])].sort()) out[day][device] = Math.max(a[day]?.[device] ?? 0, b[day]?.[device] ?? 0);
  }
  return out;
}

/* 不管哪种情况都并的：只增不减的数据 */
function alwaysMerge(key: string, a: unknown, b: unknown): unknown {
  if (key.startsWith('wrong:') && isWrongList(a) && isWrongList(b)) return mergeWrong(a, b);
  if (key === 'exams' && isDatedList(a) && isDatedList(b)) return unionList(a, b, 30);
  if (key === 'time' && isTimeLog(a) && isTimeLog(b)) return mergeTime(a, b);
  return undefined;
}

/** 一份进度学了多少：第几轮、这一轮答了多少题。看不懂的算 -1 */
export function progressWeight(value: unknown): number {
  const round = isObject(value) && isObject(value.round) ? value.round : null;
  if (!round) return -1;
  const n = typeof round.round === 'number' ? round.round : 0;
  const answered = typeof round.answered === 'number' ? round.answered : 0;
  return n * 1_000_000 + answered;
}
const xpOf = (value: unknown): number => (isObject(value) && typeof value.xp === 'number' ? value.xp : -1);

/* 两边都改过时：返回并出来的值；返回 'local' / 'remote' 表示整份用哪边的；返回 undefined 表示没有专门的规则（谁新用谁） */
function conflictMerge(local: SyncItem, remote: SyncItem): { value: unknown } | 'local' | 'remote' | undefined {
  const { key } = local;
  const a = local.value;
  const b = remote.value;
  if ((key.startsWith('fav:') || key.startsWith('notes:') || key === 'favlaw') && isDatedList(a) && isDatedList(b)) return { value: unionList(a, b) };
  if (key.startsWith('progress:')) {
    const [wa, wb] = [progressWeight(a), progressWeight(b)];
    if (wa !== wb) return wa > wb ? 'local' : 'remote';
  }
  if (key === 'profile') {
    const [xa, xb] = [xpOf(a), xpOf(b)];
    if (xa !== xb) return xa > xb ? 'local' : 'remote';
  }
  return undefined;
}

export interface Resolved {
  /** local 用本地的，要发给服务器 / remote 用服务器的，要写到本地 / merged 并起来了，两边都要写 / same 一样，不用动 */
  winner: 'local' | 'remote' | 'merged' | 'same';
  item: SyncItem;
}

/**
 * 同一项在本地和服务器上各有一份时用谁的。只有一边有，就用有的那边。
 * base = 这台设备上次和服务器对齐这一项时，这一项的修改时间；从没对齐过（第一次登录、换了账号）不传。
 * 返回的 item.at 可能比两边都大（并起来的、或者用了旧的那份时），这样发给服务器时不会被当成旧数据拒掉。
 */
export function resolveItem(local: SyncItem | undefined, remote: SyncItem | undefined, base?: number): Resolved | null {
  if (!local && !remote) return null;
  if (!remote) return { winner: 'local', item: local as SyncItem };
  if (!local) return { winner: 'remote', item: remote };
  /* 内容一样就不用动，不管两边记的时间差多少 */
  if (JSON.stringify(local.value) === JSON.stringify(remote.value)) return { winner: 'same', item: local.at >= remote.at ? local : remote };
  const later = Math.max(local.at, remote.at) + 1;

  const always = alwaysMerge(local.key, local.value, remote.value);
  if (always !== undefined) return { winner: 'merged', item: { key: local.key, value: always, at: later } };

  const useLocal: Resolved = { winner: 'local', item: { ...local, at: Math.max(local.at, remote.at + 1) } };
  const useRemote: Resolved = { winner: 'remote', item: remote };
  const localChanged = base === undefined || local.at !== base;
  const remoteChanged = base === undefined || remote.at !== base;
  /* 只有一边改过：用改过的那边（不比时间，设备的钟慢了也不会丢改动） */
  if (localChanged && !remoteChanged) return useLocal;
  if (remoteChanged && !localChanged) return useRemote;
  if (localChanged && remoteChanged) {
    const merged = conflictMerge(local, remote);
    if (merged === 'local') return useLocal;
    if (merged === 'remote') return useRemote;
    if (merged) return { winner: 'merged', item: { key: local.key, value: merged.value, at: later } };
  }
  return local.at >= remote.at ? useLocal : useRemote;
}
