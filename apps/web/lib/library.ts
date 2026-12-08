/*
 * 只在服务端用：读项目根目录下的资料库 data/（法条原文、官方公布的考试信息、考频统计）。
 * 资料库的结构和来源见 docs/05-资料库交接说明.md 和 data/sources.json。这里只读，不改。
 * 回忆版真题（data/exams/）的题目文字不在这里读：这里只用它统计出来的「哪一年考了哪一条」（data/freq/）。
 * 整理成题库的那部分真题在 packages/content/decks/exam-recall.json，由 lib/decks.ts 按审核状态筛过再给浏览器。
 * 资料库不在（比如只拿到了代码）时，这些函数返回空，页面上对应的入口不显示。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { articleNumber } from './law-search.ts';
import type { Article } from './law-search.ts';

/* 网页是在 apps/web 下构建和启动的，资料库在项目根目录 */
const DATA_DIR = process.env.FAKAO_DATA_DIR || path.join(process.cwd(), '..', '..', 'data');

const cache = new Map<string, unknown>();
function readData<T>(rel: string): T | null {
  if (cache.has(rel)) return cache.get(rel) as T;
  try {
    const value = JSON.parse(readFileSync(path.join(DATA_DIR, rel), 'utf8')) as T;
    cache.set(rel, value);
    return value;
  } catch {
    return null;
  }
}

export interface ArticleFreq {
  /** 样本里考到这一条的题数 */
  count: number;
  years: number[];
  /** 考到时的考点名（模型标的） */
  topics: string[];
}
interface FreqFile {
  generatedAt: string;
  note: string;
  sample: Record<string, number>;
  tagged: number;
  withArticles: number;
  bySubject: Record<string, Record<string, number>>;
  byArticle: Record<string, Record<string, ArticleFreq>>;
  /** 逐题的标注：哪一年、哪部法、哪几条（不含题目文字） */
  items: { year: number; law: string | null; articles: number[] }[];
}
const freqFile = (): FreqFile | null => readData<FreqFile>('freq/objective.json');

/** 某部法里「条号 → 考过几次、哪几年」。没有统计返回空对象 */
export const articleFreq = (lawId: string): Record<string, ArticleFreq> => freqFile()?.byArticle[lawId] ?? {};

export interface LawMeta {
  id: string;
  title: string;
  /** 简称，比如「民法典」 */
  short: string;
  version: string;
  /** 原文的出处 */
  source: string;
  sourceName: string;
  articleCount: number;
  /** 已知的正常缺条（比如刑法第 199 条已被删除） */
  knownGaps: string | null;
  fetchedAt: string;
  /** 考频样本里考到了这部法的几条 */
  tested: number;
}

export function listLaws(): LawMeta[] {
  const index = readData<{ laws: Omit<LawMeta, 'tested'>[] }>('law/index.json');
  if (!index || !Array.isArray(index.laws)) return [];
  return index.laws.map((l) => ({
    id: l.id,
    title: l.title,
    short: l.short || l.title,
    version: l.version,
    source: l.source,
    sourceName: l.sourceName,
    articleCount: l.articleCount,
    knownGaps: l.knownGaps ?? null,
    fetchedAt: l.fetchedAt,
    tested: Object.keys(articleFreq(l.id)).length,
  }));
}

/** 读一部法的全部条文。编号只认索引里有的（不拿浏览器传来的字去拼文件路径） */
export function loadLaw(id: string): { meta: LawMeta; articles: Article[] } | null {
  const meta = listLaws().find((l) => l.id === id);
  if (!meta) return null;
  const file = readData<{ articles: Article[] }>(`law/${meta.id}.json`);
  return file && Array.isArray(file.articles) ? { meta, articles: file.articles } : null;
}

export interface ExamInfo {
  /** 官方公告里的考试结构 */
  structure: { objective: string; subjective: string; paper1: string; paper2: string; source: string };
  /** 全国合格分数线 */
  scoreLines: { objective: number; subjective: number } | null;
  /** 近几年的时间安排，新的在前 */
  schedule: { year: string; signup: string; objective: string; subjective: string }[];
  /** 考频样本的概况：每年样本多少题、各科出现多少题 */
  freq: { note: string; generatedAt: string; sample: Record<string, number>; subjects: { subject: string; total: number }[] } | null;
}

interface SourcesFile {
  syllabus?: {
    examStructure?: Partial<ExamInfo['structure']>;
    scoreLines?: { objective?: { national?: number }; subjective?: { national?: number } };
    schedule?: Record<string, { signup?: string; objective?: string; subjective?: string }>;
  };
}

export function examInfo(): ExamInfo | null {
  const s = readData<SourcesFile>('sources.json')?.syllabus;
  const st = s?.examStructure;
  if (!st?.objective || !st.subjective) return null;
  const lines = s?.scoreLines;
  const freq = freqFile();
  return {
    structure: { objective: st.objective, subjective: st.subjective, paper1: st.paper1 ?? '', paper2: st.paper2 ?? '', source: st.source ?? '' },
    scoreLines: lines?.objective?.national && lines.subjective?.national ? { objective: lines.objective.national, subjective: lines.subjective.national } : null,
    schedule: Object.entries(s?.schedule ?? {})
      .map(([year, v]) => ({ year, signup: v.signup ?? '', objective: v.objective ?? '', subjective: v.subjective ?? '' }))
      .sort((a, b) => Number(b.year) - Number(a.year)),
    freq: freq
      ? {
          note: freq.note,
          generatedAt: freq.generatedAt,
          sample: freq.sample,
          subjects: Object.entries(freq.bySubject)
            .map(([subject, years]) => ({ subject, total: Object.values(years).reduce((a, b) => a + b, 0) }))
            .sort((a, b) => b.total - a.total),
        }
      : null,
  };
}

/** 一个考点绑定的法条，在考频样本里一共考过几次、哪几年 */
export interface KpFreq {
  count: number;
  years: number[];
}

/** 给公共题库的每个考点算考频：按它绑定的法条（哪部法、第几条）去对统计。返回 null = 没有考频统计 */
export function kpFrequencies(kps: readonly { id: string; lawRefs: readonly { law: string; article: string }[] }[]): Record<string, KpFreq> | null {
  const freq = freqFile();
  if (!freq || !Array.isArray(freq.items)) return null;
  const laws = listLaws();
  const out: Record<string, KpFreq> = {};
  for (const kp of kps) {
    /* 这个考点绑定了哪些条：「法律编号|条号」 */
    const bound = new Set<string>();
    for (const ref of kp.lawRefs) {
      const law = laws.find((l) => l.short === ref.law || l.title === ref.law || l.title === `中华人民共和国${ref.law}`);
      const no = articleNumber(ref.article);
      if (law && no) bound.add(`${law.id}|${no}`);
    }
    /* 按题数：一道题考了这个考点的两条，只算一次 */
    const hits = freq.items.filter((item) => item.law && item.articles.some((no) => bound.has(`${item.law}|${no}`)));
    out[kp.id] = { count: hits.length, years: [...new Set(hits.map((h) => h.year))].sort((a, b) => a - b) };
  }
  return out;
}
