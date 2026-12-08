import type { Event } from '@fakao/core';

/** 一局做几道题就提醒歇一下 */
export const SESSION_SIZE = 8;

/** 交卷以后要显示的东西 */
export interface Feedback {
  /** round = 正常刷题；recheck = 隔天抽查 */
  kind: 'round' | 'recheck';
  questionId: string;
  kpId: string;
  selected: string[];
  guessed: boolean;
  correct: boolean;
  misjudgedIds: string[];
  /** 判错的选项按考点分组，主考点在前 */
  groups: { kpId: string; nodeIds: string[] }[];
  events: Event[];
  /** 抽查的结果：过没过、下次什么时候查 */
  recheck?: { ok: boolean; nextDue?: number };
}

export type QuestionReason = 'retry' | 'verify' | 'new' | 'squeeze' | 'recheck';

export type View =
  | { name: 'home' }
  | { name: 'question'; kind: 'round' | 'recheck'; questionId: string; kpId: string; reason: QuestionReason }
  | { name: 'feedback'; fb: Feedback }
  | { name: 'sessionEnd'; why: 'parked' | 'length' }
  | { name: 'cleared' };
