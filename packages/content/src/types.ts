/*
 * 内容格式：一个题库是一份 JSON。
 * 它在引擎的 Deck 上加了给人看的文字、导图、法条和审核状态，所以一份内容题库可以直接交给 packages/core 的引擎用。
 */
import type { KnowledgePoint, Option, Question, TierRule } from '../../core/src/index.ts';

/** pending 待审（AI 或用户起草，还没有懂行的人看过）/ approved 人工已审 / rejected 审过，不能用 */
export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface Review {
  status: ReviewStatus;
  /** 是不是 AI 生成的：界面要显示标识 */
  aiGenerated: boolean;
  reviewer?: string;
  reviewedAt?: string;
  note?: string;
}

/** 导图是带节点编号的树，不是一段文字：答错时按编号标红 */
export interface MindmapNode {
  id: string;
  text: string;
  children?: MindmapNode[];
}

export interface LawRef {
  law: string;
  article: string;
  /** 条文原文的快照 */
  text?: string;
}

/** 条文原文是从哪里取的、哪天取的 */
export interface LawSource {
  law: string;
  version: string;
  url: string;
  fetchedAt: string;
}

export interface ContentSource {
  /** statute 按法条写 / case 按公开案例写 / user 用户自带的资料 / exam 按真题整理（法条库里没有对应条文的科目，比如法理学、国际法） */
  kind: 'statute' | 'case' | 'user' | 'exam';
  /** 用户资料里的原文摘录：自带资料生成的内容必须能指回原文 */
  excerpt?: string;
}

/** 一道题的出处。recall = 考生回忆版真题（官方不公布真题，题干和选项可能和原卷有出入）；mock = 机构模拟题 */
export interface QuestionOrigin {
  kind: 'recall' | 'mock';
  year: number;
  /** 模拟题：哪家机构出的，例如「厚大」。recall 不填 */
  institution?: string;
  /** 模拟题：哪一套，例如「2026 万人模考 第四期 卷二」。界面要显示它，用户才知道出处 */
  series?: string;
  /** 模拟题：原始页面。出处要能点回去核对 */
  url?: string;
  /** 答案是谁给的：机构模拟题的答案不是司法部答案 */
  answerBy?: 'institution' | 'official';
}

export interface ContentKp extends KnowledgePoint {
  title: string;
  /** 所属的科目或章节，比如「刑法」：界面按它把考点分成几站。不写就按档位分 */
  group?: string;
  /** 一句话结论，急救卡最上面显示 */
  summary: string;
  mindmap: MindmapNode;
  mnemonic?: string;
  lawRefs: LawRef[];
  source: ContentSource;
  review: Review;
}

export interface ContentOption extends Option {
  text: string;
  /** 这个选项为什么对、为什么错 */
  why: string;
}

/** 难度，以法考客观题真题为准：1 比真题简单 / 2 和真题相当 / 3 比一般真题难 */
export type Difficulty = 1 | 2 | 3;

export interface ContentQuestion extends Omit<Question, 'options' | 'aiGenerated'> {
  stem: string;
  options: ContentOption[];
  /** 不写 = 自己出的题（或者 AI 按资料出的题） */
  origin?: QuestionOrigin;
  /** 有人（或审稿的模型）标过的难度；不写时界面按题型和题干估算，并注明是估算 */
  difficulty?: Difficulty;
  review: Review;
}

export interface ContentDeck {
  id: string;
  title: string;
  /** public 公共库 / private 用户自带的资料，只有本人能读 */
  visibility: 'public' | 'private';
  /** 内容对应的法条版本：新大纲或新法出来后，按它找出要重审的题库 */
  lawVersion: string;
  lawSources?: LawSource[];
  notes?: string;
  /** 分级方案是题库自带的数据 */
  tiers: TierRule[];
  kps: ContentKp[];
  questions: ContentQuestion[];
}

/** 各审核状态的数量 */
export type ReviewCount = Record<ReviewStatus, number>;
