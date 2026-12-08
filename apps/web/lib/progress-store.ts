import type { RoundState } from '@fakao/core';

/** 存下来的一份进度 */
export interface Saved {
  v: 1;
  deckId: string;
  round: RoundState;
  /** 调试用：把「现在」往后拨多少毫秒，用来试隔天抽查 */
  clockOffset: number;
}

/** 进度存储接口。雏形期存在浏览器本地；以后换成服务器存储时只换这一层 */
export interface ProgressStore {
  load(deckId: string): Saved | null;
  save(saved: Saved): void;
  clear(deckId: string): void;
}

const keyOf = (deckId: string): string => `fakao:progress:${deckId}`;

export const localProgressStore: ProgressStore = {
  load(deckId) {
    try {
      const text = window.localStorage.getItem(keyOf(deckId));
      if (!text) return null;
      const data = JSON.parse(text) as Partial<Saved> | null;
      if (!data || data.v !== 1 || data.deckId !== deckId || !data.round || typeof data.round.progress !== 'object') return null;
      return { v: 1, deckId, round: data.round, clockOffset: Number(data.clockOffset) || 0 };
    } catch {
      return null;
    }
  },
  save(saved) {
    try {
      window.localStorage.setItem(keyOf(saved.deckId), JSON.stringify(saved));
    } catch {
      /* 存不进去（无痕模式、空间满了）时照常刷题，只是这次的进度留不住 */
    }
  },
  clear(deckId) {
    try {
      window.localStorage.removeItem(keyOf(deckId));
    } catch {
      /* 同上 */
    }
  },
};
