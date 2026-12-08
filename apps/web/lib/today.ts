/*
 * 「今日」「错题」「我的」这几页要用的纯计算：今天的任务、推荐练哪个考点、学习计划、图表的数据、错题怎么归类。
 * 不碰浏览器，也不含刷题规则（规则全在 @fakao/core）：这里只把引擎和学习档案里已有的数翻译成界面要显示的东西，
 * 不编造数据。函数都有测试（test/v1.test.ts）。
 */
import type { RoundState } from '@fakao/core';
import type { ContentDeck, ContentKp } from '@fakao/content';
import type { JourneyNode } from './journey.ts';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from './library.ts';
import { dayKey } from './profile.ts';
import type { Profile } from './profile.ts';
import type { WrongEntry } from './wrong-book.ts';

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (at: number): number => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** 首页的问候：按时段换说法，深夜不催人学习 */
export function greeting(now: number): string {
  const h = new Date(now).getHours();
  if (h < 5) return '夜深了，注意休息';
  if (h < 11) return '早上好，开始今天的练习吧';
  if (h < 13) return '中午好，抽空练一组';
  if (h < 18) return '下午好，继续学习吧';
  return '晚上好，继续学习吧';
}

/** 做这么多道题大概要几分钟（按一道不到一分钟估，只用来给个预期） */
export const minutesFor = (questions: number): number => Math.max(3, Math.round(questions * 0.9));

export const percent = (done: number, total: number): number => (total > 0 ? Math.round((Math.min(done, total) / total) * 100) : 0);

