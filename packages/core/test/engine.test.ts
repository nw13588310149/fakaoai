import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_TIERS,
  RECHECK_DAYS,
  dueRechecks,
  grade,
  nextQuestion,
  orderForNextRound,
  remaining,
  startRound,
  startSession,
  submitAnswer,
  submitRecheck,
  validateDeck,
} from '../src/index.ts';
import type { Deck, Question, RoundState } from '../src/index.ts';

const T0 = Date.UTC(2026, 11, 8, 12);
const DAY = 24 * 60 * 60 * 1000;

const single = (id: string, kp: string, answer = 'A'): Question => ({
  id, type: 'single', primaryKpId: kp,
  options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, correct: o === answer, kpId: kp, nodeId: `${kp}-n${o}` })),
});
const multi = (id: string, kp: string, answers = ['A', 'B']): Question => ({
  id, type: 'multi', primaryKpId: kp,
  options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, correct: answers.includes(o), kpId: kp, nodeId: `${kp}-n${o}` })),
});
const judge = (id: string, kp: string, answer: 'T' | 'F' = 'T'): Question => ({
  id, type: 'judge', primaryKpId: kp,
  options: [{ id: 'T', correct: answer === 'T', kpId: kp }, { id: 'F', correct: answer === 'F', kpId: kp }],
});
/* 主考点是 k2，但选项 C 考的是 k5：用来验「错记在判错的选项所属的考点上」 */
const mixed: Question = {
  id: 'k2-mix', type: 'indefinite', primaryKpId: 'k2',
  options: [
    { id: 'A', correct: true, kpId: 'k2' },
    { id: 'B', correct: false, kpId: 'k2' },
    { id: 'C', correct: false, kpId: 'k5', nodeId: 'k5-trap' },
    { id: 'D', correct: false, kpId: 'k2' },
  ],
};

const deck: Deck = {
  kps: [
    { id: 'k1', tier: 'must' },
    { id: 'k2', tier: 'core' },
    { id: 'k3', tier: 'opt' },
    { id: 'k4', tier: 'skip' },
    { id: 'k5', tier: 'core' },
  ],
  questions: [
    single('k1-s', 'k1'), single('k1-s2', 'k1'), judge('k1-j', 'k1'), multi('k1-m', 'k1'),
    single('k2-s1', 'k2'), single('k2-s2', 'k2'), mixed,
    single('k3-s', 'k3'), single('k4-s', 'k4'),
    single('k5-s1', 'k5'), single('k5-s2', 'k5'),
  ],
};
const TIERS = DEFAULT_TIERS;

const answer = (state: RoundState, questionId: string, selected: string[], guessed = false, now = T0) =>
  submitAnswer(state, deck, TIERS, { questionId, selected, guessed, now });
const kinds = (r: { events: { kind: string }[] }) => r.events.map((e) => e.kind);

test('判分：单选选错，判错的是选中的错项和没选的正确项', () => {
  const g = grade(single('q', 'k1'), ['B']);
  assert.equal(g.correct, false);
  assert.deepEqual(g.misjudged.map((o) => o.id), ['A', 'B']);
  assert.equal(grade(multi('q', 'k1'), ['A', 'B']).correct, true);
  assert.deepEqual(grade(multi('q', 'k1'), ['A']).misjudged.map((o) => o.id), ['B']);
});

test('选学档：确定地答对 1 道就出局，剩余数减 1，并约好隔天抽查', () => {
  const s0 = startRound(deck, TIERS);
  assert.equal(remaining(s0), 5);
  const r = answer(s0, 'k3-s', ['A']);
  assert.equal(r.correct, true);
  assert.equal(r.state.progress.k3.status, 'MASTERED');
  assert.deepEqual(r.events, [{ kind: 'mastered', kpId: 'k3', remaining: 4 }]);
  assert.equal(r.state.progress.k3.recheckDue, T0 + DAY);
  assert.equal(remaining(s0), 5, '传进来的状态不被改动');
});

test('必拿档：要 2 道不同题型；同一种题型答对两道不算', () => {
  let s = startRound(deck, TIERS);
  let r = answer(s, 'k1-s', ['A']);
  assert.equal(r.state.progress.k1.status, 'VERIFYING');
  assert.deepEqual(r.events, [{ kind: 'verifying', kpId: 'k1', passes: 1, need: 2 }]);
  r = answer(r.state, 'k1-s2', ['A']);
  assert.equal(r.state.progress.k1.status, 'VERIFYING', '两道都是单选，题型不够');
  r = answer(r.state, 'k1-m', ['A', 'B']);
  assert.equal(r.state.progress.k1.status, 'MASTERED');
  s = r.state;
  assert.equal(remaining(s), 4);
});

test('蒙对不算：不记过也不记错，隔几题再考', () => {
  const r = answer(startRound(deck, TIERS), 'k3-s', ['A'], true);
  assert.equal(r.correct, true);
  assert.equal(r.state.progress.k3.status, 'EXPOSED');
  assert.equal(r.state.progress.k3.errorCount, 0);
  assert.equal(r.state.progress.k3.dueAfter, 2);
  assert.deepEqual(kinds(r), ['guessed']);
});

