/* 界面用到的纯计算：不碰浏览器，也不含刷题规则（规则全在 @fakao/core）。这里的函数都有测试。 */
import { remaining, startRound } from '@fakao/core';
import type { KpStatus, Option, QuestionType, RoundState } from '@fakao/core';
import { flattenMindmap, pathToNode } from '@fakao/content';
import type { ContentDeck, ContentKp, ContentQuestion, Difficulty } from '@fakao/content';

export const DAY = 24 * 60 * 60 * 1000;

export const TYPE_LABEL: Record<QuestionType, string> = { single: '单选题', multi: '多选题', indefinite: '不定项', judge: '判断题' };
export const TYPE_HINT: Record<QuestionType, string> = { single: '选一个', multi: '至少选两个', indefinite: '选一个或多个', judge: '判断对错' };
export const STATUS_LABEL: Record<KpStatus, string> = {
  UNSEEN: '还没做',
  EXPOSED: '做过，还没过',
  STRUGGLING: '答错了，等回马枪',
  VERIFYING: '对了一次，待复核',
  MASTERED: '已消灭',
  SKIPPED: '这一轮不练',
};

export function indexDeck(deck: ContentDeck) {
  return {
    kp: new Map(deck.kps.map((k) => [k.id, k])),
    question: new Map(deck.questions.map((q) => [q.id, q])),
    tier: new Map(deck.tiers.map((t) => [t.id, t])),
  };
}
export type DeckIndex = ReturnType<typeof indexDeck>;

/** 导图上要标的节点：hit = 判错的选项对应的节点；path = 从根到这些节点一路上的节点，把失分的那一支整条标出来 */
export function highlight(kp: ContentKp, nodeIds: readonly string[]): { hit: Set<string>; path: Set<string> } {
  const hit = new Set<string>();
  const path = new Set<string>();
  for (const id of nodeIds) {
    const route = pathToNode(kp.mindmap, id);
    if (!route.length) continue;
    hit.add(id);
    for (const step of route) path.add(step);
  }
  return { hit, path };
}

/** 导图上某个节点的文字，找不到返回空串。用来在选项下面写明「这个选项考的是导图上的哪一节」 */
export function nodeText(kp: ContentKp | undefined, nodeId: string | undefined): string {
  if (!kp || !nodeId) return '';
  return flattenMindmap(kp.mindmap).find((n) => n.id === nodeId)?.text ?? '';
}

/** 一道题判错的选项，按考点分组：考点 → 要标红的导图节点。这道题的主考点排最前 */
export function misjudgedByKp(question: ContentQuestion, misjudged: readonly Option[]): { kpId: string; nodeIds: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const o of misjudged) {
    const nodes = groups.get(o.kpId) ?? [];
    if (o.nodeId && !nodes.includes(o.nodeId)) nodes.push(o.nodeId);
    groups.set(o.kpId, nodes);
  }
  return [...groups.entries()]
    .map(([kpId, nodeIds]) => ({ kpId, nodeIds }))
    .sort((a, b) => Number(b.kpId === question.primaryKpId) - Number(a.kpId === question.primaryKpId));
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: '基础', 2: '中等', 3: '较难' };

const TYPE_WEIGHT: Record<QuestionType, number> = { judge: 0, single: 1, multi: 2, indefinite: 2 };

/**
 * 一道题的难度。题上标了就用标的；没标就估：题型（判断 < 单选 < 多选、不定项）加题干长短（案情越长，要认定的事实越多）。
 * 只是粗估，不是按考生的正确率统计的，界面上要写明「估算」。真题回忆版题干中位数约 80 字，按它定「真题难度」这一档。
 */
export function difficultyOf(question: ContentQuestion): { level: Difficulty; estimated: boolean } {
  if (question.difficulty === 1 || question.difficulty === 2 || question.difficulty === 3) return { level: question.difficulty, estimated: false };
  const length = question.stem.length;
  const score = TYPE_WEIGHT[question.type] + (length >= 100 ? 2 : length >= 50 ? 1 : 0);
  return { level: score <= 1 ? 1 : score <= 3 ? 2 : 3, estimated: true };
}

