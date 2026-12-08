import type { Event } from '@fakao/core';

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

/** 刷题和抽查时屏幕上是哪一步（地址是 #/play 或 #/recheck 时才有） */
export type PlayView =
  | { name: 'question'; kind: 'round' | 'recheck'; questionId: string; kpId: string; reason: QuestionReason }
  | { name: 'feedback'; fb: Feedback }
  | { name: 'sessionEnd'; why: 'parked' | 'length' }
  | { name: 'cleared' };

/** 这一步是刷题还是抽查 */
export function kindOf(view: PlayView): 'round' | 'recheck' {
  if (view.name === 'question') return view.kind;
  if (view.name === 'feedback') return view.fb.kind;
  return 'round';
}

/** 报错的原因 */
export const REPORT_REASONS = [
  { id: 'answer', label: '答案不对' },
  { id: 'explanation', label: '解析有问题' },
  { id: 'wording', label: '题目有歧义' },
  { id: 'outdated', label: '法条已经变了' },
  { id: 'other', label: '其他' },
] as const;

export interface Report {
  questionId: string;
  kpId: string;
  reason: string;
  note: string;
  /** 自己的题库：顺手把这道题删掉 */
  remove: boolean;
}
