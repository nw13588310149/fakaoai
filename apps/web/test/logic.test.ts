import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueRechecks, grade, nextQuestion, remaining, startRound, submitAnswer } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { buildDemo } from '../lib/demo.ts';
import { DAY, daysUntil, fitRound, highlight, indexDeck, misjudgedByKp, mistakes, pickRecheckQuestion, totals } from '../lib/logic.ts';

const deck = sample as unknown as ContentDeck;
const T0 = Date.UTC(2026, 11, 8, 12);
const index = indexDeck(deck);

test('判错的选项按考点分组，导图上标出失分的节点和它上面的整条路径', () => {
  const q = deck.questions.find((x) => x.id === 'q-cx-01');
  assert.ok(q);
  const groups = misjudgedByKp(q, grade(q, ['A']).misjudged);
  assert.deepEqual(groups, [{ kpId: 'ke-chexiao', nodeIds: ['n-fraud-third'] }]);
  const kp = index.kp.get('ke-chexiao');
  assert.ok(kp);
  const marks = highlight(kp, groups[0].nodeIds);
  assert.deepEqual([...marks.hit], ['n-fraud-third']);
  assert.deepEqual([...marks.path], ['root', 'n-fraud', 'n-fraud-third']);
  assert.deepEqual([...highlight(kp, ['没有这个节点']).hit], []);
});

test('一道题牵涉两个考点时，主考点排在前面', () => {
  const q = deck.questions[0];
  const other = deck.kps.find((k) => k.id !== q.primaryKpId);
  assert.ok(other);
  const groups = misjudgedByKp(q, [
    { id: 'X', correct: false, kpId: other.id, nodeId: 'n1' },
    { id: 'Y', correct: true, kpId: q.primaryKpId, nodeId: 'n2' },
    { id: 'Z', correct: true, kpId: q.primaryKpId, nodeId: 'n2' },
  ]);
  assert.deepEqual(groups, [
    { kpId: q.primaryKpId, nodeIds: ['n2'] },
    { kpId: other.id, nodeIds: ['n1'] },
  ]);
});

test('抽查优先出多选和不定项，每次轮着换题', () => {
  const a = pickRecheckQuestion(deck, 'xianzhi-xingwei', 0);
  const b = pickRecheckQuestion(deck, 'xianzhi-xingwei', 1);
  assert.deepEqual([a.id, b.id], ['q-xz-02', 'q-xz-04']);
  assert.equal(pickRecheckQuestion(deck, 'xianzhi-xingwei', 2).id, 'q-xz-02');
  /* 胎儿利益保护只有单选和判断：出单选 */
  assert.equal(pickRecheckQuestion(deck, 'taier-liyi', 0).type, 'single');
  assert.throws(() => pickRecheckQuestion(deck, '没有这个考点', 0));
});

test('进度数字、错题排行、还有几天到期', () => {
  let round = startRound(deck, deck.tiers, undefined, { skipTiers: ['skip'] });
  assert.deepEqual(totals(round), { total: 6, done: 0, left: 6 });
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-jm-01', selected: ['B'], guessed: false, now: T0 }).state;
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-xm-01', selected: ['B'], guessed: false, now: T0 }).state;
  assert.deepEqual(totals(round), { total: 6, done: 1, left: 5 });
  assert.deepEqual(mistakes(round, deck).map((x) => [x.kp.id, x.errors]), [['chexiaoquan-xiaomie', 1]]);
  assert.equal(daysUntil(T0 + DAY, T0), 1);
  assert.equal(daysUntil(T0 + DAY + 1, T0), 2);
  assert.equal(daysUntil(T0 - 5, T0), 0);
});

test('题库没变时原样用存着的进度；题库多了或少了考点就重排，累计错误次数带过来', () => {
  let round = startRound(deck, deck.tiers);
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-xm-01', selected: ['B'], guessed: false, now: T0 }).state;
  assert.equal(fitRound(round, deck).rebuilt, false);
  assert.equal(fitRound(round, deck).round, round);

  /* 存的进度里少一个考点、多一个已经不存在的考点 */
  const stale = structuredClone(round);
  delete stale.progress['taier-liyi'];
  stale.order = stale.order.filter((id) => id !== 'taier-liyi');
  stale.progress.gone = { ...stale.progress['ke-chexiao'], kpId: 'gone' };
  stale.order.push('gone');
  const fit = fitRound(stale, deck);
  assert.equal(fit.rebuilt, true);
  assert.equal(fit.round.round, round.round, '轮次不变');
  assert.deepEqual(Object.keys(fit.round.progress).sort(), deck.kps.map((k) => k.id).sort());
  assert.equal(fit.round.progress['chexiaoquan-xiaomie'].errorCount, 1);
  assert.equal(fit.round.order[0], 'chexiaoquan-xiaomie', '错过的排在最前');
  assert.equal(nextQuestion(fit.round, deck).done, false);
});

test('演示状态都能算出来，而且和名字对得上', () => {
  assert.equal(buildDemo('不存在', deck, T0), null);
  assert.equal(buildDemo('new', deck, T0)?.saved, null);

  const question = buildDemo('question', deck, T0);
  assert.equal(question?.view?.name, 'question');
  assert.equal(question?.selected.length, 1);

  const right = buildDemo('right', deck, T0);
  assert.ok(right?.view?.name === 'feedback');
  assert.equal(right.view.fb.correct, true);

  const rescue = buildDemo('rescue', deck, T0);
  assert.ok(rescue?.view?.name === 'feedback');
  assert.equal(rescue.view.fb.correct, false);
  assert.ok(rescue.view.fb.groups[0].nodeIds.length > 0, '答错的演示要有可标红的节点');

  const home = buildDemo('home', deck, T0);
  assert.ok(home?.saved);
  assert.ok(remaining(home.saved.round) > 0);
  assert.ok(mistakes(home.saved.round, deck).length > 0);

  const cleared = buildDemo('cleared', deck, T0);
  assert.ok(cleared?.saved);
  assert.equal(remaining(cleared.saved.round), 0);
  assert.equal(cleared.view?.name, 'cleared');

  const recheck = buildDemo('recheck', deck, T0);
  assert.ok(recheck?.saved);
  assert.ok(dueRechecks(recheck.saved.round, T0 + recheck.saved.clockOffset).length > 0);
});
