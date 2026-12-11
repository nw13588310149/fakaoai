/*
 * 今日方向：考生自己选今天练哪个板块（= 哪份题库）、板块里哪个科目；平台按考生自己的记录给一个「建议先练」。
 * 建议只用这台设备上已有的学习记录算（各板块答了多少、错了多少、最近哪天练过、最近常选什么），
 * 不上传、不收集别的行为数据；每条建议都带一句理由，考生看得到为什么。纯函数有测试（test/focus.test.ts），最下面是读写本地存储。
 */
import type { ContentDeck } from '@fakao/content';
import type { RoundState } from '@fakao/core';
import { dayKey } from './profile.ts';
import { readLocal, writeLocal } from './progress-store.ts';
import { stageTitleOf } from './today.ts';

const DAY = 24 * 60 * 60 * 1000;

/* ---------- 板块里的科目 ---------- */

export interface SubjectStat {
  title: string;
  kpIds: string[];
  total: number;
  /** 这一轮还没掌握的考点 */
  left: number;
  /** 累计答了几次、错了几次（按考点进度里记的数） */
  attempts: number;
  errors: number;
}

const OPEN = new Set(['UNSEEN', 'EXPOSED', 'STRUGGLING', 'VERIFYING']);

/** 一份题库按科目分组（和考点列表的分组一致），带上这一轮的进度 */
export function subjectsOf(deck: ContentDeck, round: RoundState | null): SubjectStat[] {
  const out = new Map<string, SubjectStat>();
  for (const kp of deck.kps) {
    const title = stageTitleOf(deck, kp);
    const s = out.get(title) ?? { title, kpIds: [], total: 0, left: 0, attempts: 0, errors: 0 };
    const p = round?.progress[kp.id];
    if (p?.status === 'SKIPPED') continue;
    s.kpIds.push(kp.id);
    s.total++;
    if (!p || OPEN.has(p.status)) s.left++;
    s.attempts += p?.attempts ?? 0;
    s.errors += p?.errorCount ?? 0;
    out.set(title, s);
  }
  return [...out.values()];
}

/** 选了某个科目 → 出题限定在它的考点里；没选、或者这份题库只有一个科目，返回 null（不限定） */
export function scopeOf(subjects: readonly SubjectStat[], subject: string | null): Set<string> | null {
  if (!subject || subjects.length < 2) return null;
  const s = subjects.find((x) => x.title === subject);
  return s ? new Set(s.kpIds) : null;
}

/** 板块名去掉「机构题 · 」前缀，按钮上放得下 */
export const boardLabel = (title: string): string => title.replace(/^机构题\s*·\s*/, '').replace(/（未分科目）$/, '');

/* ---------- 每天选了什么（习惯） ---------- */

export interface FocusPick {
  /** YYYY-MM-DD */
  day: string;
  deckId: string;
  /** 板块里的科目；练整个板块是 null */
  subject: string | null;
  at: number;
}

export interface FocusLog {
  v: 1;
  picks: FocusPick[];
}

export const MAX_PICKS = 60;
export const emptyFocusLog = (): FocusLog => ({ v: 1, picks: [] });

/** 记一次选择：同一天同一份题库只留最新的一条，最多留 MAX_PICKS 条 */
export function recordPick(log: FocusLog, deckId: string, subject: string | null, now: number): FocusLog {
  const day = dayKey(now);
  const rest = log.picks.filter((p) => !(p.day === day && p.deckId === deckId));
  return { v: 1, picks: [...rest, { day, deckId, subject, at: now }].slice(-MAX_PICKS) };
}

/** 今天在这份题库里选的科目；今天没选过是 null（练整个板块） */
export function todaySubject(log: FocusLog, deckId: string | null, now: number): string | null {
  if (!deckId) return null;
  const day = dayKey(now);
  return log.picks.filter((p) => p.day === day && p.deckId === deckId).at(-1)?.subject ?? null;
}

/** 最近 days 天里，每份题库有几天练过 */
export function habitDays(log: FocusLog, now: number, days = 7): Map<string, number> {
  const from = now - days * DAY;
  const seen = new Map<string, Set<string>>();
  for (const p of log.picks) {
    if (p.at < from) continue;
    const s = seen.get(p.deckId) ?? new Set<string>();
    s.add(p.day);
    seen.set(p.deckId, s);
  }
  return new Map([...seen].map(([id, s]) => [id, s.size]));
}

/** 某份题库最近一次练是什么时候；没练过是 null */
export const lastPickAt = (log: FocusLog, deckId: string): number | null => log.picks.filter((p) => p.deckId === deckId).at(-1)?.at ?? null;

/* ---------- 建议今天练什么 ---------- */

