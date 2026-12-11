import type { Event } from '@fakao/core';
import type { Gain } from './profile.ts';

/**
 * 一局是哪一种：
 *   round 正常闯关，引擎决定下一道出什么；
 *   recheck 隔天抽查，到期的考点一个一个来；
 *   practice 在地图上点了某一关「挑战这一关」，只出这个考点的题（过没过关还是引擎算）。
 */
export type RunKind = 'round' | 'recheck' | 'practice';

/** 交卷以后要显示的东西 */
export interface Feedback {
  kind: RunKind;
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
  /** 这一题拿到的经验值、连对数、这个考点现在几颗星 */
  gain: Gain;
  combo: number;
  stars: number;
}

export type QuestionReason = 'retry' | 'verify' | 'new' | 'squeeze' | 'recheck' | 'practice';

/** 一局的战绩：边答边记，结算页用 */
export interface RunStats {
  kind: RunKind;
  /** 专练的是哪一关 */
  kpId?: string;
  /** 每道题的结果，按顺序 */
  results: ('right' | 'guess' | 'wrong')[];
  mastered: number;
  xp: number;
  bestCombo: number;
  /** 开局时的总经验值：结算页从这里涨到现在 */
  xpBefore: number;
  /** 这一局新拿到的成就编号 */
  badges: string[];
  /** 一开始就知道这一局一共几道时才有（错题连练、收藏重做） */
  total?: number;
  /** 这一局在答题页顶上显示的名字；不写就按哪一种局来定 */
  title?: string;
  /** 这一局什么时候开始的（设备上的真实时间，只用来给考生看用了多久）；刷新后总用时接着算 */
  startedAt?: number;
}

export const newRun = (kind: RunKind, xpBefore: number, kpId?: string): RunStats => ({ kind, kpId, results: [], mastered: 0, xp: 0, bestCombo: 0, xpBefore, badges: [] });

/** 刷题时屏幕上是哪一步（地址是 #/play 或 #/recheck 时才有） */
export type PlayView =
  | { name: 'question'; kind: RunKind; questionId: string; kpId: string; reason: QuestionReason }
  | { name: 'feedback'; fb: Feedback }
  /** 一局结束的结算。why：length 做满了 / parked 剩下的考点这一局都错了两次 / done 抽查或专练做完了 */
  /** scope = 今天选的科目里的考点都掌握了 */
  | { name: 'summary'; why: 'length' | 'parked' | 'done' | 'scope' }
  | { name: 'cleared' };

/** 这一步是闯关还是抽查（决定地址是 #/play 还是 #/recheck）。结算页和清零页跟着这一局走 */
export function routeKindOf(view: PlayView, run: RunStats | null): 'round' | 'recheck' {
  const kind = view.name === 'question' ? view.kind : view.name === 'feedback' ? view.fb.kind : (run?.kind ?? 'round');
  return kind === 'recheck' ? 'recheck' : 'round';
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
