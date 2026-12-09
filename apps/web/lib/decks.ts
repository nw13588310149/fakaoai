/*
 * 只在服务端用：公共题库的登记处。读题库，按审核状态筛好，再交给页面和接口。
 * 带 'use client' 的组件和它们引用的文件不要导入这个文件，也不要直接导入题库 JSON：
 * 那样整份题库（包括没审过的题）会被打进发给浏览器的代码里。页面只拿到题库的清单，题库内容走 /api/deck 按需取。
 */
import { publishable, validateContent } from '@fakao/content';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import civil from '@fakao/content/decks/civil-general.json';
import exam from '@fakao/content/decks/exam-recall.json';
import mock from '@fakao/content/decks/mock-institutions.json';
import { kpFrequencies } from './library.ts';
import type { KpFreq } from './library.ts';
import { pickStyleSamples } from './ingest.ts';
import type { StyleSample } from './ingest.ts';

/**
 * 内部试用：把还没审过的内容也拿出来刷，每道题上标「待审」。
 * 开发时（npm run dev）默认打开；正式构建默认关闭，要显式设 NEXT_PUBLIC_PREVIEW=1 才打开（npm run trial 会设）。
 * 这个开关在构建时就定下来了。
 */
export const PREVIEW: boolean =
  process.env.NEXT_PUBLIC_PREVIEW === '1' || (process.env.NEXT_PUBLIC_PREVIEW !== '0' && process.env.NODE_ENV !== 'production');

/** 题库清单里的一项：页面先拿到这个，点进去再取题库内容 */
export interface DeckMeta {
  id: string;
  title: string;
  /** 一句话介绍 */
  blurb: string;
  kps: number;
  questions: number;
  /** 里面还有没经过人工审核的内容 */
  pending: boolean;
  /** 题目是回忆版真题 */
  recall: boolean;
  /** 题目是机构模拟题（答案是机构给的，不是真题答案） */
  mock: boolean;
}

const SOURCES: { raw: ContentDeck; blurb: string }[] = [
  { raw: civil as unknown as ContentDeck, blurb: '按民法典条文原创的样本题，每个考点附法条原文。' },
  { raw: exam as unknown as ContentDeck, blurb: '2024 到 2026 年考生回忆版真题，按科目分站。官方不公布真题，题干可能和原卷有出入。' },
  {
    raw: mock as unknown as ContentDeck,
    blurb: '各机构公开发布的模拟题/模考卷，题干答案解析照录，每道题标机构、期次和原文链接。不是真题，答案是机构答案。',
  },
];

interface Prepared {
  deck: ContentDeck;
  meta: DeckMeta;
  freq: Record<string, KpFreq> | null;
}

/* 内部试用时给整份，否则只给人工审过的内容；校验有错误的、筛完没有考点的题库不上架 */
const prepared: Prepared[] = SOURCES.flatMap(({ raw, blurb }) => {
  const deck = PREVIEW ? raw : publishable(raw);
  if (!deck.kps.length || validateContent(deck).some((p) => p.level === 'error')) return [];
  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
  return [
    {
      deck,
      freq: kpFrequencies(deck.kps),
      meta: {
        id: deck.id,
        title: deck.title,
        blurb,
        kps: deck.kps.length,
        questions: deck.questions.length,
        pending,
        recall: deck.questions.some((q) => q.origin?.kind === 'recall'),
        mock: deck.questions.some((q) => q.origin?.kind === 'mock'),
      },
    },
  ];
});

/** 可以给考生用的公共题库清单 */
export const catalog = (): DeckMeta[] => prepared.map((p) => p.meta);

/** 取一份公共题库（已经按审核状态筛过），连同各考点的考频。没有这份返回 null */
export function publicDeck(id: string): { deck: ContentDeck; freq: Record<string, KpFreq> | null } | null {
  const hit = prepared.find((p) => p.deck.id === id);
  return hit ? { deck: hit.deck, freq: hit.freq } : null;
}

/**
 * 给自带资料出题时当范例的真题（回忆版）：一道单选、一道多选，都是有当事人的案例题。只取题干和选项、不带答案，
 * 只在服务端拼进给模型的提示词，不发给浏览器；回忆版没审过也可以用，因为只让模型学出题方式，不学内容。
 */
export const styleSamples = (): StyleSample[] => pickStyleSamples((exam as unknown as ContentDeck).questions);

/** 按题号找题（AI 追问用）：写了题库就在那份里找，没写就在所有公共题库里找 */
export function findQuestion(deckId: unknown, questionId: unknown): { deck: ContentDeck; question: ContentQuestion } | null {
  if (typeof questionId !== 'string') return null;
  for (const p of prepared) {
    if (typeof deckId === 'string' && deckId && p.deck.id !== deckId) continue;
    const question = p.deck.questions.find((q) => q.id === questionId);
    if (question) return { deck: p.deck, question };
  }
  return null;
}
