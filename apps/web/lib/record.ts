/*
 * 错题筛选、学习轨迹、提醒、题库内搜索。都是从已有的数据算出来的，纯函数，有测试。
 */
import type { ContentDeck } from '@fakao/content';
import type { ExamRecord } from './exam.ts';
import { dayKey } from './profile.ts';
import type { Profile } from './profile.ts';
import { dayMs } from './time-log.ts';
import type { TimeLog } from './time-log.ts';
import type { WrongEntry } from './wrong-book.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/* ---------- 错题筛选 ---------- */

/** all 全部 / week 近 7 天答错的 / often 错过不止一次的（高频错题） */
export type WrongFilter = 'all' | 'week' | 'often';

export function filterWrong(book: readonly WrongEntry[], filter: WrongFilter, now: number): WrongEntry[] {
  if (filter === 'week') return book.filter((e) => now - e.at <= 7 * DAY_MS).sort((a, b) => b.at - a.at);
  if (filter === 'often') return book.filter((e) => e.times >= 2).sort((a, b) => b.times - a.times || b.at - a.at);
  return [...book].sort((a, b) => b.at - a.at);
}

/* ---------- 学习轨迹 ---------- */

export interface TrailDay {
  /** YYYY-MM-DD */
  key: string;
  /** 那天中午的时间，显示日期用 */
  date: number;
  answered: number;
  correct: number;
  mastered: number;
  xp: number;
  /** 那天学了多久 */
  ms: number;
  exams: ExamRecord[];
}

/** 最近 days 天里有学习记录的日子，从近到远：答了多少、对了多少、掌握了几个考点、学了多久、考了几次模拟 */
export function trail(profile: Profile, time: TimeLog, exams: readonly ExamRecord[], now: number, days = 30): TrailDay[] {
  const out: TrailDay[] = [];
  for (let i = 0; i < days; i++) {
    const key = dayKey(now - i * DAY_MS);
    const stat = profile.days[key];
    const ms = dayMs(time, key);
    const sat = exams.filter((e) => dayKey(e.at) === key);
    if (!stat?.answered && !ms && !sat.length) continue;
    const [y, m, d] = key.split('-').map(Number);
    out.push({ key, date: new Date(y, m - 1, d, 12).getTime(), answered: stat?.answered ?? 0, correct: stat?.correct ?? 0, mastered: stat?.mastered ?? 0, xp: stat?.xp ?? 0, ms, exams: sat });
  }
  return out;
}

/* ---------- 提醒 ---------- */

export interface Reminder {
  id: 'recheck' | 'goal' | 'streak' | 'wrong' | 'exam';
  title: string;
  text: string;
}

export interface RemindInput {
  /** 到期该抽查的考点 */
  due: number;
  goal: number;
  xpToday: number;
  /** 错题本里还没订正的 */
  wrongOpen: number;
  /** 离考试还有几天；没设考试日期是 null */
  examDays: number | null;
  /** 已经连续学了几天 */
  streak: number;
  /** 现在几点（0–23） */
  hour: number;
}

/** 首页铃铛里的提醒：只列现在确实有事的，按要紧程度排 */
export function reminders(i: RemindInput): Reminder[] {
  const out: Reminder[] = [];
  const left = Math.max(0, i.goal - i.xpToday);
  if (i.due > 0) out.push({ id: 'recheck', title: `${i.due} 个考点到期该抽查了`, text: '掌握过的考点隔几天再考一次，答对了才算记住。' });
  if (left > 0) out.push({ id: 'goal', title: i.xpToday > 0 ? `今天的目标还差 ${left} 经验` : '今天还没开始练', text: `每日目标 ${i.goal} 经验，还要答对大约 ${Math.ceil(left / 10)} 道题。` });
  if (i.streak >= 2 && i.xpToday === 0 && i.hour >= 18) out.push({ id: 'streak', title: `已经连续 ${i.streak} 天，今天还没练`, text: '今天练一组，连续天数就不会断。' });
  if (i.wrongOpen > 0) out.push({ id: 'wrong', title: `错题本里还有 ${i.wrongOpen} 道没订正`, text: '重做一遍，确定地答对才算订正。' });
  if (i.examDays !== null && i.examDays >= 0 && i.examDays <= 30) out.push({ id: 'exam', title: i.examDays === 0 ? '今天考试' : `离考试还有 ${i.examDays} 天`, text: '最后一个月，以错题和到期抽查为主。' });
  return out;
}

export const REMIND_TIMES = ['07:30', '12:30', '20:00', '22:00'];

/** 到点提醒：过了设定的时间、今天还没提醒过、今天的目标还没完成，才提醒 */
export function shouldNotify(remindAt: string, now: number, lastDay: string | null, goalDone: boolean): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(remindAt);
  if (!m || goalDone || lastDay === dayKey(now)) return false;
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}

/* ---------- 题库内搜索 ---------- */

export interface SearchHit {
  kind: 'kp' | 'question';
  /** 考点编号或题号 */
  id: string;
  kpId: string;
  title: string;
  sub: string;
}

/** 在一份题库里搜考点（按名字）和题目（按题干）。多个词用空格隔开，要都出现才算；名字以这个词开头的排前面 */
export function searchDeck(deck: ContentDeck, query: string, limit = 6): { kps: SearchHit[]; questions: SearchHit[] } {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return { kps: [], questions: [] };
  const has = (text: string): boolean => {
    const t = text.toLowerCase();
    return terms.every((term) => t.includes(term));
  };
  const kpTitle = new Map(deck.kps.map((kp) => [kp.id, kp.title]));
  const kps = deck.kps
    .filter((kp) => has(kp.title))
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(terms[0])) - Number(a.title.toLowerCase().startsWith(terms[0])))
    .slice(0, limit)
    .map((kp): SearchHit => ({ kind: 'kp', id: kp.id, kpId: kp.id, title: kp.title, sub: `${deck.questions.filter((q) => q.primaryKpId === kp.id).length} 道题` }));
  const questions = deck.questions
    .filter((q) => has(q.stem))
    .slice(0, limit)
    .map((q): SearchHit => ({ kind: 'question', id: q.id, kpId: q.primaryKpId, title: q.stem, sub: kpTitle.get(q.primaryKpId) ?? '' }));
  return { kps, questions };
}