const RECHECK_RANK: Record<QuestionType, number> = { multi: 0, indefinite: 0, single: 1, judge: 2 };

/** 抽查出哪道题：优先多选和不定项（不容易蒙对），其次单选，最后判断；同一个考点每次抽查轮着换题 */
export function pickRecheckQuestion(deck: ContentDeck, kpId: string, turn: number): ContentQuestion {
  const pool = deck.questions.filter((q) => q.primaryKpId === kpId).sort((a, b) => RECHECK_RANK[a.type] - RECHECK_RANK[b.type]);
  if (!pool.length) throw new Error(`考点 ${kpId} 没有题`);
  const best = pool.filter((q) => RECHECK_RANK[q.type] === RECHECK_RANK[pool[0].type]);
  return best[Math.abs(turn) % best.length];
}

/** 本轮的进度数字：一共要消灭多少个考点、已经消灭几个、还剩几个 */
export function totals(round: RoundState): { total: number; done: number; left: number } {
  const total = Object.values(round.progress).filter((p) => p.status !== 'SKIPPED').length;
  const left = remaining(round);
  return { total, done: total - left, left };
}

/** 累计错过的考点，错得多的在前 */
export function mistakes(round: RoundState, deck: ContentDeck): { kp: ContentKp; errors: number }[] {
  return deck.kps
    .map((kp) => ({ kp, errors: round.progress[kp.id]?.errorCount ?? 0 }))
    .filter((x) => x.errors > 0)
    .sort((a, b) => b.errors - a.errors);
}

/** 还有几天到期（已经到期返回 0） */
export function daysUntil(due: number, now: number): number {
  return Math.max(0, Math.ceil((due - now) / DAY));
}

/** 考点页的筛选：全部 / 还没消灭的 / 已经消灭的 / 错过的 */
export type KpFilter = 'all' | 'open' | 'done' | 'wrong';
export function filterKps(deck: ContentDeck, round: RoundState | null, filter: KpFilter): ContentKp[] {
  if (filter === 'all') return deck.kps;
  return deck.kps.filter((kp) => {
    const p = round?.progress[kp.id];
    if (filter === 'wrong') return (p?.errorCount ?? 0) > 0;
    const done = p?.status === 'MASTERED';
    if (filter === 'done') return done;
    return !done && p?.status !== 'SKIPPED';
  });
}

/**
 * 从题库里去掉一道题（考生报错后，自己的题库里这道题立刻下线）。
 * 一个考点的题都没了，就连考点一起去掉，其他题里牵涉到这个考点的也跟着去掉。
 */
export function removeQuestion(deck: ContentDeck, questionId: string): ContentDeck {
  let kps = deck.kps;
  let questions = deck.questions.filter((q) => q.id !== questionId);
  for (;;) {
    const used = new Set(questions.map((q) => q.primaryKpId));
    const keptKps = kps.filter((kp) => used.has(kp.id));
    const ids = new Set(keptKps.map((kp) => kp.id));
    const keptQuestions = questions.filter((q) => ids.has(q.primaryKpId) && q.options.every((o) => ids.has(o.kpId)));
    if (keptKps.length === kps.length && keptQuestions.length === questions.length) break;
    kps = keptKps;
    questions = keptQuestions;
  }
  return { ...deck, kps, questions };
}

/**
 * 读回存着的进度时用：题库里的考点和存的对不上（题库更新过），就按现在的题库重排这一轮。
 * 累计的错误次数和抽查记录带过来，轮次不变；已经不在题库里的考点丢掉。
 */
export function fitRound(round: RoundState, deck: ContentDeck): { round: RoundState; rebuilt: boolean } {
  const ids = new Set(deck.kps.map((k) => k.id));
  const saved = Object.keys(round.progress);
  const same = saved.length === ids.size && saved.every((id) => ids.has(id)) && round.order.length === ids.size && round.order.every((id) => ids.has(id));
  if (same) return { round, rebuilt: false };
  const kept: RoundState = { ...round, progress: Object.fromEntries(Object.entries(round.progress).filter(([id]) => ids.has(id))) };
  return { round: { ...startRound(deck, deck.tiers, kept), round: round.round }, rebuilt: true };
}
