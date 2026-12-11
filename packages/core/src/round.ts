import type { Deck, Event, KpProgress, Next, Question, RoundState, StartOptions, SubmitInput, SubmitResult, TierRule } from './types.ts';
import { grade } from './grade.ts';
import { orderForNextRound } from './order.ts';
import { ruleOf } from './tiers.ts';

/** 答错以后，隔几道别的题再「回马枪」 */
export const RETRY_GAP = 3;
/** 答对一次以后，隔几道别的题再复核 */
export const VERIFY_GAP = 2;
/** 同一考点一局里错满几次就先放下，下一局再来 */
export const SESSION_ERROR_CAP = 2;
/** 出局以后的抽查间隔（天）：隔天查一次，过了再隔 3、7、15、30 天。接上 FSRS 之前先用这张固定的表 */
export const RECHECK_DAYS = [1, 3, 7, 15, 30];
const DAY = 24 * 60 * 60 * 1000;

const isOpen = (p: KpProgress) =>
  p.status === 'UNSEEN' || p.status === 'EXPOSED' || p.status === 'STRUGGLING' || p.status === 'VERIFYING';

/** 本轮还剩多少个考点没消灭 */
export function remaining(state: RoundState): number {
  return Object.values(state.progress).filter(isOpen).length;
}

function blank(kpId: string): KpProgress {
  return { kpId, status: 'UNSEEN', errorCount: 0, attempts: 0, passedTypes: [], passedQuestionIds: [], usedQuestionIds: [], sessionErrors: 0, dueAfter: 0, parked: false };
}

/**
 * 开一轮。没有 prev = 第一轮，按题库里的顺序；有 prev =「再来一轮」，累计错误次数和抽查记录带过来，按错误次数重新排序。
 */
export function startRound(deck: Deck, tiers: TierRule[], prev?: RoundState, opts: StartOptions = {}): RoundState {
  const skippable = new Set(tiers.filter((t) => t.skippable).map((t) => t.id));
  const skip = new Set((opts.skipTiers ?? []).filter((id) => skippable.has(id)));
  const progress: Record<string, KpProgress> = {};
  for (const kp of deck.kps) {
    const p = blank(kp.id);
    const old = prev?.progress[kp.id];
    if (old) {
      p.errorCount = old.errorCount;
      p.attempts = old.attempts;
      p.lastSeenAt = old.lastSeenAt;
      p.recheckDue = old.recheckDue;
      p.recheckStage = old.recheckStage;
      p.confirmed = old.confirmed;
      if (old.attempts > 0) p.status = 'EXPOSED';
    }
    if (skip.has(kp.tier) || (prev && opts.scope === 'wrongOnly' && p.errorCount === 0)) p.status = 'SKIPPED';
    progress[kp.id] = p;
  }
  const order = prev ? orderForNextRound(deck, tiers, progress, opts.sort ?? 'errors') : deck.kps.map((k) => k.id);
  return { round: (prev?.round ?? 0) + 1, order, progress, answered: 0 };
}

/**
 * 换这一轮的刷题顺序（考生在学习计划里选的），进度一点不动。
 *   deck = 按题库（讲义）里的顺序；errors = 错得多的先练，没错过的按档位高低（重点先练）；smart = 综合排序。
 */
export function reorderRound(state0: RoundState, deck: Deck, tiers: TierRule[], sort: 'deck' | 'errors' | 'smart'): RoundState {
  const state = structuredClone(state0);
  const queued = new Set(state.order);
  const known = deck.kps.filter((k) => queued.has(k.id));
  state.order = sort === 'deck' ? known.map((k) => k.id) : orderForNextRound({ ...deck, kps: known }, tiers, state.progress, sort);
  return state;
}

/** 开一局（一次几分钟的练习）：上一局「先放下」的考点重新回到队列 */
export function startSession(state0: RoundState): RoundState {
  const state = structuredClone(state0);
  for (const p of Object.values(state.progress)) {
    p.sessionErrors = 0;
    p.parked = false;
  }
  return state;
}

