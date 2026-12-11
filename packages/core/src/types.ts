/* 核心引擎的数据结构。全部是普通 JSON，可以直接存本地或数据库；这个包不做任何读写和网络请求。 */

export type QuestionType = 'single' | 'multi' | 'indefinite' | 'judge';

/** 一档分级的规则。分级方案是数据，不写死在代码里：公共库用自己的四档，用户自带的资料可以用它自己的标法。 */
export interface TierRule {
  id: string;
  label: string;
  /** 排序时的权重，越大越靠前 */
  weight: number;
  /** 一轮内要「确定地答对」几道不同的题才算掌握 */
  passes: number;
  /** 这几道题要不要是不同题型 */
  distinctTypes: boolean;
  /** 允不允许整档跳过 */
  skippable: boolean;
}

export interface Option {
  id: string;
  correct: boolean;
  /** 这个选项考的是哪个考点（一道题的几个选项可以考不同的考点） */
  kpId: string;
  /** 对应导图上的哪个节点：判错了就标红它 */
  nodeId?: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  /** 排题时这道题算哪个考点的题 */
  primaryKpId: string;
  options: Option[];
  aiGenerated?: boolean;
}

export interface KnowledgePoint {
  id: string;
  tier: string;
}

export interface Deck {
  kps: KnowledgePoint[];
  questions: Question[];
}

/**
 * UNSEEN 没做过 / EXPOSED 见过但还没有一次确定的答对 / STRUGGLING 答错了，等「回马枪」/
 * VERIFYING 答对过，还差复核 / MASTERED 本轮出局 / SKIPPED 这一轮不练
 */
export type KpStatus = 'UNSEEN' | 'EXPOSED' | 'STRUGGLING' | 'VERIFYING' | 'MASTERED' | 'SKIPPED';

export interface KpProgress {
  kpId: string;
  status: KpStatus;
  /** 历史累计答错次数，跨轮保留：「再来一轮」按它排序 */
  errorCount: number;
  attempts: number;
  /** 本轮已经确定答对过的题型和题 */
  passedTypes: QuestionType[];
  passedQuestionIds: string[];
  /** 本轮出过的题，尽量不重复出 */
  usedQuestionIds: string[];
  /** 这一局里错了几次：错满上限就先放下，下一局再来 */
  sessionErrors: number;
  /** 还要再做几道别的题才轮到它（<= 0 表示随时可以出） */
  dueAfter: number;
  parked: boolean;
  lastSeenAt?: number;
  masteredAt?: number;
  /** 出局以后的抽查：什么时候查、查到第几次了、有没有查过关 */
  recheckDue?: number;
  recheckStage?: number;
  confirmed?: boolean;
}

export interface RoundState {
  round: number;
  /** 本轮的考点顺序 */
  order: string[];
  progress: Record<string, KpProgress>;
  answered: number;
}

export interface StartOptions {
  /** 这一轮不练的档位（只对 skippable 的档生效） */
  skipTiers?: string[];
  /** all = 全部考点再来一遍；wrongOnly = 只练错过的 */
  scope?: 'all' | 'wrongOnly';
  /** errors = 按答错次数从多到少（默认）；smart = 综合排序 */
  sort?: 'errors' | 'smart';
}

export type Next =
  | { done: false; question: Question; kpId: string; reason: 'retry' | 'verify' | 'new' | 'squeeze'; reused: boolean }
  /** round 这一轮清零 / session 这一局能出的都放下了 / scope 指定范围里的考点都掌握了（这一轮还没完） */
  | { done: true; why: 'round' | 'session' | 'scope' };

export interface SubmitInput {
  questionId: string;
  /** 选中的选项 id */
  selected: string[];
  /** 用户点了「蒙的」 */
  guessed: boolean;
  now: number;
}

export type Event =
  /** 答错：弹这个考点的急救卡，导图上标红 nodeIds；also = 同一道题里还判错了哪些别的考点 */
  | { kind: 'rescue'; kpId: string; nodeIds: string[]; also: string[] }
  | { kind: 'verifying'; kpId: string; passes: number; need: number }
  | { kind: 'mastered'; kpId: string; remaining: number }
  | { kind: 'guessed'; kpId: string }
  | { kind: 'parked'; kpId: string }
  | { kind: 'roundCleared'; round: number };

export interface SubmitResult {
  state: RoundState;
  correct: boolean;
  /** 判错了的选项（该选没选、不该选却选了） */
  misjudged: Option[];
  events: Event[];
}
