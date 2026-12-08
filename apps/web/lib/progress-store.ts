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
  /** 一局做几道题 */
  sessionSize: number;
  /** 每天想拿多少经验值 */
  dailyGoal: number;
  /** 答题时的提示音 */
  sound: boolean;
  /** 手机上的振动反馈 */
  haptics: boolean;
  /** 考试日期（YYYY-MM-DD），用来显示倒计时；没设是 null */
  examDate: string | null;
  /** 看过欢迎页了 */
  onboarded: boolean;
  /** 每天到点提醒（用浏览器的通知，要开着这个页面才提醒得到） */
  remind: boolean;
  /** 几点提醒（HH:MM） */
  remindAt: string;
}

export const SESSION_SIZES = [5, 8, 12];
/** 每日目标的三档：轻松、标准、冲刺（经验值） */
export const DAILY_GOALS = [30, 60, 100];
export const DEFAULT_SETTINGS: Settings = { sessionSize: 8, dailyGoal: 60, sound: true, haptics: true, examDate: null, onboarded: false, remind: false, remindAt: '20:00' };

/** 进度存储接口。现在存在浏览器本地；以后换成服务器存储时只换这一层 */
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
    stamp(key, false);
    return true;
  } catch {
    return false;
  }
}
export function removeLocal(key: string): void {
  try {
    window.localStorage.removeItem(key);
    stamp(key, true);
  } catch {
    /* 同上 */
  }
}

/*
 * 每一项最后改动的时间，登录后同步用（规则见 lib/sync-shared.ts）。键是去掉 fakao: 以后的部分；gone = 这一项被删掉了；
 * synced = 上次和服务器对齐时这一项的修改时间（at 和它不一样，就是对齐以后本地又改过）。
 * 只记时间，不影响读写；记不上（无痕模式、空间满）也不影响刷题。
 */
export const STAMP_KEY = 'fakao:stamps';
export type Stamps = Record<string, { at: number; gone?: true; synced?: number }>;

export function readStamps(): Stamps {
  const raw = readLocal(STAMP_KEY);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Stamps) : {};
}

function stamp(key: string, gone: boolean): void {
  if (!key.startsWith('fakao:') || key === STAMP_KEY) return;
  try {
    const stamps = readStamps();
    const synced = stamps[key.slice(6)]?.synced;
    /* 时间至少比上次对齐时大 1：设备的钟被往回拨了，也看得出「对齐以后改过」 */
    const at = Math.max(Date.now(), (synced ?? 0) + 1);
    stamps[key.slice(6)] = { at, ...(gone ? { gone: true as const } : {}), ...(synced === undefined ? {} : { synced }) };
    window.localStorage.setItem(STAMP_KEY, JSON.stringify(stamps));
    /* 告诉页面「本地有改动」：登录着的话，过几秒会同步到服务器 */
    if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event('fakao-write'));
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

/** 设置里缺的、不认识的项用默认值（老版本存的设置只有一局题数） */
export function parseSettings(raw: unknown): Settings {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const size = Number(data.sessionSize);
  const goal = Number(data.dailyGoal);
  const date = typeof data.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.examDate) ? data.examDate : null;
  return {
    sessionSize: SESSION_SIZES.includes(size) ? size : DEFAULT_SETTINGS.sessionSize,
    dailyGoal: DAILY_GOALS.includes(goal) ? goal : DEFAULT_SETTINGS.dailyGoal,
    sound: typeof data.sound === 'boolean' ? data.sound : DEFAULT_SETTINGS.sound,
    haptics: typeof data.haptics === 'boolean' ? data.haptics : DEFAULT_SETTINGS.haptics,
    examDate: date,
    onboarded: data.onboarded === true,
    remind: data.remind === true,
    remindAt: typeof data.remindAt === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(data.remindAt) ? data.remindAt : DEFAULT_SETTINGS.remindAt,
  };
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
