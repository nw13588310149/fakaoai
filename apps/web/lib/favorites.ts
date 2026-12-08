/*
 * 收藏：答题时点星标把题收起来，在「我的 → 收藏」里回看、重做。每个题库一份，存在这台设备的浏览器里，登录后会同步到账号。
 * 只是考生自己的记号，不影响出题。计算都是纯函数，有测试；最下面是读写本地存储。
 */
import { readLocal, removeLocal, writeLocal } from './progress-store.ts';

export interface FavEntry {
  /** 题号 */
  q: string;
  kp: string;
  /** 什么时候收藏的 */
  at: number;
}

export const FAV_MAX = 300;

export const isFav = (list: readonly FavEntry[], questionId: string): boolean => list.some((e) => e.q === questionId);

/** 点一下星标：没收藏就收藏（放最前面），收藏过就取消。超过上限丢最旧的 */
export function toggleFav(list: readonly FavEntry[], entry: FavEntry): FavEntry[] {
  if (isFav(list, entry.q)) return list.filter((e) => e.q !== entry.q);
  return [entry, ...list].slice(0, FAV_MAX);
}

/** 题库改过以后（比如删了题），去掉已经不存在的题 */
export const pruneFavs = (list: readonly FavEntry[], questionIds: ReadonlySet<string>): FavEntry[] => list.filter((e) => questionIds.has(e.q));

export function parseFavs(raw: unknown): FavEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: FavEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<FavEntry>;
    if (typeof e.q !== 'string' || typeof e.kp !== 'string' || typeof e.at !== 'number' || seen.has(e.q)) continue;
    seen.add(e.q);
    out.push({ q: e.q, kp: e.kp, at: e.at });
  }
  return out.slice(0, FAV_MAX);
}

const key = (deckId: string): string => `fakao:fav:${deckId}`;
export const loadFavs = (deckId: string): FavEntry[] => parseFavs(readLocal(key(deckId)));
export const saveFavs = (deckId: string, list: readonly FavEntry[]): void => {
  if (list.length) writeLocal(key(deckId), list);
  else removeLocal(key(deckId));
};
