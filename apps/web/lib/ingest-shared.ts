/*
 * 自带资料：浏览器和服务端都要用的部分（类型、限制、把生成的考点组装成题库）。
 * 给模型的提示词和对模型输出的检查在 lib/ingest.ts，只在服务端用。
 */
import { DEFAULT_TIERS } from '@fakao/core';
import type { QuestionType } from '@fakao/core';
import type { ContentDeck, Difficulty, MindmapNode } from '@fakao/content';

export const INGEST_LIMITS = {
  /** 一次导入的资料最多多少字 */
  textChars: 30000,
  /** 资料至少要有多少字才切得出考点 */
  minTextChars: 80,
  /** 一次导入最多切几个考点 */
  maxKps: 12,
  /** 一个考点对应的原文最多、最少多少字 */
  sectionChars: 4000,
  minSectionChars: 40,
  /** 上传的文件最大多少字节 */
  fileBytes: 3 * 1024 * 1024,
};

/** 切出来的一个考点：名字，和它在资料里对应的那一段原文（逐字取自资料） */
export interface OutlineItem {
  title: string;
  section: string;
}

export interface GeneratedOption {
  text: string;
  correct: boolean;
  nodeId: string;
  why: string;
}
export interface GeneratedQuestion {
  type: QuestionType;
  stem: string;
  options: GeneratedOption[];
  /** 审稿对照真题打的难度；没打就不写，界面上改用估算 */
  difficulty?: Difficulty;
}
/** 一个考点生成并检查完以后的结果 */
export interface GeneratedKp {
  title: string;
  summary: string;
  mindmap: MindmapNode;
  /** 这个考点对应的资料原文 */
  excerpt: string;
  questions: GeneratedQuestion[];
}
/** 被丢掉的题：invalid 格式不合规 / unsupported 在原文里找不到依据 / disagreed 另一个模型做出来的答案不一样 / rejected 审稿没过（答案或解析站不住、题干有歧义） */
export interface Dropped {
  invalid: number;
  unsupported: number;
  disagreed: number;
  rejected: number;
}

const LETTERS = 'ABCDEFGH';

/** 把生成好的考点组装成一份私有题库。全部标「待审」「AI 生成」，来源记为用户自带的资料并附原文 */
export function assembleDeck(title: string, items: readonly GeneratedKp[], now: number): ContentDeck {
  const kps = items.map((item, i) => ({ ...item, id: `k${i + 1}` }));
  return {
    id: `my-${now.toString(36)}`,
    title: title.trim() || '我的资料',
    visibility: 'private',
    lawVersion: '用户自带的资料',
    notes: '由 AI 根据用户自带的资料生成，可能有误。只存在用户自己的设备上。',
    tiers: DEFAULT_TIERS,
    kps: kps.map((kp) => ({
      id: kp.id,
      /* 资料自己的分级还不会识别，先统一按「常考」档的要求：确定地答对 2 道 */
      tier: 'core',
      title: kp.title,
      summary: kp.summary,
      mindmap: kp.mindmap,
      lawRefs: [],
      source: { kind: 'user' as const, excerpt: kp.excerpt },
      review: { status: 'pending' as const, aiGenerated: true },
    })),
    questions: kps.flatMap((kp) =>
      kp.questions.map((q, j) => ({
        id: `${kp.id}-q${j + 1}`,
        type: q.type,
        primaryKpId: kp.id,
        stem: q.stem,
        options: q.options.map((o, n) => ({ id: LETTERS[n] ?? String(n + 1), text: o.text, correct: o.correct, kpId: kp.id, nodeId: o.nodeId, why: o.why })),
        ...(q.difficulty ? { difficulty: q.difficulty } : {}),
        review: { status: 'pending' as const, aiGenerated: true },
      })),
    ),
  };
}
