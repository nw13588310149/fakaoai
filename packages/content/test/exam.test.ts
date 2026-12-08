import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextQuestion, startRound } from '../../core/src/index.ts';
import { publishable, validateContent } from '../src/index.ts';
import type { ContentDeck } from '../src/index.ts';
import sample from '../decks/civil-general.json' with { type: 'json' };
import exam from '../decks/exam-recall.json' with { type: 'json' };

const errorsOf = (deck: ContentDeck): string[] =>
  validateContent(deck)
    .filter((p) => p.level === 'error')
    .map((p) => `${p.where}：${p.message}`);
const copy = (): ContentDeck => structuredClone(sample) as unknown as ContentDeck;

test('题目出处、考点所属科目、资料来源：可以不写，写了就要写对', () => {
  const ok = copy();
  ok.questions[0].origin = { kind: 'recall', year: 2025 };
  ok.kps[0].group = '民法';
  assert.deepEqual(errorsOf(ok), []);

  const early = copy();
  early.questions[0].origin = { kind: 'recall', year: 1999 };
  assert.equal(errorsOf(early).length, 1, '统一司法考试从 2002 年才有');

  const official = copy();
  (official.questions[0] as { origin?: unknown }).origin = { kind: 'official', year: 2025 };
  assert.equal(errorsOf(official).length, 1, '官方不公布真题：只认回忆版');

  const blank = copy();
  blank.kps[0].group = '  ';
  assert.equal(errorsOf(blank).length, 1);

  const blog = copy();
  (blog.kps[0].source as { kind: string }).kind = 'blog';
  assert.ok(errorsOf(blog).some((e) => e.includes('exam')), '来源只认 statute、case、user、exam');
});

test('真题题库（回忆版）：合规，每道题标明出处，没审过的一道都不给考生', () => {
  const deck = exam as unknown as ContentDeck;
  assert.deepEqual(errorsOf(deck), []);
  assert.equal(deck.visibility, 'public');
  assert.ok(deck.kps.length > 0 && deck.questions.length >= deck.kps.length);

  for (const q of deck.questions) {
    assert.equal(q.origin?.kind, 'recall', `${q.id} 要标明是回忆版`);
    assert.ok(q.origin.year >= 2024 && q.origin.year <= 2026, `${q.id} 的年份要在资料库的范围里`);
    assert.deepEqual([q.review.status, q.review.aiGenerated], ['pending', true], `${q.id} 的解析是 AI 写的，要标待审`);
    assert.equal(q.options.length, 4);
    assert.ok(q.options.every((o) => o.text.trim() && o.why.trim()), `${q.id} 的每个选项都要有文字和解析`);
    assert.ok(q.options.some((o) => o.correct));
  }
  for (const kp of deck.kps) {
    assert.ok(kp.group, `${kp.id} 要写所属科目，地图按科目分站`);
    assert.deepEqual([kp.review.status, kp.review.aiGenerated], ['pending', true]);
    assert.ok(deck.questions.some((q) => q.primaryKpId === kp.id), `${kp.id} 要有题`);
  }
  assert.equal(new Set(deck.questions.map((q) => q.stem)).size, deck.questions.length, '同一道题不收两次');

  const live = publishable(deck);
  assert.deepEqual([live.kps.length, live.questions.length], [0, 0], '人工审核通过之前，正式版里看不到这份题库');

  /* 引擎能用它开一轮、出得了题 */
  const next = nextQuestion(startRound(deck, deck.tiers), deck);
  assert.equal(next.done, false);
});
