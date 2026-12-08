import type { Deck, KpProgress, TierRule } from './types.ts';

/**
 * 「再来一轮」的考点顺序。
 *   errors（默认）：严格按答错次数从多到少；次数相同的，档位高的在前，再按多久没碰（久的在前），最后按原顺序。
 *   smart：综合分 = 0.5 × 错误次数 + 0.2 × 错误率 + 0.15 × 档位 + 0.15 × 多久没碰，四项都先归一化到 0–1。
 * 用户要的是「按出错多到少」，所以 errors 是默认；综合排序可能让错得少的排到前面，只作为可选项。
 */
export function orderForNextRound(
  deck: Deck,
  tiers: TierRule[],
  progress: Record<string, KpProgress>,
  mode: 'errors' | 'smart' = 'errors',
): string[] {
  const weightOf = new Map(tiers.map((t) => [t.id, t.weight]));
  const rows = deck.kps.map((kp, index) => {
    const p = progress[kp.id];
    return { id: kp.id, index, errors: p.errorCount, attempts: p.attempts, weight: weightOf.get(kp.tier) ?? 0, seen: p.lastSeenAt ?? 0 };
  });

  if (mode === 'errors') {
    rows.sort((a, b) => b.errors - a.errors || b.weight - a.weight || a.seen - b.seen || a.index - b.index);
    return rows.map((r) => r.id);
  }

  const span = (values: number[]) => ({ min: Math.min(...values), range: Math.max(...values) - Math.min(...values) || 1 });
  const e = span(rows.map((r) => r.errors));
  const w = span(rows.map((r) => r.weight));
  const s = span(rows.map((r) => r.seen));
  const score = (r: (typeof rows)[number]) =>
    0.5 * ((r.errors - e.min) / e.range) +
    0.2 * (r.attempts ? r.errors / r.attempts : 0) +
    0.15 * ((r.weight - w.min) / w.range) +
    0.15 * (1 - (r.seen - s.min) / s.range);
  rows.sort((a, b) => score(b) - score(a) || a.index - b.index);
  return rows.map((r) => r.id);
}
