/*
 * 学习计划（刷题前先定）：练哪个方向、按什么顺序刷、每天练多少。
 * 每天练多少用考生选的节奏和题库自己的过关规则算：每天几个考点 → 约几道题 → 几组 → 约几分钟，按这个节奏哪天练完、赶不赶得上考试。
 * 都是估算（答错要重做，实际题量会多一些），界面上照实写「约」。纯函数有测试（test/study-setup.test.ts），最下面是读写本地存储。
 */
import type { TierRule } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { readLocal, writeLocal } from './progress-store.ts';
import { minutesFor } from './today.ts';

const DAY = 24 * 60 * 60 * 1000;

/** deck 按考点顺序（讲义顺序）/ errors 重点和错题优先 / smart 综合排序 */
export type SortMode = 'deck' | 'errors' | 'smart';
export const SORT_MODES: { value: SortMode; label: string; hint: string }[] = [
  { value: 'deck', label: '按考点顺序', hint: '和讲义目录一样，从头学起' },
  { value: 'errors', label: '重点和错题优先', hint: '错得多的先练，没错过的按考频档位从高到低' },
  { value: 'smart', label: '综合排序', hint: '错误次数、错误率、档位、多久没练一起算' },
];

/** auto 按考试日期算 / 其余三档每天固定掌握几个考点 */
export type Pace = 'auto' | 'light' | 'standard' | 'sprint';
export const PACE_KPS: Record<Exclude<Pace, 'auto'>, number> = { light: 1, standard: 2, sprint: 4 };
export const PACE_LABEL: Record<Pace, string> = { auto: '按考试日期', light: '轻松', standard: '标准', sprint: '冲刺' };
/** 按考试日期算时，考前留这么多天给抽查和模拟考（离考试够远才留） */
export const REVIEW_DAYS = 30;
/** 答错要重做：每个考点的题量按过关要求的这么多倍估 */
export const RETRY_FACTOR = 1.5;

export interface StudySetup {
  v: 1;
  deckId: string;
  /** 板块里只练哪个科目；整个板块是 null */
  subject: string | null;
  sort: SortMode;
  pace: Pace;
  at: number;
}

/** 掌握一个考点大约要做几道题：按每个考点所在档位的过关题数平均，再乘上重做的系数（保留一位小数） */
export function questionsPerKp(deck: ContentDeck, tiers: readonly TierRule[], kpIds?: ReadonlySet<string> | null): number {
  const kps = kpIds ? deck.kps.filter((k) => kpIds.has(k.id)) : deck.kps;
  if (!kps.length) return 0;
  const passes = kps.reduce((n, k) => n + (tiers.find((t) => t.id === k.tier)?.passes ?? 1), 0) / kps.length;
  return Math.round(passes * RETRY_FACTOR * 10) / 10;
}

export interface DailyPlan {
  pace: Pace;
  /** 每天掌握几个考点 */
  kpsPerDay: number;
  /** 每天约做几道题、分几组、约几分钟 */
  questions: number;
  sessions: number;
  minutes: number;
  /** 按这个节奏还要几天、哪天练完（本地时间那天的 0 点）；已经练完是 0 天 */
  days: number;
  finishAt: number;
  /** 练完时离考试还剩几天；没有考试日期是 null（负数 = 考试前练不完） */
  spare: number | null;
}

export interface PlanInput {
  /** 这个方向还没掌握的考点 */
  left: number;
  perKp: number;
  /** 离考试还有几天；不知道是 null */
  examDays: number | null;
  sessionSize: number;
  now: number;
}

/** 「按考试日期」每天要掌握几个：离考试够远就先留出 REVIEW_DAYS 天复习，最少 1 个 */
export function autoKps(left: number, examDays: number | null): number {
  if (left <= 0) return 0;
  if (examDays === null || examDays <= 0) return PACE_KPS.standard;
  const study = examDays > REVIEW_DAYS * 2 ? examDays - REVIEW_DAYS : examDays;
  return Math.max(1, Math.ceil(left / study));
}

export function dailyPlan(pace: Pace, i: PlanInput): DailyPlan {
  const kpsPerDay = i.left <= 0 ? 0 : pace === 'auto' ? autoKps(i.left, i.examDays) : Math.min(PACE_KPS[pace], i.left);
  const questions = Math.ceil(kpsPerDay * i.perKp);
  const days = kpsPerDay ? Math.ceil(i.left / kpsPerDay) : 0;
  const start = new Date(i.now);
  const finish = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.max(0, days - 1)).getTime();
  return {
    pace,
    kpsPerDay,
    questions,
    sessions: questions ? Math.max(1, Math.ceil(questions / Math.max(1, i.sessionSize))) : 0,
    minutes: questions ? minutesFor(questions) : 0,
    days,
    finishAt: finish,
    spare: i.examDays === null ? null : i.examDays - days,
  };
}

/** 四种节奏一起算，界面上并排给考生挑 */
export const allPlans = (i: PlanInput): DailyPlan[] => (['auto', 'light', 'standard', 'sprint'] as const).map((p) => dailyPlan(p, i));

/** 计划是哪天定的、离现在几天（超过一周界面上提醒看看要不要调） */
export const setupAgeDays = (s: StudySetup, now: number): number => Math.floor((now - s.at) / DAY);

/** 「12 月 31 日」 */
export function dateText(at: number): string {
  const d = new Date(at);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/* ---------- 读写本地：每份题库一份计划 ---------- */

export const SETUP_KEY = 'fakao:setup';
const SORTS = new Set<string>(['deck', 'errors', 'smart']);
const PACES = new Set<string>(['auto', 'light', 'standard', 'sprint']);

export function parseSetups(raw: unknown): Record<string, StudySetup> {
  const out: Record<string, StudySetup> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const s = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
    if (!s || s.v !== 1 || s.deckId !== id || !SORTS.has(s.sort as string) || !PACES.has(s.pace as string)) continue;
    if (!(s.subject === null || typeof s.subject === 'string') || typeof s.at !== 'number' || !Number.isFinite(s.at)) continue;
    out[id] = s as unknown as StudySetup;
  }
  return out;
}

export const loadSetups = (): Record<string, StudySetup> => parseSetups(readLocal(SETUP_KEY));
export const saveSetups = (all: Record<string, StudySetup>): boolean => writeLocal(SETUP_KEY, all);
