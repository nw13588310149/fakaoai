import type { Deck, TierRule } from './types.ts';

export interface DeckProblem {
  /** error = 不能上线；warn = 能跑，但达不到这一档的过关要求 */
  level: 'error' | 'warn';
  where: string;
  message: string;
}

/**
 * 题库进库前的检查。引擎默认题库是过了这一关的：
 *   每个考点要有题；题的主考点、选项的考点要存在；单选和判断恰好一个正确项，多选至少两个；
 *   考点的题数、题型数要够这一档的过关要求（不够时引擎会按实际数量放行，所以只报 warn）。
 */
export function validateDeck(deck: Deck, tiers: TierRule[]): DeckProblem[] {
  const problems: DeckProblem[] = [];
  const kpIds = new Set<string>();
  const tierOf = new Map(tiers.map((t) => [t.id, t]));

  for (const kp of deck.kps) {
    if (kpIds.has(kp.id)) problems.push({ level: 'error', where: kp.id, message: '考点编号重复' });
    kpIds.add(kp.id);
    if (!tierOf.has(kp.tier)) problems.push({ level: 'error', where: kp.id, message: `没有这个档位：${kp.tier}` });
  }

  const questionIds = new Set<string>();
  for (const q of deck.questions) {
    if (questionIds.has(q.id)) problems.push({ level: 'error', where: q.id, message: '题目编号重复' });
    questionIds.add(q.id);
    if (!kpIds.has(q.primaryKpId)) problems.push({ level: 'error', where: q.id, message: `主考点不存在：${q.primaryKpId}` });
    if (!q.options.some((o) => o.kpId === q.primaryKpId)) problems.push({ level: 'error', where: q.id, message: '没有任何选项考它的主考点' });
    const optionIds = new Set<string>();
    for (const o of q.options) {
      if (optionIds.has(o.id)) problems.push({ level: 'error', where: q.id, message: `选项编号重复：${o.id}` });
      optionIds.add(o.id);
      if (!kpIds.has(o.kpId)) problems.push({ level: 'error', where: q.id, message: `选项 ${o.id} 的考点不存在：${o.kpId}` });
    }
    const right = q.options.filter((o) => o.correct).length;
    if ((q.type === 'single' || q.type === 'judge') && right !== 1) problems.push({ level: 'error', where: q.id, message: `单选和判断题要恰好 1 个正确项，现在是 ${right} 个` });
    if (q.type === 'judge' && q.options.length !== 2) problems.push({ level: 'error', where: q.id, message: '判断题要恰好 2 个选项' });
    if (q.type === 'multi' && right < 2) problems.push({ level: 'error', where: q.id, message: `多选题至少 2 个正确项，现在是 ${right} 个` });
    if (q.type === 'indefinite' && right < 1) problems.push({ level: 'error', where: q.id, message: '不定项至少 1 个正确项' });
  }

  for (const kp of deck.kps) {
    const mine = deck.questions.filter((q) => q.primaryKpId === kp.id);
    const rule = tierOf.get(kp.tier);
    if (!mine.length) {
      problems.push({ level: 'error', where: kp.id, message: '这个考点没有题' });
      continue;
    }
    if (!rule) continue;
    if (mine.length < rule.passes) problems.push({ level: 'warn', where: kp.id, message: `过关要 ${rule.passes} 道题，只有 ${mine.length} 道` });
    const types = new Set(mine.map((q) => q.type)).size;
    if (rule.distinctTypes && types < rule.passes) problems.push({ level: 'warn', where: kp.id, message: `过关要 ${rule.passes} 种题型，只有 ${types} 种` });
  }
  return problems;
}
