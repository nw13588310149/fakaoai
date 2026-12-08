/*
 * 笔记和法条收藏。纯函数，有测试；最下面是读写本地存储。
 * 笔记：每份题库一份，记在题目上（一道题一条，写空就是删掉）。
 * 法条收藏：不分题库，记的是哪部法的哪一条，连同当时的条文（法库更新以后还能看到收藏时的原文）。
 * 两样登录后都会同步，两台设备各有改动时并起来（见 lib/sync-shared.ts）。
 */
import { readLocal, writeLocal } from './progress-store.ts';

export interface Note {
  /** 题号 */
  q: string;
  kp: string;
  text: string;
  /** 最后改动的时间 */
  at: number;
}

export const NOTE_MAX = 500;
export const NOTE_TEXT_MAX = 1000;

export const noteOf = (notes: readonly Note[], questionId: string): Note | undefined => notes.find((n) => n.q === questionId);

/** 写一条笔记：同一道题只留一条，新的在前；内容是空的就删掉这条 */
export function setNote(notes: readonly Note[], entry: Note): Note[] {
  const rest = notes.filter((n) => n.q !== entry.q);
  const text = entry.text.trim().slice(0, NOTE_TEXT_MAX);
  return text ? [{ ...entry, text }, ...rest].slice(0, NOTE_MAX) : rest;
}

export const pruneNotes = (notes: readonly Note[], questionIds: ReadonlySet<string>): Note[] => notes.filter((n) => questionIds.has(n.q));

export function parseNotes(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return [];
  const out: Note[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Partial<Note>;
    if (typeof n.q !== 'string' || typeof n.kp !== 'string' || typeof n.text !== 'string' || typeof n.at !== 'number' || !n.text.trim() || seen.has(n.q)) continue;
    seen.add(n.q);
    out.push({ q: n.q, kp: n.kp, text: n.text.slice(0, NOTE_TEXT_MAX), at: n.at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, NOTE_MAX);
}

const noteKey = (deckId: string): string => `fakao:notes:${deckId}`;
export const loadNotes = (deckId: string): Note[] => parseNotes(readLocal(noteKey(deckId)));
export const saveNotes = (deckId: string, notes: readonly Note[]): void => {
  writeLocal(noteKey(deckId), notes);
};

/* ---------- 法条收藏 ---------- */

export interface LawFav {
  /** 法的编号 + # + 第几条 */
  id: string;
  law: string;
  lawTitle: string;
  /** 第几条（法库里的写法，比如「第一百四十三条」） */
  article: string;
  /** 收藏时的条文 */
  text: string;
  at: number;
}

export const LAW_FAV_MAX = 300;
const LAW_TEXT_MAX = 2000;

export const lawFavId = (lawId: string, article: string): string => `${lawId}#${article}`;
export const isLawFav = (favs: readonly LawFav[], lawId: string, article: string): boolean => favs.some((f) => f.id === lawFavId(lawId, article));

/** 收藏 / 取消收藏一条法条 */
export function toggleLawFav(favs: readonly LawFav[], entry: Omit<LawFav, 'id'>): LawFav[] {
  const id = lawFavId(entry.law, entry.article);
  if (favs.some((f) => f.id === id)) return favs.filter((f) => f.id !== id);
  return [{ ...entry, id, text: entry.text.slice(0, LAW_TEXT_MAX) }, ...favs].slice(0, LAW_FAV_MAX);
}

export function parseLawFavs(raw: unknown): LawFav[] {
  if (!Array.isArray(raw)) return [];
  const out: LawFav[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<LawFav>;
    if (typeof f.law !== 'string' || typeof f.article !== 'string' || typeof f.at !== 'number' || !f.law || !f.article) continue;
    const id = lawFavId(f.law, f.article);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, law: f.law, lawTitle: typeof f.lawTitle === 'string' ? f.lawTitle : '', article: f.article, text: typeof f.text === 'string' ? f.text.slice(0, LAW_TEXT_MAX) : '', at: f.at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, LAW_FAV_MAX);
}

const LAW_KEY = 'fakao:favlaw';
export const loadLawFavs = (): LawFav[] => parseLawFavs(readLocal(LAW_KEY));
export const saveLawFavs = (favs: readonly LawFav[]): void => {
  writeLocal(LAW_KEY, favs);
};
