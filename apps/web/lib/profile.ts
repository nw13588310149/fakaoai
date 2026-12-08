/*
 * 学习档案：经验值、等级、连续天数、每天的数据、成就。跨题库，存在这台设备的浏览器里，登录后会同步到账号。
 * 这些是激励，不是刷题规则：考点算不算掌握只由 @fakao/core 定，这里不改变出题和过关。
 * 计算都是纯函数，有测试；最下面是读写本地存储。
 */
import { readLocal, writeLocal } from './progress-store.ts';

export interface DayStat {
  xp: number;
  answered: number;
  correct: number;
  mastered: number;
  runs: number;
}

export interface Totals {
  answered: number;
  /** 确定地答对（蒙对不算） */
  correct: number;
  mastered: number;
  /** 抽查通过的次数 */
  rechecks: number;
  /** 清零了几轮 */
  rounds: number;
  /** 一道没错、没蒙的局数 */
  perfectRuns: number;
  imports: number;
  reports: number;
}

export interface Profile {
  v: 1;
  xp: number;
  /** 本地日期（YYYY-MM-DD）→ 那天的数据 */
  days: Record<string, DayStat>;
  /** 成就编号 → 哪天拿到的 */
  badges: Record<string, string>;
  bestCombo: number;
  totals: Totals;
}

export const emptyProfile = (): Profile => ({
  v: 1,
  xp: 0,
  days: {},
  badges: {},
  bestCombo: 0,
  totals: { answered: 0, correct: 0, mastered: 0, rechecks: 0, rounds: 0, perfectRuns: 0, imports: 0, reports: 0 },
});

const pad = (n: number): string => String(n).padStart(2, '0');
/** 某个时刻算哪一天（按设备的本地时区） */
export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const shiftDay = (now: number, days: number): number => {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return d.getTime();
};

/* ---------- 经验值 ---------- */

export const XP = { right: 10, guessed: 3, wrong: 2, mastered: 20, recheck: 15, cleared: 50, comboStep: 2, comboFrom: 3, comboCap: 10 };

export interface Gain {
  xp: number;
  /** 这次经验值是怎么来的，给界面逐项显示 */
  parts: { label: string; xp: number }[];
}

export interface AnswerOutcome {
  correct: boolean;
  guessed: boolean;
  /** 这一题让一个考点出局了 */
  mastered: boolean;
  /** 抽查通过了 */
  recheckOk: boolean;
  /** 这一轮清零了 */
  cleared: boolean;
  /** 算上这一题，连续确定地答对了几题（答错或蒙就归零） */
  combo: number;
}

/** 答一道题拿多少经验值。答错也给一点：错了当场看懂，比蒙对更值 */
export function gainFor(o: AnswerOutcome): Gain {
  const parts: Gain['parts'] = [];
  if (o.correct && !o.guessed) {
    parts.push({ label: '答对', xp: XP.right });
    if (o.combo >= XP.comboFrom) parts.push({ label: `连对 ${o.combo} 题`, xp: Math.min((o.combo - XP.comboFrom + 1) * XP.comboStep, XP.comboCap) });
  } else if (o.correct) {
    parts.push({ label: '蒙对', xp: XP.guessed });
  } else {
    parts.push({ label: '看懂错题', xp: XP.wrong });
  }
  if (o.mastered) parts.push({ label: '消灭考点', xp: XP.mastered });
  if (o.recheckOk) parts.push({ label: '抽查通过', xp: XP.recheck });
  if (o.cleared) parts.push({ label: '这一轮清零', xp: XP.cleared });
  return { xp: parts.reduce((n, p) => n + p.xp, 0), parts };
}

/** 连对数怎么变：确定地答对加一，答错或者蒙的归零 */
export const nextCombo = (combo: number, correct: boolean, guessed: boolean): number => (correct && !guessed ? combo + 1 : 0);

/* ---------- 等级 ---------- */

const LEVEL_FLOORS = [0, 60, 160, 320, 560, 900, 1400, 2100, 3000, 4200];
const LEVEL_TITLES = ['预备考生', '入门考生', '法条熟手', '考点猎手', '清零好手', '案例高手', '准法律人', '稳过选手', '高分选手', '法考大师'];
const LEVEL_STEP = 1500;

export interface Level {
  level: number;
  title: string;
  /** 这一级从多少经验值开始、到多少升下一级 */
  floor: number;
  next: number;
  /** 这一级走了多少（0 到 1） */
  progress: number;
}

