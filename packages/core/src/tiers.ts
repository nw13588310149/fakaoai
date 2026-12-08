import type { Deck, TierRule } from './types.ts';

/**
 * 公共库用的四档分级（自己的名字和标准，不沿用机构的 ABCDE）：
 *   必拿 = 近十年真题高频，且主观题也考；常考 = 客观题高频；选学 = 中频；可放 = 低频。
 * 过关条件：必拿要确定地答对 2 道不同题型的题，常考要 2 道，选学和可放 1 道。
 */
export const DEFAULT_TIERS: TierRule[] = [
  { id: 'must', label: '必拿', weight: 4, passes: 2, distinctTypes: true, skippable: false },
  { id: 'core', label: '常考', weight: 3, passes: 2, distinctTypes: false, skippable: false },
  { id: 'opt', label: '选学', weight: 2, passes: 1, distinctTypes: false, skippable: true },
  { id: 'skip', label: '可放', weight: 1, passes: 1, distinctTypes: false, skippable: true },
];

export function ruleOf(deck: Deck, tiers: TierRule[], kpId: string): TierRule {
  const kp = deck.kps.find((k) => k.id === kpId);
  const rule = kp && tiers.find((t) => t.id === kp.tier);
  if (!rule) throw new Error(`考点 ${kpId} 没有对应的分级规则`);
  return rule;
}
