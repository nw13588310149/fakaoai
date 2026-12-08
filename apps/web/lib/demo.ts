import { dueRechecks, nextQuestion, startRound, startSession } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import type { FavEntry } from './favorites.ts';
import { DAY, pickRecheckQuestion } from './logic.ts';
import { answer, tally } from './play.ts';
import { applyAnswer, awardBadges, dayKey, emptyProfile } from './profile.ts';
import type { Profile } from './profile.ts';
import type { Saved } from './progress-store.ts';
import { newRun } from './view.ts';
import type { PlayView, RunStats } from './view.ts';
import { addWrong, markFixed } from './wrong-book.ts';
import type { WrongEntry } from './wrong-book.ts';

export interface Demo {
  saved: Saved | null;
  /** 有值就直接进答题页的这一步；没值就按地址里 # 后面的部分显示页面 */
  view: PlayView | null;
  selected: string[];
  /** 这一组的战绩和学习档案：都是用演示里答的题算出来的 */
  run: RunStats;
  profile: Profile;
  /** 演示里答错的题（错题本）和收藏的题 */
  wrong: WrongEntry[];
  favs: FavEntry[];
}

/**
 * 演示状态：只在内部试用时，在地址里加 ?demo=名字 打开，用来看各个界面长什么样。
 * 状态是用引擎真的算出来的，不读写本地数据。后面还可以接 #/review、#/me 这样的页面地址，比如 /?demo=home#/me。
 * 名字：new 首次打开 / home 练了几题 / rich 练了两周的样子（有错题、收藏、到期抽查和每天的记录） / question 答题中 /
 *       right 答对 / mastered 答对并掌握一个考点 / rescue 答错 / session 一组结算 / cleared 清零 / recheck 到期抽查
 */