/** 计时器上的字：「03:25」 */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/** 用时的说法：「32 秒」「1 分 05 秒」 */
export function durationText(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${String(s % 60).padStart(2, '0')} 秒`;
}

/** 多久以前：今天、昨天、N 天前，再久就写日期 */
export function agoText(at: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 7) return `${days} 天前`;
  const d = new Date(at);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/** 一个考点算在哪个科目（或档位）下：和 lib/journey.ts 分站的规则一致 */
export function stageTitleOf(deck: ContentDeck, kp: ContentKp): string {
  if (deck.kps.some((k) => k.group)) return kp.group ?? '其他';
  return `${deck.tiers.find((t) => t.id === kp.tier)?.label ?? kp.tier}档`;
}

/* ---------- 今天的任务 ---------- */

export interface TodayTask {
  id: 'practice' | 'recheck' | 'wrong' | 'goal';
  title: string;
  /** 做到哪了：「3 / 8 题」 */
  detail: string;
  done: boolean;
}

export interface TodayInput {
  /** 今天答了几道 */
  answered: number;
  sessionSize: number;
  /** 现在有几个考点到期该抽查 */
  due: number;
  /** 错题本里还没订正的、今天订正了的 */
  openWrong: number;
  fixedToday: number;
  /** 今天拿的经验值、每日目标 */
  xp: number;
  goal: number;
}

/** 一天最多订正几道错题算完成任务（错题多的时候不要求一天清完） */
export const WRONG_PER_DAY = 5;

/**
 * 今天的任务。练习和每日目标天天有；抽查只在有考点到期时出现，订正只在有错题（或者今天订正过）时出现。
 * 每一项都能从已有的数据算出来，不安排算不出完成与否的任务。
 */
export function todayTasks(i: TodayInput): TodayTask[] {
  const tasks: TodayTask[] = [{ id: 'practice', title: '完成一组练习', detail: `${Math.min(i.answered, i.sessionSize)} / ${i.sessionSize} 题`, done: i.answered >= i.sessionSize }];
  if (i.due > 0) tasks.push({ id: 'recheck', title: '抽查到期的考点', detail: `${i.due} 个待抽查`, done: false });
  if (i.openWrong > 0 || i.fixedToday > 0) {
    const target = Math.min(i.openWrong + i.fixedToday, WRONG_PER_DAY);
    tasks.push({ id: 'wrong', title: '订正错题', detail: `${Math.min(i.fixedToday, target)} / ${target} 道`, done: i.openWrong === 0 || i.fixedToday >= target });
  }
  tasks.push({ id: 'goal', title: '达成今日目标', detail: `${Math.min(i.xp, i.goal)} / ${i.goal} 经验`, done: i.xp >= i.goal });
  return tasks;
}

/* ---------- 推荐练哪个考点 ---------- */

/** weak 错过还没掌握 / verify 对过，还差复核 / frequent 考频样本里考过 / next 接下来该学的 */
export type RecommendReason = 'weak' | 'verify' | 'frequent' | 'next';

export interface Recommendation {
  kp: ContentKp;
  reason: RecommendReason;
  /** 为什么推荐，一句话 */
  label: string;
}

/**
 * 推荐练哪几个考点，只在还没掌握的里面挑。先后顺序：错得多的、差一点就掌握的、考频样本里考得多的、引擎接下来要出的。
 * 理由都来自考生自己的记录和考频统计，没有别的「算法」。
 */
export function recommend(nodes: readonly JourneyNode[], freq: Record<string, KpFreq> | null, currentKpId: string | null, limit = 3): Recommendation[] {
  const open = nodes.filter((n) => n.state !== 'done' && n.state !== 'skipped');
  const out: Recommendation[] = [];
  const seen = new Set<string>();
  const add = (n: JourneyNode, reason: RecommendReason, label: string): void => {
    if (out.length >= limit || seen.has(n.kp.id)) return;
    seen.add(n.kp.id);
    out.push({ kp: n.kp, reason, label });
  };
  for (const n of open.filter((x) => x.errors > 0).sort((a, b) => b.errors - a.errors)) add(n, 'weak', `错过 ${n.errors} 次`);
  for (const n of open.filter((x) => x.state === 'open' && x.passes > 0 && x.passes < x.need)) add(n, 'verify', `再对 ${n.need - n.passes} 道就掌握`);
  if (freq) {
    const count = (n: JourneyNode): number => freq[n.kp.id]?.count ?? 0;
    for (const n of open.filter((x) => count(x) > 0).sort((a, b) => count(b) - count(a))) add(n, 'frequent', `近三年样本里考过 ${count(n)} 题`);
  }
  const next = currentKpId ? open.find((n) => n.kp.id === currentKpId) : undefined;
  if (next) add(next, 'next', '接下来该学');
  for (const n of open) add(n, 'next', n.state === 'new' ? '还没学过' : '还没掌握');
  return out;
}

/* ---------- 图表的数据 ---------- */

export interface DayPoint {
  key: string;
  /** 横轴上的字：「12.9」 */
  label: string;
  answered: number;
  correct: number;
  mastered: number;
  xp: number;
  /** 那天的正确率（不含蒙对）；那天没做题是 null */
  rate: number | null;
  today: boolean;
}

/** 最近 n 天（含今天，旧的在前）每天的数据 */
export function daySeries(days: Profile['days'], now: number, n: number): DayPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() + i - n + 1);
    const key = dayKey(d.getTime());
    const stat = days[key];
    const answered = stat?.answered ?? 0;
    const correct = stat?.correct ?? 0;
    return { key, label: `${d.getMonth() + 1}.${d.getDate()}`, answered, correct, mastered: stat?.mastered ?? 0, xp: stat?.xp ?? 0, rate: answered ? Math.round((correct / answered) * 100) : null, today: i === n - 1 };
  });
}

/* ---------- 学习计划 ---------- */

export interface Plan {
  /** 这一轮还剩几个考点没掌握 */
  left: number;
  /** 离考试还有几天；没设日期是 null */
  examDays: number | null;
  /** 最近 7 天平均每天掌握几个（保留一位小数） */
  pace: number;
  /** 按现在的节奏还要几天；最近没有掌握过考点是 null */
  daysNeeded: number | null;
  /** 要赶在考前，每天至少掌握几个；没设日期或者日期已过是 null */
  perDay: number | null;
  /** done 这一轮都掌握了 / noDate 没设考试日期 / noPace 最近一周没有掌握过考点 / onTrack 赶得上 / behind 赶不上 */
  status: 'done' | 'noDate' | 'noPace' | 'onTrack' | 'behind';
}

/** 按最近一周的节奏算：这一轮还要多久、赶不赶得上考试。只是算术，不是承诺 */
export function studyPlan(left: number, examDays: number | null, days: Profile['days'], now: number): Plan {
  const week = daySeries(days, now, 7);
  const pace = Math.round((week.reduce((n, d) => n + d.mastered, 0) / 7) * 10) / 10;
  const daysNeeded = pace > 0 ? Math.ceil(left / pace) : null;
  const upcoming = examDays !== null && examDays >= 0;
  const perDay = upcoming ? Math.ceil(left / Math.max(1, examDays)) : null;
  let status: Plan['status'];
  if (left <= 0) status = 'done';
  else if (!upcoming) status = 'noDate';
  else if (daysNeeded === null) status = 'noPace';
  else status = daysNeeded <= examDays ? 'onTrack' : 'behind';
  return { left: Math.max(0, left), examDays, pace, daysNeeded: left <= 0 ? 0 : daysNeeded, perDay: left <= 0 ? 0 : perDay, status };
}

export interface PlanStage {
  id: 'seen' | 'mastered' | 'confirmed';
  title: string;
  detail: string;
  done: number;
  total: number;
  state: 'done' | 'doing' | 'todo';
}

/**
 * 这一轮走到哪一步了。三步就是产品本来的做法：每个考点过一遍 → 逐个掌握 → 隔天抽查。
 * 数字全部来自引擎记的进度；第一个没做完的是「进行中」，它后面的是「还没开始」。
 */
export function planStages(round: RoundState | null, totalKps: number): PlanStage[] {
  const all = Object.values(round?.progress ?? {}).filter((p) => p.status !== 'SKIPPED');
  const total = round ? all.length : totalKps;
  const steps: Omit<PlanStage, 'total' | 'state'>[] = [
    { id: 'seen', title: '过一遍', detail: '每个考点至少做过一道题', done: all.filter((p) => p.status !== 'UNSEEN').length },
    { id: 'mastered', title: '逐个掌握', detail: '确定地答对够数，考点才算掌握', done: all.filter((p) => p.status === 'MASTERED').length },
    { id: 'confirmed', title: '隔天抽查', detail: '掌握的考点过几天再考，查过关才算记住', done: all.filter((p) => p.status === 'MASTERED' && p.confirmed).length },
  ];
  let started = false;
  return steps.map((s) => {
    const complete = total > 0 && s.done >= total;
    const state: PlanStage['state'] = complete ? 'done' : started ? 'todo' : 'doing';
    if (!complete) started = true;
    return { ...s, total, state };
  });
}

/* ---------- 错题怎么归类 ---------- */

export interface WrongGroup {
  kp: ContentKp;
  /** 还没订正的、已经订正的 */
  open: WrongEntry[];
  fixed: WrongEntry[];
  /** 这个考点下的题一共错过几次 */
  times: number;
  /** 最近一次答错是什么时候 */
  lastAt: number;
}

/** 错题按考点归类：没订正的多的在前，其次错得多的、最近错的。题库里已经没有的考点不算 */
export function wrongByKp(book: readonly WrongEntry[], kps: ReadonlyMap<string, ContentKp>): WrongGroup[] {
  const groups = new Map<string, WrongGroup>();
  for (const e of book) {
    const kp = kps.get(e.kp);
    if (!kp) continue;
    const g = groups.get(kp.id) ?? { kp, open: [], fixed: [], times: 0, lastAt: 0 };
    (e.fixedAt === undefined ? g.open : g.fixed).push(e);
    g.times += e.times;
    g.lastAt = Math.max(g.lastAt, e.at);
    groups.set(kp.id, g);
  }
  return [...groups.values()].sort((a, b) => b.open.length - a.open.length || b.times - a.times || b.lastAt - a.lastAt);
}

export interface WrongSubject {
  title: string;
  open: number;
  fixed: number;
  groups: WrongGroup[];
}

/** 错题按科目归类（科目名由调用方给，和考点列表的分组一致）：没订正的多的科目在前 */
export function wrongBySubject(groups: readonly WrongGroup[], titleOf: (kp: ContentKp) => string): WrongSubject[] {
  const subjects = new Map<string, WrongSubject>();
  for (const g of groups) {
    const title = titleOf(g.kp);
    const s = subjects.get(title) ?? { title, open: 0, fixed: 0, groups: [] };
    s.open += g.open.length;
    s.fixed += g.fixed.length;
    s.groups.push(g);
    subjects.set(title, s);
  }
  return [...subjects.values()].sort((a, b) => b.open - a.open || b.fixed - a.fixed);
}

/** 今天订正了几道错题 */
export const fixedToday = (book: readonly WrongEntry[], now: number): number => book.filter((e) => e.fixedAt !== undefined && dayKey(e.fixedAt) === dayKey(now)).length;