function pickQuestion(deck: Deck, p: KpProgress): { question: Question; reused: boolean } {
  const all = deck.questions.filter((q) => q.primaryKpId === p.kpId);
  if (!all.length) throw new Error(`考点 ${p.kpId} 没有题`);
  const unused = all.filter((q) => !p.usedQuestionIds.includes(q.id));
  const pool = unused.length ? unused : all;
  const checking = p.status === 'VERIFYING' || p.status === 'STRUGGLING';
  const score = (q: Question) =>
    (p.passedQuestionIds.includes(q.id) ? -3 : 0) +
    /* 优先出还没答对过的题型 */
    (p.passedTypes.includes(q.type) ? 0 : 2) +
    /* 复核时优先用多选、不定项，尽量不用判断题：判断题一半能蒙对，单选四分之一 */
    (checking && (q.type === 'multi' || q.type === 'indefinite') ? 1 : 0) -
    (checking && q.type === 'judge' ? 1 : 0);
  let best = pool[0];
  for (const q of pool) if (score(q) > score(best)) best = q;
  return { question: best, reused: unused.length === 0 };
}

/**
 * 下一道题。顺序：到点的「回马枪」→ 到点的复核 → 按本轮顺序的新考点；
 * 只剩还没到点的考点时（考点太少，隔不开），出最快到点的那个。
 * scope = 只在这些考点里出题（考生选了今天练哪个科目）。进度照常记在这一轮里；范围里的都掌握了而这一轮还没完，返回 why: 'scope'。
 */
export function nextQuestion(state: RoundState, deck: Deck, scope?: ReadonlySet<string> | null): Next {
  const all = state.order.map((id) => state.progress[id]).filter(isOpen);
  if (!all.length) return { done: true, why: 'round' };
  const open = scope ? all.filter((p) => scope.has(p.kpId)) : all;
  if (!open.length) return { done: true, why: 'scope' };
  const active = open.filter((p) => !p.parked);
  if (!active.length) return { done: true, why: 'session' };

  const ready = active.filter((p) => p.dueAfter <= 0);
  const retry = ready.find((p) => p.status === 'STRUGGLING');
  const verify = ready.find((p) => p.status === 'VERIFYING');
  const fresh = ready.find((p) => p.status === 'UNSEEN' || p.status === 'EXPOSED');
  const squeezed = active.reduce((a, b) => (b.dueAfter < a.dueAfter ? b : a));
  const p = retry ?? verify ?? fresh ?? squeezed;
  const reason = retry ? 'retry' : verify ? 'verify' : fresh ? 'new' : 'squeeze';
  return { done: false, kpId: p.kpId, reason, ...pickQuestion(deck, p) };
}

function knockBack(p: KpProgress): void {
  p.errorCount++;
  p.sessionErrors++;
  p.status = 'STRUGGLING';
  p.passedTypes = [];
  p.passedQuestionIds = [];
  p.dueAfter = RETRY_GAP;
  p.masteredAt = undefined;
  p.recheckDue = undefined;
  p.recheckStage = undefined;
  p.confirmed = false;
}

/**
 * 交一道题。规则：
 *   答对且不是蒙的：给这道题的主考点记一次「过」；次数和题型够了就出局，并约好隔天抽查。
 *   蒙对：不记过、不记错，隔几题换一道题再考。
 *   答错：错记在「判错的选项」所属的考点上（可能不是主考点）；这些考点打回重学，隔 3 题「回马枪」，一局错满 2 次先放下。
 */
