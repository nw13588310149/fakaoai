/*
 * 学习时长：哪天学了多久。纯函数，有测试；最下面是读写本地存储。
 * 怎么算：页面开着、在前台、最近两分钟里动过鼠标键盘或点过屏幕，这段时间就算在学（见 components/app.tsx 里的计时）。
 * 只能说明「这个页面用了多久」，不等于专心学了多久。
 * 存法：哪天 → 哪台设备 → 毫秒。每台设备只改自己那一格，所以多台设备同步时每格取大的就能并起来，不会算重也不会丢。
 */
import { dayKey } from './profile.ts';
import { readLocal, writeLocal } from './progress-store.ts';
import type { TimeLog } from './sync-shared.ts';

export type { TimeLog };

const DAY_MS = 24 * 60 * 60 * 1000;
/** 最多留最近多少天 */
export const TIME_DAYS_MAX = 400;

/** 给某一天、某台设备加一段时长（一天最多算 24 小时） */
export function addTime(log: TimeLog, day: string, device: string, ms: number): TimeLog {
  if (!(ms > 0)) return log;
  const before = log[day]?.[device] ?? 0;
  return { ...log, [day]: { ...(log[day] ?? {}), [device]: Math.min(DAY_MS, before + Math.round(ms)) } };
}

/** 某一天一共学了多久（各台设备加起来） */
export const dayMs = (log: TimeLog, day: string): number => Math.min(DAY_MS, Object.values(log[day] ?? {}).reduce((sum, ms) => sum + ms, 0));

/** 最近 n 天（含今天）一共学了多久；n 不传 = 全部 */
export function totalMs(log: TimeLog, now: number, n?: number): number {
  if (n === undefined) return Object.keys(log).reduce((sum, day) => sum + dayMs(log, day), 0);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += dayMs(log, dayKey(now - i * DAY_MS));
  return sum;
}

/** 「1 小时 20 分」「35 分钟」「不到 1 分钟」 */
export function studyText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return ms > 0 ? '不到 1 分钟' : '0 分钟';
  if (minutes < 60) return `${minutes} 分钟`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} 小时 ${rest} 分` : `${Math.floor(minutes / 60)} 小时`;
}

export function parseTimeLog(raw: unknown): TimeLog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const days = Object.keys(raw)
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort()
    .slice(-TIME_DAYS_MAX);
  const out: TimeLog = {};
  for (const day of days) {
    const cells = (raw as Record<string, unknown>)[day];
    if (!cells || typeof cells !== 'object' || Array.isArray(cells)) continue;
    const clean: Record<string, number> = {};
    for (const [device, ms] of Object.entries(cells)) if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 && device.length <= 24) clean[device] = Math.min(DAY_MS, Math.round(ms));
    if (Object.keys(clean).length) out[day] = clean;
  }
  return out;
}

const KEY = 'fakao:time';
export const loadTimeLog = (): TimeLog => parseTimeLog(readLocal(KEY));
export const saveTimeLog = (log: TimeLog): void => {
  writeLocal(KEY, log);
};

/* 这台设备（这个浏览器）的临时编号：只用来分开各台设备记的时长，随机生成，不含任何设备信息，不参加同步 */
const DEVICE_KEY = 'fakao:device';
export function deviceId(): string {
  try {
    const old = window.localStorage.getItem(DEVICE_KEY);
    if (old && /^[a-z0-9]{6,24}$/.test(old)) return old;
    const fresh = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
    window.localStorage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return 'local000';
  }
}