test('答错：弹急救卡并标出导图节点，隔 3 道别的题「回马枪」，换一道不容易蒙的题', () => {
  let s = startRound(deck, TIERS);
  let n = nextQuestion(s, deck);
  assert.ok(!n.done);
  assert.equal(n.question.id, 'k1-s');
  assert.equal(n.reason, 'new');

  let r = answer(s, 'k1-s', ['B']);
  assert.equal(r.correct, false);
  assert.deepEqual(r.events, [{ kind: 'rescue', kpId: 'k1', nodeIds: ['k1-nA', 'k1-nB'], also: [] }]);
  assert.equal(r.state.progress.k1.status, 'STRUGGLING');
  assert.equal(r.state.progress.k1.errorCount, 1);
  s = r.state;

  /* 接下来 3 道都不是 k1 */
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    n = nextQuestion(s, deck);
    assert.ok(!n.done);
    seen.push(n.kpId);
    s = answer(s, n.question.id, ['A']).state;
  }
  assert.deepEqual(seen, ['k2', 'k3', 'k4']);

  n = nextQuestion(s, deck);
  assert.ok(!n.done);
  assert.equal(n.kpId, 'k1');
  assert.equal(n.reason, 'retry');
  assert.equal(n.question.id, 'k1-m', '回马枪换一道题，优先用多选');
  assert.equal(n.reused, false);
});

test('答错会清掉本轮已经记的「过」（复核失误，打回重学）', () => {
  let r = answer(startRound(deck, TIERS), 'k1-s', ['A']);
  r = answer(r.state, 'k1-m', ['A']);
  assert.equal(r.state.progress.k1.status, 'STRUGGLING');
  assert.deepEqual(r.state.progress.k1.passedQuestionIds, []);
  assert.deepEqual(r.state.progress.k1.passedTypes, []);
});

test('错记在判错的选项所属的考点上，不一定是这道题的主考点', () => {
  const r = answer(startRound(deck, TIERS), 'k2-mix', ['A', 'C']);
  assert.equal(r.correct, false);
  assert.deepEqual(r.events, [{ kind: 'rescue', kpId: 'k5', nodeIds: ['k5-trap'], also: [] }]);
  assert.equal(r.state.progress.k5.errorCount, 1);
  assert.equal(r.state.progress.k5.status, 'STRUGGLING');
  assert.equal(r.state.progress.k2.errorCount, 0, '主考点自己的选项都判对了，不记错');
  assert.deepEqual(r.state.progress.k2.passedQuestionIds, [], '但整题没做对，也不记过');
});

test('同一考点一局里错满 2 次就先放下，下一局再来', () => {
  const one: Deck = { kps: [{ id: 'k1', tier: 'core' }], questions: [single('a', 'k1'), single('b', 'k1')] };
  let s = startRound(one, TIERS);
  let r = submitAnswer(s, one, TIERS, { questionId: 'a', selected: ['B'], guessed: false, now: T0 });
  assert.deepEqual(kinds(r), ['rescue']);
  r = submitAnswer(r.state, one, TIERS, { questionId: 'b', selected: ['B'], guessed: false, now: T0 });
  assert.deepEqual(kinds(r), ['rescue', 'parked']);
  s = r.state;
  assert.deepEqual(nextQuestion(s, one), { done: true, why: 'session' });
  s = startSession(s);
  const n = nextQuestion(s, one);
  assert.ok(!n.done);
  assert.equal(n.kpId, 'k1');
  assert.equal(n.reused, true, '两道题都出过了，只能重出，并告诉调用方');
});

test('题库里题不够时按实际数量放行，不卡死', () => {
  const one: Deck = { kps: [{ id: 'k1', tier: 'core' }], questions: [single('a', 'k1')] };
  const r = submitAnswer(startRound(one, TIERS), one, TIERS, { questionId: 'a', selected: ['A'], guessed: false, now: T0 });
  assert.deepEqual(kinds(r), ['mastered', 'roundCleared']);
  assert.deepEqual(nextQuestion(r.state, one), { done: true, why: 'round' });
});

test('跳过档位：只对允许跳过的档生效', () => {
  const s = startRound(deck, TIERS, undefined, { skipTiers: ['skip', 'must'] });
  assert.equal(s.progress.k4.status, 'SKIPPED');
  assert.equal(s.progress.k1.status, 'UNSEEN', '必拿档不能跳过');
  assert.equal(remaining(s), 4);
});