export function submitAnswer(state0: RoundState, deck: Deck, tiers: TierRule[], input: SubmitInput): SubmitResult {
  const state = structuredClone(state0);
  const question = deck.questions.find((q) => q.id === input.questionId);
  if (!question) throw new Error(`没有这道题：${input.questionId}`);
  const primary = state.progress[question.primaryKpId];
  if (!primary) throw new Error(`题 ${question.id} 的主考点 ${question.primaryKpId} 不在本轮里`);

  const { correct, misjudged } = grade(question, input.selected);
  const events: Event[] = [];

  state.answered++;
  for (const p of Object.values(state.progress)) if (p !== primary && p.dueAfter > 0) p.dueAfter--;
  primary.attempts++;
  primary.lastSeenAt = input.now;
  if (!primary.usedQuestionIds.includes(question.id)) primary.usedQuestionIds.push(question.id);
  if (primary.status === 'UNSEEN') primary.status = 'EXPOSED';

  if (!correct) {
    /* 判错的选项 → 它们各自的考点和导图节点；主考点排在最前面 */
    const hit = new Map<string, string[]>();
    for (const o of misjudged) {
      if (!state.progress[o.kpId]) continue;
      const nodes = hit.get(o.kpId) ?? [];
      if (o.nodeId && !nodes.includes(o.nodeId)) nodes.push(o.nodeId);
      hit.set(o.kpId, nodes);
    }
    if (!hit.size) hit.set(primary.kpId, []);
    const kpIds = [...hit.keys()].sort((a, b) => Number(b === primary.kpId) - Number(a === primary.kpId));

    events.push({ kind: 'rescue', kpId: kpIds[0], nodeIds: hit.get(kpIds[0])!, also: kpIds.slice(1) });
    for (const kpId of kpIds) {
      const p = state.progress[kpId];
      if (p.status === 'SKIPPED') continue;
      knockBack(p);
      if (p.sessionErrors >= SESSION_ERROR_CAP) {
        p.parked = true;
        events.push({ kind: 'parked', kpId });
      }
    }
    /* 主考点自己的选项都判对了：不记错也不记过，隔几题再考 */
    if (!hit.has(primary.kpId) && isOpen(primary)) primary.dueAfter = VERIFY_GAP;
    return { state, correct, misjudged, events };
  }

  if (input.guessed) {
    if (isOpen(primary)) primary.dueAfter = VERIFY_GAP;
    events.push({ kind: 'guessed', kpId: primary.kpId });
    return { state, correct, misjudged, events };
  }

  if (isOpen(primary)) {
    if (!primary.passedQuestionIds.includes(question.id)) primary.passedQuestionIds.push(question.id);
    if (!primary.passedTypes.includes(question.type)) primary.passedTypes.push(question.type);

    /* 题库里这个考点的题或题型不够时，按实际有的数量要求，不卡死（内容缺口由 validateDeck 报出来） */
    const mine = deck.questions.filter((q) => q.primaryKpId === primary.kpId);
    const rule = ruleOf(deck, tiers, primary.kpId);
    const needPasses = Math.min(rule.passes, mine.length);
    const needTypes = rule.distinctTypes ? Math.min(rule.passes, new Set(mine.map((q) => q.type)).size) : 1;

    if (primary.passedQuestionIds.length >= needPasses && primary.passedTypes.length >= needTypes) {
      primary.status = 'MASTERED';
      primary.dueAfter = 0;
      primary.masteredAt = input.now;
      primary.recheckStage = 0;
      primary.recheckDue = input.now + RECHECK_DAYS[0] * DAY;
      const left = remaining(state);
      events.push({ kind: 'mastered', kpId: primary.kpId, remaining: left });
      if (left === 0) events.push({ kind: 'roundCleared', round: state.round });
    } else {
      primary.status = 'VERIFYING';
      primary.dueAfter = VERIFY_GAP;
      events.push({ kind: 'verifying', kpId: primary.kpId, passes: primary.passedQuestionIds.length, need: needPasses });
    }
  }
  return { state, correct, misjudged, events };
}

/** 现在该抽查的考点（本轮已出局、约好的抽查时间到了） */
export function dueRechecks(state: RoundState, now: number): string[] {
  return state.order.filter((id) => {
    const p = state.progress[id];
    return p.status === 'MASTERED' && p.recheckDue != null && p.recheckDue <= now;
  });
}

/**
 * 交一次抽查。ok = 确定地答对（答错和蒙对都算没过）。
 * 过了：标成真掌握，按间隔表约下一次。没过：记一次错，回到本轮的待消灭列表。
 */
export function submitRecheck(state0: RoundState, kpId: string, ok: boolean, now: number): { state: RoundState; events: Event[] } {
  const state = structuredClone(state0);
  const p = state.progress[kpId];
  if (!p || p.status !== 'MASTERED') throw new Error(`考点 ${kpId} 不在抽查状态`);
  p.attempts++;
  p.lastSeenAt = now;
  if (ok) {
    const stage = Math.min((p.recheckStage ?? 0) + 1, RECHECK_DAYS.length - 1);
    p.confirmed = true;
    p.recheckStage = stage;
    p.recheckDue = now + RECHECK_DAYS[stage] * DAY;
    return { state, events: [] };
  }
  knockBack(p);
  p.sessionErrors = 0;
  p.dueAfter = 0;
  return { state, events: [{ kind: 'rescue', kpId, nodeIds: [], also: [] }] };
}
