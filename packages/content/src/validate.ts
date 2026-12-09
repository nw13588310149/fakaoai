import { validateDeck } from '../../core/src/index.ts';
import type { DeckProblem } from '../../core/src/index.ts';
import { flattenMindmap } from './mindmap.ts';
import type { ContentDeck, Review } from './types.ts';

const STATUSES = ['pending', 'approved', 'rejected'];
const SOURCE_KINDS = ['statute', 'case', 'user', 'exam'];
const blank = (value: unknown): boolean => typeof value !== 'string' || !value.trim();

function checkReview(review: Review | undefined, where: string, problems: DeckProblem[]): void {
  if (!review || !STATUSES.includes(review.status)) {
    problems.push({ level: 'error', where, message: '审核状态要是 pending、approved、rejected 之一' });
    return;
  }
  if (typeof review.aiGenerated !== 'boolean') problems.push({ level: 'error', where, message: '没有写明是不是 AI 生成的' });
}

/**
 * 内容进库前的检查。先看结构（缺了列表就没法往下查），再过引擎的 validateDeck，最后查内容层面的要求：
 *   每个选项要有文字、有「为什么」、对得上所属考点导图里的一个节点（答错时标红的依据）；
 *   导图节点编号在一个考点里不能重复；按法条写的考点要绑定法条；
 *   考点和题都要写明审核状态和是不是 AI 生成的；公共库不能用用户自带的资料；
 *   来自回忆版真题的题要写明是哪一年的。
 * error = 不能进库；warn = 能用，但有缺口。
 */
export function validateContent(deck: ContentDeck): DeckProblem[] {
  const problems: DeckProblem[] = [];
  const error = (where: string, message: string): void => {
    problems.push({ level: 'error', where, message });
  };
  const warn = (where: string, message: string): void => {
    problems.push({ level: 'warn', where, message });
  };

  let broken = false;
  if (!Array.isArray(deck.tiers) || !deck.tiers.length) {
    error('题库', '没有分级方案');
    broken = true;
  }
  if (!Array.isArray(deck.kps) || !Array.isArray(deck.questions)) {
    error('题库', '缺考点列表或题目列表');
    broken = true;
  } else {
    for (const q of deck.questions) {
      if (!Array.isArray(q.options)) {
        error(q.id, '没有选项');
        broken = true;
      }
    }
  }
  if (broken) return problems;

  if (blank(deck.id)) error('题库', '没有编号');
  if (blank(deck.title)) error('题库', '没有标题');
  if (deck.visibility !== 'public' && deck.visibility !== 'private') error('题库', 'visibility 要是 public 或 private');
  if (blank(deck.lawVersion)) error('题库', '没有写法条版本');
  const tierIds = new Set<string>();
  for (const tier of deck.tiers) {
    if (tierIds.has(tier.id)) error('题库', `档位编号重复：${tier.id}`);
    tierIds.add(tier.id);
  }

  problems.push(...validateDeck(deck, deck.tiers));

  const nodesOf = new Map<string, Set<string>>();
  for (const kp of deck.kps) {
    if (blank(kp.title)) error(kp.id, '没有标题');
    if (blank(kp.summary)) error(kp.id, '没有一句话结论');

    const nodeIds = new Set<string>();
    if (!kp.mindmap || blank(kp.mindmap.id)) {
      error(kp.id, '没有导图');
    } else {
      for (const node of flattenMindmap(kp.mindmap)) {
        if (nodeIds.has(node.id)) error(kp.id, `导图节点编号重复：${node.id}`);
        nodeIds.add(node.id);
        if (blank(node.text)) error(kp.id, `导图节点 ${node.id} 没有文字`);
      }
    }
    nodesOf.set(kp.id, nodeIds);

    const kind = kp.source?.kind;
    if (typeof kind !== 'string' || !SOURCE_KINDS.includes(kind)) error(kp.id, '来源要是 statute、case、user、exam 之一');
    if (kp.group !== undefined && blank(kp.group)) error(kp.id, '写了所属科目就不能是空的');
    if (kind === 'user' && deck.visibility === 'public') error(kp.id, '公共库不能用用户自带的资料');
    if (kind === 'user' && blank(kp.source.excerpt)) error(kp.id, '自带资料生成的考点要附原文摘录');

    const refs = Array.isArray(kp.lawRefs) ? kp.lawRefs : [];
    if (kind === 'statute' && !refs.length) error(kp.id, '按法条写的考点要绑定法条');
    for (const ref of refs) {
      if (blank(ref.law) || blank(ref.article)) error(kp.id, '法条引用要写明哪部法、第几条');
      else if (deck.visibility === 'public' && blank(ref.text)) warn(kp.id, `${ref.law}${ref.article}没有附条文原文`);
    }
    checkReview(kp.review, kp.id, problems);
  }

  for (const q of deck.questions) {
    if (blank(q.stem)) error(q.id, '没有题干');
    const origin = q.origin;
    if (origin !== undefined) {
      const okKind = origin?.kind === 'recall' || origin?.kind === 'mock';
      if (!okKind) error(q.id, '出处要么是考生回忆版真题（recall），要么是机构模拟题（mock）');
      else if (!Number.isInteger(origin.year) || origin.year < 2002) error(q.id, '出处要写明是哪一年的');
      else if (origin.kind === 'mock') {
        /* 模拟题不写机构和套次就没法标来源，等于把机构题当自己出的题 */
        if (blank(origin.institution)) error(q.id, '机构模拟题要写明是哪家机构出的');
        if (blank(origin.series)) error(q.id, '机构模拟题要写明是哪一套（期次/卷别）');
        if (blank(origin.url)) warn(q.id, '机构模拟题没有附原文链接，核对不了出处');
      }
    }
    if (q.difficulty !== undefined && ![1, 2, 3].includes(q.difficulty)) error(q.id, '难度要是 1、2、3 之一');
    for (const o of q.options) {
      if (blank(o.text)) error(q.id, `选项 ${o.id} 没有文字`);
      if (blank(o.why)) error(q.id, `选项 ${o.id} 没有写为什么对或错`);
      const nodeId = o.nodeId;
      const nodes = nodesOf.get(o.kpId);
      if (typeof nodeId !== 'string' || !nodeId.trim()) warn(q.id, `选项 ${o.id} 没有对应的导图节点，答错时标不出来`);
      else if (nodes && !nodes.has(nodeId)) error(q.id, `选项 ${o.id} 的导图节点 ${nodeId} 在考点 ${o.kpId} 的导图里找不到`);
    }
    checkReview(q.review, q.id, problems);
  }
  return problems;
}
