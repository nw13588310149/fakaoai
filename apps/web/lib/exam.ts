/*
 * 模拟考试：组卷、计分、判卷、考试记录。纯函数，有测试；最下面是读写本地存储。
 * 模拟考试是单独的一种做题方式：交卷前不显示答案，不经过引擎，不改变考点的掌握进度；答错的题交卷后记进错题本，没答的只算不得分、不记错题本。
 * 计分按客观题的方式：单选 1 分，多选和不定项 2 分（见 data/sources.json 里司法部公告的考试结构），少选多选都不得分。
 * 题库现在只有几十道题，组不出一套 100 题的卷子，所以题量按题库大小给几档，时间按每题 1.8 分钟折算（100 题 180 分钟）。
 */
import { grade } from '@fakao/core';
import type { QuestionType } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { readLocal, writeLocal } from './progress-store.ts';

export const pointsOf = (type: QuestionType): number => (type === 'single' || type === 'judge' ? 1 : 2);

/** 这么多题给多少分钟 */
export const examMinutes = (count: number): number => Math.max(5, Math.round(count * 1.8));

/** 题库里有这么多题时，可以选哪几档题量 */
export function examSizes(total: number): number[] {
  if (total <= 0) return [];
  /* 题不到 100 道时最后一档是「全部」；离全部太近的固定档（差不到 5 道、也不到这一档的四分之一）不单列 */
  const near = (s: number): boolean => total < 100 && total - s < Math.max(5, s / 4);
  const sizes = [20, 50, 100].filter((s) => s <= total && (s === total || !near(s)));
  if (total < 100 && !sizes.includes(total)) sizes.push(total);
  return sizes;
}

/* 固定种子的随机数：同一个种子抽出来的卷子一样（刷新页面能接着考、测试能复现） */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 组卷：各科按题量的比例抽，科目内随机；卷子按科目排在一起（科目的顺序用题库里的）。
 * subjectOf = 一道题算哪个科目。返回题号。
 */
export function buildPaper(deck: ContentDeck, size: number, seed: number, subjectOf: (q: ContentQuestion) => string): string[] {
  const random = rng(seed);
  const order: string[] = [];
  const groups = new Map<string, ContentQuestion[]>();
  for (const q of deck.questions) {
    const title = subjectOf(q);
    if (!groups.has(title)) {
      groups.set(title, []);
      order.push(title);
    }
    groups.get(title)?.push(q);
  }
  const total = deck.questions.length;
  const want = Math.max(0, Math.min(size, total));
  if (!want) return [];
  /* 先按比例向下取整，剩下的名额给小数部分大的科目 */
  const shares = order.map((title) => {
    const exact = (want * (groups.get(title)?.length ?? 0)) / total;
    return { title, take: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = want - shares.reduce((n, s) => n + s.take, 0);
  const byRest = [...shares].sort((a, b) => b.rest - a.rest);
  while (left > 0) {
    let moved = false;
    for (const s of byRest) {
      if (left <= 0) break;
      if (s.take < (groups.get(s.title)?.length ?? 0)) {
        s.take++;
        left--;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const paper: string[] = [];
  for (const s of shares) {
    const pool = [...(groups.get(s.title) ?? [])];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    paper.push(...pool.slice(0, s.take).map((q) => q.id));
  }
  return paper;
}

export interface ExamRecord {
  id: string;
  deckId: string;
  deckTitle: string;
  /** 交卷的时间 */
  at: number;
  count: number;
  minutes: number;
  usedMs: number;
  score: number;
  full: number;
  right: number;
  answered: number;
  subjects: { title: string; right: number; count: number }[];
  /** 没得分的题（答错的和没答的）和当时选了什么，用来回看 */
  wrong: { q: string; selected: string[] }[];
}

export type ExamResult = Pick<ExamRecord, 'score' | 'full' | 'right' | 'answered' | 'subjects' | 'wrong' | 'count'>;

/** 判卷。answers = 题号 → 选了哪几项（没答的题没有这一项或者是空的） */
export function gradePaper(deck: ContentDeck, ids: readonly string[], answers: Readonly<Record<string, string[]>>, subjectOf: (q: ContentQuestion) => string): ExamResult {
  const byId = new Map(deck.questions.map((q) => [q.id, q]));
  const subjects = new Map<string, { title: string; right: number; count: number }>();
  const result: ExamResult = { score: 0, full: 0, right: 0, answered: 0, subjects: [], wrong: [], count: 0 };
  for (const id of ids) {
    const q = byId.get(id);
    if (!q) continue;
    const selected = answers[id] ?? [];
    const points = pointsOf(q.type);
    const ok = selected.length > 0 && grade(q, selected).correct;
    const title = subjectOf(q);
    const s = subjects.get(title) ?? { title, right: 0, count: 0 };
    s.count++;
    result.count++;
    result.full += points;
    if (selected.length) result.answered++;
    if (ok) {
      result.score += points;
      result.right++;
      s.right++;
    } else {
      result.wrong.push({ q: id, selected: [...selected] });
    }
    subjects.set(title, s);
  }
  result.subjects = [...subjects.values()];
  return result;
}

/* ---------- 考试记录 ---------- */

export const EXAM_HISTORY_MAX = 30;
const KEY = 'fakao:exams';
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** 检查存着的考试记录（来自本地存储、备份或者同步），坏掉的丢掉；新的在前，最多留 30 次 */
export function parseExamHistory(raw: unknown): ExamRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ExamRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<ExamRecord>;
    if (typeof r.id !== 'string' || typeof r.deckId !== 'string' || typeof r.at !== 'number') continue;
    out.push({
      id: r.id,
      deckId: r.deckId,
      deckTitle: typeof r.deckTitle === 'string' ? r.deckTitle : '',
      at: r.at,
      count: num(r.count),
      minutes: num(r.minutes),
      usedMs: num(r.usedMs),
      score: num(r.score),
      full: num(r.full),
      right: num(r.right),
      answered: num(r.answered),
      subjects: (Array.isArray(r.subjects) ? r.subjects : []).flatMap((s) => (s && typeof s.title === 'string' ? [{ title: s.title, right: num(s.right), count: num(s.count) }] : [])),
      wrong: (Array.isArray(r.wrong) ? r.wrong : []).flatMap((w) => (w && typeof w.q === 'string' ? [{ q: w.q, selected: Array.isArray(w.selected) ? w.selected.filter((x): x is string => typeof x === 'string') : [] }] : [])),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, EXAM_HISTORY_MAX);
}

export const addExam = (history: readonly ExamRecord[], record: ExamRecord): ExamRecord[] => [record, ...history.filter((r) => r.id !== record.id)].slice(0, EXAM_HISTORY_MAX);

export const loadExams = (): ExamRecord[] => parseExamHistory(readLocal(KEY));
export const saveExams = (history: readonly ExamRecord[]): void => {
  writeLocal(KEY, history);
};
