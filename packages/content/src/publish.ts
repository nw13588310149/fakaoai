import type { ContentDeck, Review, ReviewCount } from './types.ts';

/**
 * 可以给考生用的内容。
 * 公共库只放人工审过的：考点已审，题已审，而且题里每个选项涉及的考点也都已审；
 * 审过的题一道都没有的考点不放（引擎要求每个考点至少有一道题）。
 * 用户自带的资料是本人的私有数据，原样返回，由界面标明「AI 生成，可能有误」。
 */
export function publishable(deck: ContentDeck): ContentDeck {
  if (deck.visibility !== 'public') return deck;
  let kps = deck.kps.filter((kp) => kp.review.status === 'approved');
  let questions = deck.questions.filter((q) => q.review.status === 'approved');
  /* 去掉一个考点可能让别的题失去依据，所以反复筛到不再变化为止 */
  for (;;) {
    const kpIds = new Set(kps.map((kp) => kp.id));
    const keptQuestions = questions.filter((q) => kpIds.has(q.primaryKpId) && q.options.every((o) => kpIds.has(o.kpId)));
    const used = new Set(keptQuestions.map((q) => q.primaryKpId));
    const keptKps = kps.filter((kp) => used.has(kp.id));
    if (keptQuestions.length === questions.length && keptKps.length === kps.length) break;
    questions = keptQuestions;
    kps = keptKps;
  }
  return { ...deck, kps, questions };
}

/** 考点和题各有多少待审、已审、不能用 */
export function reviewStats(deck: ContentDeck): { kps: ReviewCount; questions: ReviewCount } {
  const count = (items: { review: Review }[]): ReviewCount => {
    const n: ReviewCount = { pending: 0, approved: 0, rejected: 0 };
    for (const item of items) n[item.review.status]++;
    return n;
  };
  return { kps: count(deck.kps), questions: count(deck.questions) };
}