export function levelOf(xp: number): Level {
  const value = Math.max(0, Math.floor(xp));
  let index = LEVEL_FLOORS.findLastIndex((floor) => value >= floor);
  let floor = LEVEL_FLOORS[index];
  let next = LEVEL_FLOORS[index + 1] ?? floor + LEVEL_STEP;
  /* 最高的称号以后，每 1500 经验值再升一级，称号不变 */
  while (value >= next) {
    index++;
    floor = next;
    next = floor + LEVEL_STEP;
  }
  return { level: index + 1, title: LEVEL_TITLES[Math.min(index, LEVEL_TITLES.length - 1)], floor, next, progress: (value - floor) / (next - floor) };
}

/* ---------- 连续天数和日历 ---------- */

const active = (stat: DayStat | undefined): boolean => Boolean(stat && stat.answered > 0);

/** 连续学了几天。今天还没学时，到昨天为止的连续天数还算数（今天学了就接上，过了今天才断） */
export function streakOf(days: Profile['days'], now: number): { count: number; doneToday: boolean } {
  const doneToday = active(days[dayKey(now)]);
  let count = 0;
  for (let back = doneToday ? 0 : 1; back < 3660; back++) {
    if (!active(days[dayKey(shiftDay(now, -back))])) break;
    count++;
  }
  return { count, doneToday };
}

/** 最近 n 天（含今天，旧的在前）每天的数据，给日历用 */
export function recentDays(days: Profile['days'], now: number, n: number): { key: string; date: number; weekday: number; stat: DayStat | null; today: boolean }[] {
  return Array.from({ length: n }, (_, i) => {
    const at = shiftDay(now, i - n + 1);
    const key = dayKey(at);
    const d = new Date(at);
    return { key, date: d.getDate(), weekday: d.getDay(), stat: days[key] ?? null, today: i === n - 1 };
  });
}

export const todayStat = (profile: Profile, now: number): DayStat => profile.days[dayKey(now)] ?? { xp: 0, answered: 0, correct: 0, mastered: 0, runs: 0 };

/** 考试还有几天（当天是 0，过了是负数）；日期写得不对返回 null */
export function daysToExam(examDate: string | null, now: number): number | null {
  const m = examDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate) : null;
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const d = new Date(now);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((target - today) / 86_400_000);
}

/* ---------- 记账 ---------- */

function bumpDay(profile: Profile, now: number, change: Partial<DayStat>): Profile['days'] {
  const key = dayKey(now);
  const old = profile.days[key] ?? { xp: 0, answered: 0, correct: 0, mastered: 0, runs: 0 };
  const next: DayStat = {
    xp: old.xp + (change.xp ?? 0),
    answered: old.answered + (change.answered ?? 0),
    correct: old.correct + (change.correct ?? 0),
    mastered: old.mastered + (change.mastered ?? 0),
    runs: old.runs + (change.runs ?? 0),
  };
  /* 只留最近 400 天，免得越存越大 */
  const keys = Object.keys(profile.days).filter((k) => k !== key).sort().slice(-399);
  return { ...Object.fromEntries(keys.map((k) => [k, profile.days[k]])), [key]: next };
}

/** 答完一道题：记经验值、当天的数据、累计数 */
export function applyAnswer(profile: Profile, o: AnswerOutcome, gain: Gain, now: number): Profile {
  const confident = o.correct && !o.guessed;
  return {
    ...profile,
    xp: profile.xp + gain.xp,
    days: bumpDay(profile, now, { xp: gain.xp, answered: 1, correct: confident ? 1 : 0, mastered: o.mastered ? 1 : 0 }),
    bestCombo: Math.max(profile.bestCombo, o.combo),
    totals: {
      ...profile.totals,
      answered: profile.totals.answered + 1,
      correct: profile.totals.correct + (confident ? 1 : 0),
      mastered: profile.totals.mastered + (o.mastered ? 1 : 0),
      rechecks: profile.totals.rechecks + (o.recheckOk ? 1 : 0),
      rounds: profile.totals.rounds + (o.cleared ? 1 : 0),
    },
  };
}

/** 一局结束：记一局；perfect = 至少 3 道、全部确定地答对 */
export function applyRunEnd(profile: Profile, perfect: boolean, now: number): Profile {
  return { ...profile, days: bumpDay(profile, now, { runs: 1 }), totals: { ...profile.totals, perfectRuns: profile.totals.perfectRuns + (perfect ? 1 : 0) } };
}

export const applyCount = (profile: Profile, what: 'imports' | 'reports'): Profile => ({ ...profile, totals: { ...profile.totals, [what]: profile.totals[what] + 1 } });

/* ---------- 成就 ---------- */

