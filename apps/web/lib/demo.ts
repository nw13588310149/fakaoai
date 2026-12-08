import { nextQuestion, startRound, startSession, submitAnswer } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { DAY, misjudgedByKp } from './logic.ts';
import type { Saved } from './progress-store.ts';
import type { PlayView } from './view.ts';

export interface Demo {
  saved: Saved | null;
  /** 有值就直接进刷题页的这一步；没值就按地址里 # 后面的部分显示页面 */
  view: PlayView | null;
  selected: string[];
}

/**
 * 演示状态：只在内部试用时，在地址里加 ?demo=名字 打开，用来看各个界面长什么样。
 * 状态是用引擎真的算出来的，不读写本地进度。后面还可以接 #/kps、#/me 这样的页面地址，比如 /?demo=home#/kps。
 * 名字：new 首次打开 / home 刷了几道 / question 答题中 / right 答对 / mastered 答对并消灭一个考点 / rescue 答错 /
 *       session 一局结束 / cleared 清零 / recheck 到期抽查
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
  const feedback = (saved: Saved, questionId: string, selected: string[]): Demo => {
    const q = questionOf(questionId);
    const { saved: after, result } = answer(saved, questionId, selected);
    return {
      saved: after,
      selected,
      view: {
        name: 'feedback',
        fb: {
          kind: 'round',
          questionId,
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
  };

  if (name === 'new') return { saved: null, view: null, selected: [] };

  if (name === 'question') {
    const saved = fresh();
    const next = upcoming(saved);
    return {
      saved,
      view: { name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason },
      selected: [next.question.options[Math.min(1, next.question.options.length - 1)].id],
    };
  }

  if (name === 'right') {
    const saved = fresh();
    const q = upcoming(saved).question;
    return feedback(saved, q.id, rightOf(q.id));
  }

  if (name === 'rescue') {
    const q = deck.questions.find((x) => x.type === 'indefinite') ?? deck.questions.find((x) => x.type === 'multi') ?? deck.questions[0];
    const right = rightOf(q.id);
    const trap = q.options.find((o) => !o.correct);
    /* 答错的演示：漏选一个对的，再多选一个错的 */
    const selected = [...right.slice(1), ...(trap ? [trap.id] : [])];
    return feedback(fresh(), q.id, selected.length ? selected : [q.options[0].id]);
  }

  if (name === 'mastered') {
    /* 一路答对，直到有一个考点被消灭 */
    let saved = fresh();
    for (let i = 0; i < 500; i++) {
      const next = nextQuestion(saved.round, deck);
      if (next.done) break;
      const demo = feedback(saved, next.question.id, rightOf(next.question.id));
      if (demo.view?.name === 'feedback' && demo.view.fb.events.some((e) => e.kind === 'mastered')) return demo;
      if (demo.saved) saved = demo.saved;
    }
    return null;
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
    if (name === 'recheck') return { saved: { ...saved, clockOffset: DAY }, view: null, selected: [] };
    return { saved, view: null, selected: [] };
  }

  return null;
}
