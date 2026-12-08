/*
 * 闯关地图的计算：把一份题库的考点排成一站一站的关卡，算出每一关现在的样子。
 * 一关就是一个考点。关卡的状态完全来自引擎记的进度（@fakao/core），这里不改规则，只翻译成界面要画的东西。有测试。
 */
import type { KpProgress, RoundState } from '@fakao/core';
import type { ContentDeck, ContentKp, ContentQuestion } from '@fakao/content';

/**
 * new 还没碰过 / open 做过，还差几道 / weak 刚答错，等回马枪 / done 消灭了 / skipped 这一轮不练
 */
export type NodeState = 'new' | 'open' | 'weak' | 'done' | 'skipped';

export interface JourneyNode {
  kp: ContentKp;
  state: NodeState;
  /** 0 到 3 颗星：消灭 1 颗，隔天抽查过关 2 颗，抽查过了三次 3 颗 */
  stars: 0 | 1 | 2 | 3;
  /** 到了该抽查的时候 */
  due: boolean;
  /** 这一轮已经确定地答对几道、一共要几道 */
  passes: number;
  need: number;
  errors: number;
}

export interface JourneyStage {
  title: string;
  nodes: JourneyNode[];
  /** 这一站消灭了几个、一共要消灭几个（这一轮不练的不算） */
  done: number;
  total: number;
}

/** 一个考点拿到几颗星 */
export function starsOf(p: KpProgress | undefined): 0 | 1 | 2 | 3 {
  if (!p || p.status !== 'MASTERED') return 0;
  if (!p.confirmed) return 1;
  return (p.recheckStage ?? 0) >= 3 ? 3 : 2;
}

function nodeOf(kp: ContentKp, deck: ContentDeck, round: RoundState | null, now: number): JourneyNode {
  const p = round?.progress[kp.id];
  const rule = deck.tiers.find((t) => t.id === kp.tier);
  const mine = deck.questions.filter((q) => q.primaryKpId === kp.id).length;
  const need = Math.max(1, Math.min(rule?.passes ?? 1, mine));
  let state: NodeState = 'new';
  if (p) {
    if (p.status === 'MASTERED') state = 'done';
    else if (p.status === 'SKIPPED') state = 'skipped';
    else if (p.status === 'STRUGGLING') state = 'weak';
    else if (p.status === 'VERIFYING' || p.status === 'EXPOSED') state = 'open';
  }
  return {
    kp,
    state,
    stars: starsOf(p),
    due: Boolean(p && p.status === 'MASTERED' && p.recheckDue != null && p.recheckDue <= now),
    passes: state === 'done' ? need : Math.min(p?.passedQuestionIds.length ?? 0, need),
    need,
    errors: p?.errorCount ?? 0,
  };
}

/**
 * 把考点分成几站。考点写了所属科目的，按科目分（按题库里首次出现的顺序）；都没写的，按档位分（权重大的在前）。
 * 站内按题库里的顺序：地图的位置不随轮次变，考生记得住哪一关在哪。
 */
export function journey(deck: ContentDeck, round: RoundState | null, now: number): JourneyStage[] {
  const grouped = deck.kps.some((kp) => kp.group);
  const titles: string[] = [];
  const byTitle = new Map<string, ContentKp[]>();
  const put = (title: string, kp: ContentKp): void => {
    if (!byTitle.has(title)) {
      titles.push(title);
      byTitle.set(title, []);
    }
    byTitle.get(title)?.push(kp);
  };
  if (grouped) {
    for (const kp of deck.kps) put(kp.group ?? '其他', kp);
  } else {
    for (const tier of [...deck.tiers].sort((a, b) => b.weight - a.weight)) for (const kp of deck.kps.filter((k) => k.tier === tier.id)) put(`${tier.label}档`, kp);
  }
  return titles.map((title) => {
    const nodes = (byTitle.get(title) ?? []).map((kp) => nodeOf(kp, deck, round, now));
    const counted = nodes.filter((n) => n.state !== 'skipped');
    return { title, nodes, done: counted.filter((n) => n.state === 'done').length, total: counted.length };
  });
}

/** 整份题库一共拿了几颗星、最多能拿几颗 */
export function starTotals(stages: readonly JourneyStage[]): { got: number; max: number } {
  const nodes = stages.flatMap((s) => s.nodes);
  return { got: nodes.reduce((n, node) => n + node.stars, 0), max: nodes.length * 3 };
}

/**
 * 点地图上的某一关「挑战这一关」时出哪道题：先出这一轮还没出过的，其次是还没答对过的题型；都出过了就从头来。
 * avoid = 刚做过的那道，尽量不要紧接着再出。这个考点没有题返回 null。
 */
export function pickForKp(deck: ContentDeck, round: RoundState | null, kpId: string, avoid?: string): ContentQuestion | null {
  const all = deck.questions.filter((q) => q.primaryKpId === kpId);
  if (!all.length) return null;
  const p = round?.progress[kpId];
  const score = (q: ContentQuestion): number =>
    (p?.usedQuestionIds.includes(q.id) ? -2 : 0) + (p?.passedQuestionIds.includes(q.id) ? -3 : 0) + (p?.passedTypes.includes(q.type) ? 0 : 1) + (q.id === avoid ? -10 : 0);
  return all.reduce((best, q) => (score(q) > score(best) ? q : best));
}

/** 专练一关最多连着出几道：不超过这一关的题数，也不超过 3 道 */
export const practiceLimit = (deck: ContentDeck, kpId: string): number => Math.min(3, deck.questions.filter((q) => q.primaryKpId === kpId).length);