export function buildDemo(name: string, deck: ContentDeck, now: number): Demo | null {
  let saved: Saved = { v: 1, deckId: deck.id, round: startSession(startRound(deck, deck.tiers)), clockOffset: 0 };
  let profile = emptyProfile();
  let run = newRun('round', 0);
  let combo = 0;
  let wrong: WrongEntry[] = [];
  let favs: FavEntry[] = [];

  const rightOf = (id: string): string[] => deck.questions.find((q) => q.id === id)?.options.filter((o) => o.correct).map((o) => o.id) ?? [];
  /** 答一道题，把进度、档案、战绩、错题本都往前推，返回这道题的反馈页 */
  const submit = (questionId: string, selected: string[], at = now): Extract<PlayView, { name: 'feedback' }> => {
    const question = deck.questions.find((q) => q.id === questionId);
    if (!question) throw new Error(`没有这道题：${questionId}`);
    const done = answer({ saved, deck, question, kind: 'round', kpId: question.primaryKpId, selected, guessed: false, now: at, combo });
    saved = done.saved;
    combo = done.outcome.combo;
    profile = applyAnswer(profile, done.outcome, done.fb.gain, at);
    run = tally(run, done.outcome, done.fb.gain.xp);
    wrong = done.fb.correct ? markFixed(wrong, question.id, at) : addWrong(wrong, { q: question.id, kp: question.primaryKpId, at, selected });
    return { name: 'feedback', fb: done.fb };
  };
  const upcoming = () => {
    const next = nextQuestion(saved.round, deck);
    if (next.done) throw new Error('题库是空的');
    return next;
  };
  /** 一路答对 limit 道（第二道故意答错，状态才不单调）。stop 返回 true 就停 */
  const playOn = (limit: number, stop?: () => boolean): void => {
    for (let i = 0; i < limit; i++) {
      const next = nextQuestion(saved.round, deck);
      if (next.done) break;
      const trap = next.question.options.find((o) => !o.correct);
      submit(next.question.id, i === 1 && trap ? [trap.id] : rightOf(next.question.id));
      if (stop?.()) break;
    }
  };
  const out = (view: PlayView | null, selected: string[] = []): Demo => ({ saved, view, selected, run, profile, wrong, favs });

  switch (name) {
    case 'new':
      return { saved: null, view: null, selected: [], run, profile, wrong: [], favs: [] };
    case 'question': {
      const next = upcoming();
      return out({ name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason }, [next.question.options[Math.min(1, next.question.options.length - 1)].id]);
    }
    case 'right': {
      const q = upcoming().question;
      return out(submit(q.id, rightOf(q.id)), rightOf(q.id));
    }
    case 'rescue': {
      const q = deck.questions.find((x) => x.type === 'indefinite') ?? deck.questions.find((x) => x.type === 'multi') ?? deck.questions[0];
      const right = rightOf(q.id);
      const trap = q.options.find((o) => !o.correct);
      /* 答错的演示：漏选一个对的，再多选一个错的 */
      const picked = [...right.slice(1), ...(trap ? [trap.id] : [])];
      const selected = picked.length ? picked : [q.options[0].id];
      return out(submit(q.id, selected), selected);
    }
    case 'mastered': {
      /* 一路答到有一个考点被掌握 */
      for (let i = 0; i < 500; i++) {
        const next = nextQuestion(saved.round, deck);
        if (next.done) break;
        const view = submit(next.question.id, rightOf(next.question.id));
        if (view.fb.events.some((e) => e.kind === 'mastered')) return out(view, rightOf(next.question.id));
      }
      return null;
    }
    case 'session':
      playOn(8);
      return out({ name: 'summary', why: 'length' });
    case 'home':
      playOn(6);
      return out(null);
    case 'rich': {
      /*
       * 练了两周的样子，用来看错题、收藏、计划和图表。题是用引擎一道一道答出来的（隔几道答错一道），
       * 分散记在过去的 12 天里（中间空两天），每天先做几个到期的抽查。所以每天的记录、正确率、连续天数都是算出来的，不是填的。
       */
      const perDay = [5, 8, 0, 6, 9, 7, 0, 8, 10, 6, 8, 9];
      let n = 0;
      perDay.forEach((count, i) => {
        const at = now - (perDay.length - i) * DAY;
        if (count) {
          for (const kpId of dueRechecks(saved.round, at).slice(0, 5)) {
            const question = pickRecheckQuestion(deck, kpId, saved.round.progress[kpId].recheckStage ?? 0);
            const done = answer({ saved, deck, question, kind: 'recheck', kpId, selected: rightOf(question.id), guessed: false, now: at, combo });
            saved = done.saved;
            combo = done.outcome.combo;
            profile = applyAnswer(profile, done.outcome, done.fb.gain, at);
          }
        }
        for (let k = 0; k < count; k++) {
          let next = nextQuestion(saved.round, deck);
          if (next.done && next.why === 'round') {
            /* 小题库一轮很快练完：接着开下一轮 */
            saved = { ...saved, round: startSession(startRound(deck, deck.tiers, saved.round)) };
            next = nextQuestion(saved.round, deck);
          }
          if (next.done) break;
          const trap = next.question.options.find((o) => !o.correct);
          submit(next.question.id, (n % 5 === 1 || n % 11 === 6) && trap ? [trap.id] : rightOf(next.question.id), at);
          if (n % 9 === 2) favs = [{ q: next.question.id, kp: next.question.primaryKpId, at }, ...favs];
          n++;
        }
        /* 第二天是新的一组：前一组放下的考点回到队列 */
        saved = { ...saved, round: startSession(saved.round) };
      });
      /* 成就按规则发（和真实使用时同一个函数） */
      profile = awardBadges(profile, now - DAY).profile;
      run = newRun('round', profile.xp);
      /* 档案里应该有 10 个学过的日子 */
      if (!profile.days[dayKey(now - DAY)]) return null;
      return out(null);
    }
    case 'cleared':
      playOn(500);
      return out({ name: 'cleared' });
    case 'recheck':
      playOn(500);
      saved = { ...saved, clockOffset: DAY };
      return out(null);
    default:
      return null;
  }
}