test('再来一轮：严格按答错次数从多到少，次数相同的档位高的在前', () => {
  const prev = startRound(deck, TIERS);
  for (const id of Object.keys(prev.progress)) prev.progress[id].attempts = 3;
  prev.progress.k1.errorCount = 1; /* 必拿档，错 1 次 */
  prev.progress.k2.errorCount = 1; /* 常考档，错 1 次 */
  prev.progress.k3.errorCount = 2; /* 选学档，错 2 次：错得最多，必须排第一 */
  const next = startRound(deck, TIERS, prev);
  assert.equal(next.round, 2);
  assert.deepEqual(next.order, ['k3', 'k1', 'k2', 'k5', 'k4']);
  assert.equal(next.progress.k3.status, 'EXPOSED');
  assert.equal(next.progress.k3.errorCount, 2, '累计错误次数带到下一轮');

  const wrongOnly = startRound(deck, TIERS, prev, { scope: 'wrongOnly' });
  assert.equal(remaining(wrongOnly), 3);
  assert.equal(wrongOnly.progress.k5.status, 'SKIPPED');

  const smart = orderForNextRound(deck, TIERS, prev.progress, 'smart');
  assert.deepEqual([...smart].sort(), ['k1', 'k2', 'k3', 'k4', 'k5']);
});

test('隔天抽查：过了才算真掌握；没过记一次错，回到待消灭列表', () => {
  const s = answer(startRound(deck, TIERS), 'k3-s', ['A']).state;
  assert.deepEqual(dueRechecks(s, T0 + DAY - 1), []);
  assert.deepEqual(dueRechecks(s, T0 + DAY), ['k3']);

  const pass = submitRecheck(s, 'k3', true, T0 + DAY);
  assert.equal(pass.state.progress.k3.confirmed, true);
  assert.equal(pass.state.progress.k3.recheckDue, T0 + DAY + RECHECK_DAYS[1] * DAY);
  assert.equal(remaining(pass.state), 4);

  const fail = submitRecheck(s, 'k3', false, T0 + DAY);
  assert.equal(fail.state.progress.k3.status, 'STRUGGLING');
  assert.equal(fail.state.progress.k3.errorCount, 1);
  assert.equal(fail.state.progress.k3.confirmed, false);
  assert.equal(remaining(fail.state), 5);
  assert.deepEqual(kinds(fail), ['rescue']);
});

test('整轮跑通：全部答对时每个考点按自己档位的要求出局，最后清零', () => {
  let s = startRound(deck, TIERS);
  let cleared = false;
  let steps = 0;
  for (; steps < 50; steps++) {
    const n = nextQuestion(s, deck);
    if (n.done) {
      assert.equal(n.why, 'round');
      break;
    }
    const right = n.question.options.filter((o) => o.correct).map((o) => o.id);
    const r = answer(s, n.question.id, right);
    assert.equal(r.correct, true);
    if (kinds(r).includes('roundCleared')) cleared = true;
    s = r.state;
  }
  assert.equal(cleared, true);
  assert.equal(remaining(s), 0);
  /* 必拿 2 道 + 常考 2 道 × 2 个考点 + 选学 1 道 + 可放 1 道 = 8 道 */
  assert.equal(steps, 8);
  assert.equal(s.progress.k1.passedTypes.length, 2);
});

test('题库校验：缺题、正确项数不对算错误；题数或题型不够过关要求算提醒', () => {
  assert.deepEqual(validateDeck(deck, TIERS), []);
  const bad: Deck = {
    kps: [{ id: 'k1', tier: 'must' }, { id: 'k2', tier: 'core' }, { id: 'k3', tier: 'nope' }],
    questions: [
      single('a', 'k1'),
      { ...single('b', 'k1'), options: single('b', 'k1').options.map((o) => ({ ...o, correct: o.id !== 'D' })) },
      { ...single('c', 'k3'), options: single('c', 'k9').options },
    ],
  };
  const got = validateDeck(bad, TIERS).map((p) => `${p.level} ${p.where} ${p.message}`);
  assert.ok(got.includes('error k3 没有这个档位：nope'));
  assert.ok(got.includes('error b 单选和判断题要恰好 1 个正确项，现在是 3 个'));
  assert.ok(got.includes('error c 没有任何选项考它的主考点'));
  assert.ok(got.includes('error k2 这个考点没有题'));
  assert.ok(got.includes('warn k1 过关要 2 种题型，只有 1 种'));
});

test('今日方向：只在指定的考点里出题，范围里的都掌握了返回 scope，这一轮的进度不受影响', () => {
  let s = startSession(startRound(deck, TIERS));
  const scope = new Set(['k5']);
  const n = nextQuestion(s, deck, scope);
  assert.equal(n.done, false);
  if (!n.done) assert.equal(n.kpId, 'k5');
  for (const p of Object.values(s.progress)) if (p.kpId === 'k5') p.status = 'MASTERED';
  assert.deepEqual(nextQuestion(s, deck, scope), { done: true, why: 'scope' });
  const all = nextQuestion(s, deck);
  assert.equal(all.done, false);
  if (!all.done) assert.equal(all.kpId, 'k1');
  for (const p of Object.values(s.progress)) p.status = 'MASTERED';
  assert.deepEqual(nextQuestion(s, deck, scope), { done: true, why: 'round' });
  s = startSession(s);
});
