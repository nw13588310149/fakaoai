/*
 * 正在做的这一局：刷新网页后接着做，不重新开一组。
 * 存在 sessionStorage 里：只有这个标签页能读到，关掉标签页就没了，也不参加多设备同步（考点进度另外存、照常同步）。
 * 读出来要逐项检查：题号必须还在题库里，形状不对的整份不要。
 */
import type { DeckIndex } from './logic.ts';
import type { Feedback, PlayView, RunKind, RunStats } from './view.ts';

export const PLAY_SESSION_KEY = 'fakao:play';
export const PLAY_CLOCK_KEY = 'fakao:play-clock';

/** 被专项练习、举一反三、抽查打断的今日练习：做完那些回来接着做这一组 */
export interface PausedRound {
  run: RunStats;
  combo: number;
}

export interface PlaySession {
  v: 1;
  deckId: string;
  run: RunStats | null;
  ended: boolean;
  combo: number;
  /** 答题页现在是哪一步；不在答题页时是 null */
  play: PlayView | null;
  selected: string[];
  /** 连着做的题后面还剩哪几道 */
  queue: string[];
  /** 只做指定的题（不按考点接着出） */
  single: boolean;
  paused: PausedRound | null;
}

const KINDS: readonly RunKind[] = ['round', 'recheck', 'practice'];
const RESULTS = ['right', 'guess', 'wrong'];
const REASONS = ['retry', 'verify', 'new', 'squeeze', 'recheck', 'practice'];
const WHYS = ['length', 'parked', 'done', 'scope'];

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const kind = (x: unknown): x is RunKind => KINDS.includes(x as RunKind);

export function parseRun(raw: unknown): RunStats | null {
  const r = obj(raw);
  if (!r || !kind(r.kind) || !Array.isArray(r.results) || !r.results.every((x) => RESULTS.includes(x as string))) return null;
  if (![r.mastered, r.xp, r.bestCombo, r.xpBefore].every(num) || !strs(r.badges)) return null;
  if ((r.kpId !== undefined && typeof r.kpId !== 'string') || (r.total !== undefined && !num(r.total)) || (r.title !== undefined && typeof r.title !== 'string') || (r.startedAt !== undefined && !num(r.startedAt))) return null;
  return r as unknown as RunStats;
}

function parseFeedback(raw: unknown, index: DeckIndex): Feedback | null {
  const f = obj(raw);
  if (!f || !kind(f.kind) || typeof f.questionId !== 'string' || !index.question.has(f.questionId) || typeof f.kpId !== 'string') return null;
  if (!strs(f.selected) || !strs(f.misjudgedIds) || !Array.isArray(f.groups) || !Array.isArray(f.events) || !obj(f.gain)) return null;
  if (typeof f.correct !== 'boolean' || typeof f.guessed !== 'boolean' || !num(f.combo) || !num(f.stars)) return null;
  return f as unknown as Feedback;
}

export function parseView(raw: unknown, index: DeckIndex): PlayView | null {
  const v = obj(raw);
  if (!v) return null;
  if (v.name === 'question') {
    if (!kind(v.kind) || typeof v.questionId !== 'string' || !index.question.has(v.questionId) || typeof v.kpId !== 'string' || !REASONS.includes(v.reason as string)) return null;
    return v as unknown as PlayView;
  }
  if (v.name === 'feedback') {
    const fb = parseFeedback(v.fb, index);
    return fb ? { name: 'feedback', fb } : null;
  }
  if (v.name === 'summary') return WHYS.includes(v.why as string) ? (v as unknown as PlayView) : null;
  if (v.name === 'cleared') return { name: 'cleared' };
  return null;
}

/** 检查存着的这一局还能不能用：是这份题库的、形状对、题都还在。能用就返回，题号对不上的地方去掉 */
export function parsePlaySession(raw: unknown, deckId: string, index: DeckIndex): PlaySession | null {
  const s = obj(raw);
  if (!s || s.v !== 1 || s.deckId !== deckId) return null;
  const run = s.run === null ? null : parseRun(s.run);
  if (s.run !== null && !run) return null;
  const play = s.play === null || s.play === undefined ? null : parseView(s.play, index);
  const p = obj(s.paused);
  const pausedRun = p ? parseRun(p.run) : null;
  return {
    v: 1,
    deckId,
    run,
    ended: s.ended === true,
    combo: num(s.combo) ? s.combo : 0,
    /* 没有这一局的战绩，就不知道屏幕上那一步是哪一局的：不要 */
    play: run ? play : null,
    selected: strs(s.selected) ? s.selected : [],
    queue: strs(s.queue) ? s.queue.filter((id) => index.question.has(id)) : [],
    single: s.single === true,
    paused: pausedRun && pausedRun.kind === 'round' && p ? { run: pausedRun, combo: num(p.combo) ? p.combo : 0 } : null,
  };
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function savePlaySession(session: PlaySession): void {
  try {
    storage()?.setItem(PLAY_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* 存不下（隐私模式、空间满）就算了：只是刷新后不能接着做 */
  }
}

export function readPlaySession(deckId: string, index: DeckIndex): PlaySession | null {
  try {
    const text = storage()?.getItem(PLAY_SESSION_KEY);
    return text ? parsePlaySession(JSON.parse(text), deckId, index) : null;
  } catch {
    return null;
  }
}

export function clearPlaySession(): void {
  try {
    storage()?.removeItem(PLAY_SESSION_KEY);
    storage()?.removeItem(PLAY_CLOCK_KEY);
  } catch {
    /* 没有就算了 */
  }
}

/** 答题页的计时：这道题什么时候出的、交卷时用了多久。按步骤记，刷新后同一步接着算 */
export interface PlayClock {
  q?: { step: string; at: number };
  f?: { step: string; spent: number };
}

export function readPlayClock(): PlayClock {
  try {
    const raw = obj(JSON.parse(storage()?.getItem(PLAY_CLOCK_KEY) ?? 'null'));
    if (!raw) return {};
    const q = obj(raw.q);
    const f = obj(raw.f);
    return {
      ...(q && typeof q.step === 'string' && num(q.at) ? { q: { step: q.step, at: q.at } } : {}),
      ...(f && typeof f.step === 'string' && num(f.spent) ? { f: { step: f.step, spent: f.spent } } : {}),
    };
  } catch {
    return {};
  }
}

export function writePlayClock(clock: PlayClock): void {
  try {
    storage()?.setItem(PLAY_CLOCK_KEY, JSON.stringify(clock));
  } catch {
    /* 存不下就算了 */
  }
}
