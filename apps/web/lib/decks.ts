/*
 * 只在服务端用：公共题库的登记处。读题库，按审核状态筛好，再交给页面和接口。
 * 带 'use client' 的组件和它们引用的文件不要导入这个文件，也不要直接导入题库 JSON：
 * 那样整份题库（包括没审过的题）会被打进发给浏览器的代码里。页面只拿到题库的清单，题库内容走 /api/deck 按需取。
 *
 * 两类题库：
 *   小题库（样本题、回忆版真题）直接 import，随代码打包；
 *   机构题按板块拆成多份（packages/content/decks/mock/，scripts/build-mock-deck.mjs 生成，合计 70 MB 上下），
 *   不 import：清单读 manifest.json，某一份要用时才从磁盘读进来并缓存。整份一起打包会把开发服务器拖到 2 GB 以上。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { publishable, validateContent } from '@fakao/content';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import civil from '@fakao/content/decks/civil-general.json';
import exam from '@fakao/content/decks/exam-recall.json';
import mockManifest from '@fakao/content/decks/mock/manifest.json';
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

interface Prepared {
  deck: ContentDeck;
  meta: DeckMeta;
  freq: Record<string, KpFreq> | null;
}

/* 内部试用时给整份，否则只给人工审过的内容；校验有错误的、筛完没有考点的题库不上架 */
function prepare(raw: ContentDeck, blurb: string): Prepared | null {
  const deck = PREVIEW ? raw : publishable(raw);
  if (!deck.kps.length || validateContent(deck).some((p) => p.level === 'error')) return null;
  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
  return {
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
  };
}

const small: Prepared[] = [
  prepare(civil as unknown as ContentDeck, '按民法典条文原创的样本题，每个考点附法条原文。'),
  prepare(exam as unknown as ContentDeck, '2024 到 2026 年考生回忆版真题，按科目分站。官方不公布真题，题干可能和原卷有出入。'),
].filter((p): p is Prepared => p !== null);

/* ---------- 机构题：清单常驻，内容按需读 ---------- */
interface MockEntry {
  id: string;
  file: string;
  title: string;
  blurb: string;
  kps: number;
  questions: number;
  approvedKps: number;
  approvedQuestions: number;
}
const MOCK_ENTRIES = (mockManifest as unknown as { decks: MockEntry[] }).decks;
/* 网页是在 apps/web 下构建和启动的，共用包在项目根目录的 packages/ 下（和 lib/library.ts 读 data/ 一样） */
const MOCK_DIR = process.env.FAKAO_MOCK_DIR || path.join(process.cwd(), '..', '..', 'packages', 'content', 'decks', 'mock');
const mockCache = new Map<string, Prepared | null>();

function loadMock(entry: MockEntry): Prepared | null {
  if (mockCache.has(entry.id)) return mockCache.get(entry.id)!;
  let prepared: Prepared | null = null;
  try {
    const raw = JSON.parse(readFileSync(path.join(MOCK_DIR, entry.file), 'utf8')) as ContentDeck;
    prepared = prepare(raw, entry.blurb);
  } catch (err) {
    console.error(`机构题库 ${entry.id} 读不出来`, err);
  }
  mockCache.set(entry.id, prepared);
  return prepared;
}

/* 清单不读题库内容：不开内部试用时，没有审过的考点就不上架（publishable 筛完会是空的） */
const mockMeta = (e: MockEntry): DeckMeta | null => {
  const kps = PREVIEW ? e.kps : e.approvedKps;
  const questions = PREVIEW ? e.questions : e.approvedQuestions;
  if (!kps) return null;
  return { id: e.id, title: e.title, blurb: e.blurb, kps, questions, pending: PREVIEW ? e.approvedQuestions < e.questions : false, recall: false, mock: true };
};

/** 可以给考生用的公共题库清单 */
export const catalog = (): DeckMeta[] => [...small.map((p) => p.meta), ...MOCK_ENTRIES.map(mockMeta).filter((m): m is DeckMeta => m !== null)];

function preparedOf(id: string): Prepared | null {
  const hit = small.find((p) => p.deck.id === id);
  if (hit) return hit;
  const entry = MOCK_ENTRIES.find((e) => e.id === id);
  return entry && mockMeta(entry) ? loadMock(entry) : null;
}

/** 取一份公共题库（已经按审核状态筛过），连同各考点的考频。没有这份返回 null */
export function publicDeck(id: string): { deck: ContentDeck; freq: Record<string, KpFreq> | null } | null {
  const hit = preparedOf(id);
  return hit ? { deck: hit.deck, freq: hit.freq } : null;
}

/**
 * 给自带资料出题时当范例的真题（回忆版）：一道单选、一道多选，都是有当事人的案例题。只取题干和选项、不带答案，
 * 只在服务端拼进给模型的提示词，不发给浏览器；回忆版没审过也可以用，因为只让模型学出题方式，不学内容。
 */
export const styleSamples = (): StyleSample[] => pickStyleSamples((exam as unknown as ContentDeck).questions);

/**
 * 按题号找题（AI 追问用）。写了题库就只在那份里找；没写就在小题库和已经读进来的机构题库里找，
 * 不为了找一道题把所有机构题库都读进内存。
 */
export function findQuestion(deckId: unknown, questionId: unknown): { deck: ContentDeck; question: ContentQuestion } | null {
  if (typeof questionId !== 'string') return null;
  const pool: Prepared[] =
    typeof deckId === 'string' && deckId
      ? [preparedOf(deckId)].filter((p): p is Prepared => p !== null)
      : [...small, ...[...mockCache.values()].filter((p): p is Prepared => p !== null)];
  for (const p of pool) {
    const question = p.deck.questions.find((q) => q.id === questionId);
    if (question) return { deck: p.deck, question };
  }
  return null;
}