export interface BoardStat {
  id: string;
  title: string;
  total: number;
  left: number;
  attempts: number;
  errors: number;
}

export type SuggestReason = 'weak' | 'stale' | 'habit';

export interface Suggestion {
  deckId: string;
  /** 板块里建议的科目；整个板块是 null */
  subject: string | null;
  reason: SuggestReason;
  /** 为什么建议，一句话，界面上照写 */
  label: string;
}

/** 错误率至少要有这么多次作答才算数，免得答两道错一道就说「薄弱」 */
export const MIN_ATTEMPTS = 10;
export const WEAK_RATE = 0.3;
export const STALE_DAYS = 5;

const rate = (s: { attempts: number; errors: number }): number => (s.attempts ? s.errors / s.attempts : 0);

/**
 * 今天建议先练哪个板块。顺序：错误率最高的（作答够数、还有没掌握的）→ 练过但好几天没碰的（防止忘）→ 最近常练的（接着练顺手）。
 * 都是考生自己的记录，算不出来就不建议（返回 null），不编理由。
 */
export function suggestBoard(boards: readonly BoardStat[], log: FocusLog, now: number): Suggestion | null {
  const open = boards.filter((b) => b.left > 0);
  const weak = open.filter((b) => b.attempts >= MIN_ATTEMPTS && rate(b) >= WEAK_RATE).sort((a, b) => rate(b) - rate(a))[0];
  if (weak) return { deckId: weak.id, subject: null, reason: 'weak', label: `错误率 ${Math.round(rate(weak) * 100)}%，建议先补` };
  const stale = open
    .map((b) => ({ b, at: lastPickAt(log, b.id) }))
    .filter((x): x is { b: BoardStat; at: number } => x.at !== null && x.b.attempts > 0 && now - x.at >= STALE_DAYS * DAY)
    .sort((a, b) => a.at - b.at)[0];
  if (stale) return { deckId: stale.b.id, subject: null, reason: 'stale', label: `${Math.floor((now - stale.at) / DAY)} 天没练了，回来巩固一下` };
  const habits = habitDays(log, now);
  const habit = open.filter((b) => (habits.get(b.id) ?? 0) >= 3).sort((a, b) => (habits.get(b.id) ?? 0) - (habits.get(a.id) ?? 0))[0];
  if (habit) return { deckId: habit.id, subject: null, reason: 'habit', label: `最近 7 天练了 ${habits.get(habit.id)} 天，接着练` };
  /* 「还没开始练」不算理由：和考生自己的记录无关，练到一半还会被劝走 */
  return null;
}

/** 板块里建议先练哪个科目：错误率最高的（作答够数、还有没掌握的）。只有一个科目或者算不出来返回 null */
export function suggestSubject(subjects: readonly SubjectStat[]): { subject: string; label: string } | null {
  if (subjects.length < 2) return null;
  const weak = subjects.filter((s) => s.left > 0 && s.attempts >= MIN_ATTEMPTS && rate(s) >= WEAK_RATE).sort((a, b) => rate(b) - rate(a))[0];
  return weak ? { subject: weak.title, label: `错误率 ${Math.round(rate(weak) * 100)}%` } : null;
}

/** 从一轮进度算板块的统计（不是当前题库的板块用存着的进度算；没进度就是全新） */
export function boardStat(id: string, title: string, totalKps: number, round: RoundState | null): BoardStat {
  if (!round) return { id, title, total: totalKps, left: totalKps, attempts: 0, errors: 0 };
  const all = Object.values(round.progress).filter((p) => p.status !== 'SKIPPED');
  return {
    id,
    title,
    total: all.length,
    left: all.filter((p) => OPEN.has(p.status)).length,
    attempts: all.reduce((n, p) => n + p.attempts, 0),
    errors: all.reduce((n, p) => n + p.errorCount, 0),
  };
}

/* ---------- 读写本地 ---------- */

export const FOCUS_KEY = 'fakao:focus';

export function parseFocusLog(raw: unknown): FocusLog {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!r || r.v !== 1 || !Array.isArray(r.picks)) return emptyFocusLog();
  const picks = r.picks.filter((p): p is FocusPick => {
    const x = p && typeof p === 'object' ? (p as Record<string, unknown>) : null;
    return Boolean(x) && typeof x!.day === 'string' && typeof x!.deckId === 'string' && (x!.subject === null || typeof x!.subject === 'string') && typeof x!.at === 'number' && Number.isFinite(x!.at);
  });
  return { v: 1, picks: picks.slice(-MAX_PICKS) };
}

export const loadFocusLog = (): FocusLog => parseFocusLog(readLocal(FOCUS_KEY));
export const saveFocusLog = (log: FocusLog): boolean => writeLocal(FOCUS_KEY, log);
