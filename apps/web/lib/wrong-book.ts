/*
 * 错题本：答错（或者抽查没过）的题记下来，以后确定地答对了就标成「已订正」。每个题库一本，存在这台设备的浏览器里，登录后会同步到账号。
 * 这是给考生回看用的记录，不影响出题：哪个考点该再考，还是引擎说了算。
 */
import { readLocal, removeLocal, writeLocal } from './progress-store.ts';

export interface WrongEntry {
  /** 题号 */
  q: string;
  kp: string;
  /** 最近一次答错的时间 */
  at: number;
  /** 当时选了什么 */
  selected: string[];
  /** 一共错过几次 */
  times: number;
  /** 后来确定地答对了：哪个时间订正的 */
  fixedAt?: number;
}

export const WRONG_BOOK_MAX = 200;

/** 记一道错题：已经在本子里的挪到最前面、次数加一、去掉「已订正」；超过上限丢最旧的 */
export function addWrong(book: readonly WrongEntry[], entry: { q: string; kp: string; at: number; selected: string[] }): WrongEntry[] {
  const old = book.find((e) => e.q === entry.q);
  const next: WrongEntry = { q: entry.q, kp: entry.kp, at: entry.at, selected: entry.selected, times: (old?.times ?? 0) + 1 };
  return [next, ...book.filter((e) => e.q !== entry.q)].slice(0, WRONG_BOOK_MAX);
}

/** 确定地答对了一道本子里的题：标成已订正（不删，还能回看）。不在本子里就原样返回 */
export function markFixed(book: readonly WrongEntry[], questionId: string, at: number): WrongEntry[] {
  return book.some((e) => e.q === questionId && e.fixedAt === undefined) ? book.map((e) => (e.q === questionId ? { ...e, fixedAt: at } : e)) : [...book];
}

/** 题库改过以后（比如删了题），去掉本子里已经不存在的题 */
export const pruneWrong = (book: readonly WrongEntry[], questionIds: ReadonlySet<string>): WrongEntry[] => book.filter((e) => questionIds.has(e.q));

export function parseWrongBook(raw: unknown): WrongEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WrongEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<WrongEntry>;
    if (typeof e.q !== 'string' || typeof e.kp !== 'string' || typeof e.at !== 'number' || !Array.isArray(e.selected)) continue;
    out.push({
      q: e.q,
      kp: e.kp,
      at: e.at,
      selected: e.selected.filter((x): x is string => typeof x === 'string'),
      times: typeof e.times === 'number' && e.times > 0 ? e.times : 1,
      ...(typeof e.fixedAt === 'number' ? { fixedAt: e.fixedAt } : {}),
    });
  }
  return out.slice(0, WRONG_BOOK_MAX);
}

const key = (deckId: string): string => `fakao:wrong:${deckId}`;
export const loadWrongBook = (deckId: string): WrongEntry[] => parseWrongBook(readLocal(key(deckId)));
export const saveWrongBook = (deckId: string, book: readonly WrongEntry[]): void => {
  if (book.length) writeLocal(key(deckId), book);
  else removeLocal(key(deckId));
};
