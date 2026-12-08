/*
 * 交一道题：把引擎的判定（过没过、考点有没有出局）和激励（经验值、连对、星星）算在一起，给界面一份完整的结果。
 * 规则全部来自 @fakao/core：这里只是调用它，再附上激励。纯函数，有测试；网页和演示状态都用它。
 */
import { grade, submitAnswer, submitRecheck } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { starsOf } from './journey.ts';
import { misjudgedByKp } from './logic.ts';
import { gainFor, nextCombo } from './profile.ts';
import type { AnswerOutcome } from './profile.ts';
import type { Saved } from './progress-store.ts';
import type { Feedback, RunKind, RunStats } from './view.ts';

export interface AnswerInput {
  saved: Saved;
  deck: ContentDeck;
  question: ContentQuestion;
  kind: RunKind;
  /** 这道题算哪个考点的（抽查时是被抽查的那个考点） */
  kpId: string;
  selected: string[];
  guessed: boolean;
  now: number;
  /** 交这道题之前的连对数 */
  combo: number;
}

export interface Answered {
  saved: Saved;
  fb: Feedback;
  outcome: AnswerOutcome;
}

export function answer(input: AnswerInput): Answered {
  const { saved, deck, question, kind, kpId, selected, guessed, now } = input;

  if (kind === 'recheck') {
    /* 抽查：确定地答对才算过，答错和蒙对都算没过 */
    const graded = grade(question, selected);
    const ok = graded.correct && !guessed;
    const result = submitRecheck(saved.round, kpId, ok, now);
    const combo = nextCombo(input.combo, graded.correct, guessed);
    const outcome: AnswerOutcome = { correct: graded.correct, guessed, mastered: false, recheckOk: ok, cleared: false, combo };
    return {
      saved: { ...saved, round: result.state },
      outcome,
      fb: {
        kind,
        questionId: question.id,
        kpId,
        selected,
        guessed,
        correct: graded.correct,
        misjudgedIds: graded.misjudged.map((o) => o.id),
        groups: misjudgedByKp(question, graded.misjudged),
        events: result.events,
        recheck: { ok, nextDue: result.state.progress[kpId]?.recheckDue },
        gain: gainFor(outcome),
        combo,
        stars: starsOf(result.state.progress[kpId]),
      },
    };
  }

  const result = submitAnswer(saved.round, deck, deck.tiers, { questionId: question.id, selected, guessed, now });
  const combo = nextCombo(input.combo, result.correct, guessed);
  const outcome: AnswerOutcome = {
    correct: result.correct,
    guessed,
    mastered: result.events.some((e) => e.kind === 'mastered'),
    recheckOk: false,
    cleared: result.events.some((e) => e.kind === 'roundCleared'),
    combo,
  };
  return {
    saved: { ...saved, round: result.state },
    outcome,
    fb: {
      kind,
      questionId: question.id,
      kpId: question.primaryKpId,
      selected,
      guessed,
      correct: result.correct,
      misjudgedIds: result.misjudged.map((o) => o.id),
      groups: misjudgedByKp(question, result.misjudged),
      events: result.events,
      gain: gainFor(outcome),
      combo,
      stars: starsOf(result.state.progress[question.primaryKpId]),
    },
  };
}

/** 把这一题记进这一局的战绩 */
export function tally(run: RunStats, outcome: AnswerOutcome, xp: number): RunStats {
  return {
    ...run,
    results: [...run.results, outcome.correct ? (outcome.guessed ? 'guess' : 'right') : 'wrong'],
    mastered: run.mastered + (outcome.mastered ? 1 : 0),
    xp: run.xp + xp,
    bestCombo: Math.max(run.bestCombo, outcome.combo),
  };
}

/** 完美一局：至少 3 道，每道都确定地答对 */
export const isPerfect = (run: RunStats): boolean => run.results.length >= 3 && run.results.every((r) => r === 'right');
