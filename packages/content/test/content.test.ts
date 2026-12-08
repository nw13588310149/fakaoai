import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_TIERS, nextQuestion, remaining, ruleOf, startRound, submitAnswer } from '../../core/src/index.ts';
import { flattenMindmap, pathToNode, publishable, reviewStats, validateContent } from '../src/index.ts';
import type { ContentDeck, ContentQuestion } from '../src/index.ts';
import sample from '../decks/civil-general.json' with { type: 'json' };

const deck = sample as unknown as ContentDeck;
const T0 = Date.UTC(2026, 11, 8, 12);

const rightOf = (q: ContentQuestion): string[] => q.options.filter((o) => o.correct).map((o) => o.id);

/** 一道题所有「只错一处」的答法：单选和判断是选了某个错项，多选和不定项是多选一个或者漏选一个 */
function wrongAnswers(q: ContentQuestion): string[][] {
  const right = rightOf(q);
  if (q.type === 'single' || q.type === 'judge') return q.options.filter((o) => !o.correct).map((o) => [o.id]);
  return q.options.map((o) => (o.correct ? right.filter((id) => id !== o.id) : [...right, o.id]));
}

test('样本题库过校验：没有错误，也没有提醒', () => {
  assert.deepEqual(validateContent(deck), []);
});

test('公共样本用的是引擎默认的四档', () => {
  assert.deepEqual(deck.tiers, DEFAULT_TIERS);
});

test('样本题库直接交给引擎，全部答对能一路刷到清零', () => {
  let state = startRound(deck, deck.tiers);
  assert.equal(remaining(state), deck.kps.length);
  const expected = deck.kps.reduce((n, kp) => n + ruleOf(deck, deck.tiers, kp.id).passes, 0);
  let steps = 0;
  let cleared = false;
  for (; steps < 200; steps++) {
    const next = nextQuestion(state, deck);
    if (next.done) {
      assert.equal(next.why, 'round');
      break;
    }
    const right = next.question.options.filter((o) => o.correct).map((o) => o.id);
    const result = submitAnswer(state, deck, deck.tiers, { questionId: next.question.id, selected: right, guessed: false, now: T0 });
    assert.equal(result.correct, true);
    if (result.events.some((e) => e.kind === 'roundCleared')) cleared = true;
    state = result.state;
  }
  assert.equal(cleared, true);
  assert.equal(remaining(state), 0);
  assert.equal(steps, expected, '每个考点按自己档位要求的道数出局，不多出题');
});

test('每道题每种答错的方式，急救卡要标红的节点都能在该考点的导图上找到', () => {
  let checked = 0;
  for (const q of deck.questions) {
    for (const selected of wrongAnswers(q)) {
      const result = submitAnswer(startRound(deck, deck.tiers), deck, deck.tiers, { questionId: q.id, selected, guessed: false, now: T0 });
      assert.equal(result.correct, false, `${q.id} 选 ${selected.join('')} 应当判错`);
      const rescue = result.events.find((e) => e.kind === 'rescue');
      assert.ok(rescue?.kind === 'rescue', `${q.id} 答错没有弹急救卡`);
      const kp = deck.kps.find((k) => k.id === rescue.kpId);
      assert.ok(kp, `${q.id} 的急救卡指向不存在的考点`);
      assert.ok(rescue.nodeIds.length > 0, `${q.id} 选 ${selected.join('')}：没有可标红的节点`);
      for (const nodeId of rescue.nodeIds) {
        const path = pathToNode(kp.mindmap, nodeId);
        assert.equal(path[0], kp.mindmap.id, `${q.id}：节点 ${nodeId} 不在导图上`);
        assert.equal(path[path.length - 1], nodeId);
      }
      checked++;
    }
  }
  assert.ok(checked >= deck.questions.length);
});

test('导图工具：摊平、找路径', () => {
  const map = {
    id: 'root', text: '根',
    children: [{ id: 'a', text: '甲', children: [{ id: 'a1', text: '甲一' }] }, { id: 'b', text: '乙' }],
  };
  assert.deepEqual(flattenMindmap(map).map((n) => n.id), ['root', 'a', 'a1', 'b']);
  assert.deepEqual(pathToNode(map, 'a1'), ['root', 'a', 'a1']);
  assert.deepEqual(pathToNode(map, 'root'), ['root']);
  assert.deepEqual(pathToNode(map, 'nope'), []);
});