export interface Badge {
  id: string;
  title: string;
  /** 怎么拿到 */
  how: string;
  icon: 'star' | 'flame' | 'bolt' | 'trophy' | 'target' | 'shield' | 'flag' | 'upload';
  test: (profile: Profile, streak: number) => boolean;
}

export const BADGES: Badge[] = [
  { id: 'kp-1', title: '首战告捷', how: '消灭第 1 个考点', icon: 'star', test: (p) => p.totals.mastered >= 1 },
  { id: 'kp-10', title: '考点猎手', how: '累计消灭 10 个考点', icon: 'star', test: (p) => p.totals.mastered >= 10 },
  { id: 'kp-50', title: '横扫千军', how: '累计消灭 50 个考点', icon: 'star', test: (p) => p.totals.mastered >= 50 },
  { id: 'combo-5', title: '手感来了', how: '连续确定地答对 5 题', icon: 'bolt', test: (p) => p.bestCombo >= 5 },
  { id: 'combo-10', title: '势不可挡', how: '连续确定地答对 10 题', icon: 'bolt', test: (p) => p.bestCombo >= 10 },
  { id: 'perfect', title: '完美一局', how: '一局里每道都确定地答对', icon: 'target', test: (p) => p.totals.perfectRuns >= 1 },
  { id: 'clear-1', title: '清零', how: '把一轮的考点全部消灭', icon: 'trophy', test: (p) => p.totals.rounds >= 1 },
  { id: 'recheck-5', title: '真的记住了', how: '隔天抽查通过 5 次', icon: 'shield', test: (p) => p.totals.rechecks >= 5 },
  { id: 'streak-3', title: '三天不断', how: '连续学习 3 天', icon: 'flame', test: (_, s) => s >= 3 },
  { id: 'streak-7', title: '一周不断', how: '连续学习 7 天', icon: 'flame', test: (_, s) => s >= 7 },
  { id: 'streak-30', title: '月度铁人', how: '连续学习 30 天', icon: 'flame', test: (_, s) => s >= 30 },
  { id: 'xp-500', title: '渐入佳境', how: '累计 500 经验值', icon: 'bolt', test: (p) => p.xp >= 500 },
  { id: 'importer', title: '自带干粮', how: '用自己的资料生成一份题库', icon: 'upload', test: (p) => p.totals.imports >= 1 },
  { id: 'reporter', title: '火眼金睛', how: '给一道题报错', icon: 'flag', test: (p) => p.totals.reports >= 1 },
];

/** 发成就：返回记上新成就的档案，和这次新拿到的那几个 */
export function awardBadges(profile: Profile, now: number): { profile: Profile; fresh: Badge[] } {
  const streak = streakOf(profile.days, now).count;
  const fresh = BADGES.filter((b) => !profile.badges[b.id] && b.test(profile, streak));
  if (!fresh.length) return { profile, fresh };
  const today = dayKey(now);
  return { profile: { ...profile, badges: { ...profile.badges, ...Object.fromEntries(fresh.map((b) => [b.id, today])) } }, fresh };
}

/* ---------- 读写 ---------- */

const KEY = 'fakao:profile';
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** 检查档案的形状（来自本地存储或者备份）。坏掉的部分用空值，整个不对就给一份新的 */
export function parseProfile(raw: unknown): Profile {
  const base = emptyProfile();
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return base;
  const data = raw as Partial<Profile>;
  const days: Profile['days'] = {};
  for (const [key, stat] of Object.entries(data.days && typeof data.days === 'object' ? data.days : {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !stat || typeof stat !== 'object') continue;
    days[key] = { xp: num(stat.xp), answered: num(stat.answered), correct: num(stat.correct), mastered: num(stat.mastered), runs: num(stat.runs) };
  }
  const badges: Profile['badges'] = {};
  for (const [id, when] of Object.entries(data.badges && typeof data.badges === 'object' ? data.badges : {})) {
    if (BADGES.some((b) => b.id === id) && typeof when === 'string') badges[id] = when;
  }
  const totals = (data.totals && typeof data.totals === 'object' ? data.totals : {}) as Partial<Totals>;
  return {
    v: 1,
    xp: num(data.xp),
    days,
    badges,
    bestCombo: num(data.bestCombo),
    totals: Object.fromEntries(Object.keys(base.totals).map((k) => [k, num(totals[k as keyof Totals])])) as unknown as Totals,
  };
}

export const loadProfile = (): Profile => parseProfile(readLocal(KEY));
export const saveProfile = (profile: Profile): void => {
  writeLocal(KEY, profile);
};
