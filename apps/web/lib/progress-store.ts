import type { RoundState } from '@fakao/core';

/** 存下来的一份进度（每个题库一份） */
export interface Saved {
  v: 1;
  deckId: string;
  round: RoundState;
  /** 调试用：把「现在」往后拨多少毫秒，用来试隔天抽查 */
  clockOffset: number;
}

export interface Settings {
  /** 一局做几道题就提醒歇一下 */
  sessionSize: number;
}

export const SESSION_SIZES = [5, 8, 12];
export const DEFAULT_SETTINGS: Settings = { sessionSize: 8 };

/** 进度存储接口。雏形期存在浏览器本地；以后换成服务器存储时只换这一层 */
export interface ProgressStore {
  load(deckId: string): Saved | null;
  save(saved: Saved): void;
  clear(deckId: string): void;
}

const progressKey = (deckId: string): string => `fakao:progress:${deckId}`;
const SETTINGS_KEY = 'fakao:settings';
const ACTIVE_KEY = 'fakao:active';

/* 读写浏览器本地存储：无痕模式、空间满了时会抛错，这里都接住，照常能刷题，只是留不住 */
export function readLocal(key: string): unknown {
  try {
    const text = window.localStorage.getItem(key);
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}
export function writeLocal(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function removeLocal(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* 同上 */
  }
}

/** 检查一份进度的形状对不对（来自本地存储或者导入的备份，都不能直接信） */
export function parseSaved(raw: unknown, deckId?: string): Saved | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<Saved>;
  if (data.v !== 1 || typeof data.deckId !== 'string' || (deckId !== undefined && data.deckId !== deckId)) return null;
  const round = data.round;
  if (!round || typeof round !== 'object' || typeof round.progress !== 'object' || !round.progress || !Array.isArray(round.order)) return null;
  return { v: 1, deckId: data.deckId, round, clockOffset: Number(data.clockOffset) || 0 };
}

export const localProgressStore: ProgressStore = {
  load(deckId) {
    return parseSaved(readLocal(progressKey(deckId)), deckId);
  },
  save(saved) {
    writeLocal(progressKey(saved.deckId), saved);
  },
  clear(deckId) {
    removeLocal(progressKey(deckId));
  },
};

export function parseSettings(raw: unknown): Settings {
  const size = raw && typeof raw === 'object' ? Number((raw as Partial<Settings>).sessionSize) : NaN;
  return { sessionSize: SESSION_SIZES.includes(size) ? size : DEFAULT_SETTINGS.sessionSize };
}
export const loadSettings = (): Settings => parseSettings(readLocal(SETTINGS_KEY));
export const saveSettings = (settings: Settings): void => {
  writeLocal(SETTINGS_KEY, settings);
};

export function loadActiveDeckId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}
export const saveActiveDeckId = (id: string): void => {
  writeLocal(ACTIVE_KEY, id);
};