test('校验能抓到内容层面的问题', () => {
  const bad = structuredClone(deck);
  const [q0, q1, q2] = bad.questions;
  const [kp0, kp1, kp2, kp3] = bad.kps;
  q0.options[0].nodeId = 'no-such-node';
  q0.options[1].why = '';
  q1.stem = ' ';
  delete q2.options[0].nodeId;
  q2.options[1].text = '';
  kp0.lawRefs = [];
  kp1.mindmap.children![0].id = 'root';
  kp2.review.status = 'done' as never;
  delete kp3.lawRefs[0].text;
  bad.kps[4].source = { kind: 'user' };

  const got = validateContent(bad).map((p) => `${p.level} ${p.where} ${p.message}`);
  const kpOfQ0 = q0.options[0].kpId;
  for (const want of [
    `error ${q0.id} 选项 ${q0.options[0].id} 的导图节点 no-such-node 在考点 ${kpOfQ0} 的导图里找不到`,
    `error ${q0.id} 选项 ${q0.options[1].id} 没有写为什么对或错`,
    `error ${q1.id} 没有题干`,
    `warn ${q2.id} 选项 ${q2.options[0].id} 没有对应的导图节点，答错时标不出来`,
    `error ${q2.id} 选项 ${q2.options[1].id} 没有文字`,
    `error ${kp0.id} 按法条写的考点要绑定法条`,
    `error ${kp1.id} 导图节点编号重复：root`,
    `error ${kp2.id} 审核状态要是 pending、approved、rejected 之一`,
    `warn ${kp3.id} ${kp3.lawRefs[0].law}${kp3.lawRefs[0].article}没有附条文原文`,
    `error ${bad.kps[4].id} 公共库不能用用户自带的资料`,
    `error ${bad.kps[4].id} 自带资料生成的考点要附原文摘录`,
  ]) {
    assert.ok(got.includes(want), `没有报出：${want}\n实际报的是：\n${got.join('\n')}`);
  }
});

test('结构缺了就直接报错，不往下查也不崩', () => {
  const noTiers = { ...structuredClone(deck), tiers: [] };
  assert.deepEqual(validateContent(noTiers), [{ level: 'error', where: '题库', message: '没有分级方案' }]);
  const noOptions = structuredClone(deck);
  delete (noOptions.questions[0] as Partial<ContentQuestion>).options;
  assert.deepEqual(validateContent(noOptions), [{ level: 'error', where: noOptions.questions[0].id, message: '没有选项' }]);
});

test('公共库只放人工审过的内容；私有库原样返回', () => {
  const d = structuredClone(deck);
  for (const item of [...d.kps, ...d.questions]) item.review.status = 'pending';
  assert.deepEqual(publishable(d).kps, []);
  assert.deepEqual(publishable(d).questions, []);

  const kp = d.kps[0];
  kp.review.status = 'approved';
  assert.deepEqual(publishable(d).kps, [], '考点审了、题还没审：不放');

  const mine = d.questions.filter((q) => q.primaryKpId === kp.id);
  for (const q of mine) q.review.status = 'approved';
  mine[0].review.status = 'rejected';
  const out = publishable(d);
  assert.deepEqual(out.kps.map((k) => k.id), [kp.id]);
  assert.deepEqual(out.questions.map((q) => q.id), mine.slice(1).map((q) => q.id), '审过不能用的题不放');
  assert.deepEqual(validateContent(out).filter((p) => p.level === 'error'), []);

  assert.deepEqual(reviewStats(d).kps, { pending: d.kps.length - 1, approved: 1, rejected: 0 });
  assert.deepEqual(reviewStats(d).questions, { pending: d.questions.length - mine.length, approved: mine.length - 1, rejected: 1 });

  const priv: ContentDeck = { ...d, visibility: 'private' };
  assert.equal(publishable(priv), priv);
});
