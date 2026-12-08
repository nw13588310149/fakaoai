import { nextQuestion, startRound, startSession, submitAnswer } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { DAY, misjudgedByKp } from './logic.ts';
import type { Saved } from './progress-store.ts';
import type { View } from './view.ts';

export interface Demo {
  saved: Saved | null;
  view: View;
  selected: string[];
}

/**
 * 演示状态：只在内部试用时，在地址后面加 ?demo=名字 打开，用来看各个界面长什么样。
 * 状态是用引擎真的算出来的，不读写本地进度。
 * 名字：new 首次打开 / home 刷了几道 / question 答题中 / right 答对 / rescue 答错 / session 一局结束 / cleared 清零 / recheck 到期抽查
 */
export function buildDemo(name: string, deck: ContentDeck, now: number): Demo | null {
  const fresh = (): Saved => ({ v: 1, deckId: deck.id, round: startSession(startRound(deck, deck.tiers)), clockOffset: 0 });
  const questionOf = (id: string) => {
    const q = deck.questions.find((x) => x.id === id);
    if (!q) throw new Error(`没有这道题：${id}`);
    return q;
  };
  const rightOf = (id: string): string[] => questionOf(id).options.filter((o) => o.correct).map((o) => o.id);
  const answer = (saved: Saved, questionId: string, selected: string[]) => {
    const result = submitAnswer(saved.round, deck, deck.tiers, { questionId, selected, guessed: false, now });
    return { saved: { ...saved, round: result.state }, result };
  };
  const upcoming = (saved: Saved) => {
    const next = nextQuestion(saved.round, deck);
    if (next.done) throw new Error('题库是空的');
    return next;
  };

  if (name === 'new') return { saved: null, view: { name: 'home' }, selected: [] };

  if (name === 'question') {
    const saved = fresh();
    const next = upcoming(saved);
    return {
      saved,
      view: { name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason },
      selected: [next.question.options[Math.min(1, next.question.options.length - 1)].id],
    };
  }

  if (name === 'right' || name === 'rescue') {
    const saved = fresh();
    const q =
      name === 'rescue'
        ? (deck.questions.find((x) => x.type === 'indefinite') ?? deck.questions.find((x) => x.type === 'multi') ?? deck.questions[0])
        : questionOf(upcoming(saved).question.id);
    const right = rightOf(q.id);
    const trap = q.options.find((o) => !o.correct);
    /* 答错的演示：漏选一个对的，再多选一个错的 */
    const selected = name === 'right' ? right : [...right.slice(1), ...(trap ? [trap.id] : [])];
    const { saved: after, result } = answer(saved, q.id, selected.length ? selected : [q.options[0].id]);
    return {
      saved: after,
      selected,
      view: {
        name: 'feedback',
        fb: {
          kind: 'round',
          questionId: q.id,
          kpId: q.primaryKpId,
          selected,
          guessed: false,
          correct: result.correct,
          misjudgedIds: result.misjudged.map((o) => o.id),
          groups: misjudgedByKp(q, result.misjudged),
          events: result.events,
        },
      },
    };
  }

  if (name === 'session') return { saved: fresh(), view: { name: 'sessionEnd', why: 'length' }, selected: [] };

  if (name === 'home' || name === 'cleared' || name === 'recheck') {
    let saved = fresh();
    const limit = name === 'home' ? 6 : 500;
    for (let i = 0; i < limit; i++) {
      const next = nextQuestion(saved.round, deck);
      if (next.done) break;
      const right = rightOf(next.question.id);
      const trap = next.question.options.find((o) => !o.correct);
      /* 故意错一道，状态才不单调 */
      const selected = i === 1 && trap ? [trap.id] : right;
      saved = answer(saved, next.question.id, selected).saved;
    }
    if (name === 'cleared') return { saved, view: { name: 'cleared' }, selected: [] };
    if (name === 'recheck') return { saved: { ...saved, clockOffset: DAY }, view: { name: 'home' }, selected: [] };
    return { saved, view: { name: 'home' }, selected: [] };
  }

  return null;
}
