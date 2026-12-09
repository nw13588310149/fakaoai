import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { ContentDeck } from '@fakao/content';
import { indexDeck } from '../lib/logic.ts';
import { parsePlaySession, parseRun, parseView } from '../lib/play-session.ts';
import type { PlaySession } from '../lib/play-session.ts';
import { newRun } from '../lib/view.ts';
import type { Feedback } from '../lib/view.ts';

const deck = JSON.parse(readFileSync(new URL('../../../packages/content/decks/civil-general.json', import.meta.url), 'utf8')) as ContentDeck;
const index = indexDeck(deck);
const [q1, q2] = deck.questions;

const round = { ...newRun('round', 120), results: ['right', 'wrong'] as const, xp: 15, bestCombo: 1, startedAt: 1_800_000_000_000 };
const fb: Feedback = {
  kind: 'round',
  questionId: q1.id,
  kpId: q1.primaryKpId,
  selected: ['A'],
  guessed: false,
  correct: true,
  misjudgedIds: [],
  groups: [],
  events: [],
  gain: { xp: 10, combo: 1 } as unknown as Feedback['gain'],
  combo: 1,
  stars: 1,
};
const session = (patch: Partial<PlaySession> = {}): PlaySession => ({
  v: 1,
  deckId: deck.id,
  run: { ...round, results: [...round.results] },
  ended: false,
  combo: 1,
  play: { name: 'question', kind: 'round', questionId: q2.id, kpId: q2.primaryKpId, reason: 'new' },
  selected: ['B'],
  queue: [],
  single: false,
  paused: null,
  ...patch,
});
/* 存进 sessionStorage 再读出来，走一遍 JSON */
const roundTrip = (s: unknown): unknown => JSON.parse(JSON.stringify(s));

test('刷新后接着做：存进去的这一局原样读得出来，计时的开始时间也在', () => {
  /* 和存取以后的样子比：JSON 会丢掉值是 undefined 的字段 */
  const s = session();
  assert.deepEqual(parsePlaySession(roundTrip(s), deck.id, index), roundTrip(s));
  const atFeedback = session({ play: { name: 'feedback', fb } });
  assert.deepEqual(parsePlaySession(roundTrip(atFeedback), deck.id, index), roundTrip(atFeedback), '解析页也接得回来');
  const atSummary = session({ ended: true, play: { name: 'summary', why: 'length' } });
  assert.deepEqual(parsePlaySession(roundTrip(atSummary), deck.id, index), roundTrip(atSummary));
  assert.equal(parsePlaySession(roundTrip(s), deck.id, index)?.run?.startedAt, round.startedAt);
});

test('刷新后接着做：换了题库、题已经不在了、形状不对的，不接', () => {
  assert.equal(parsePlaySession(roundTrip(session()), 'another-deck', index), null, '别的题库的不接');
  assert.equal(parsePlaySession(roundTrip({ ...session(), v: 2 }), deck.id, index), null);
  assert.equal(parsePlaySession('乱写的', deck.id, index), null);
  assert.equal(parsePlaySession(roundTrip({ ...session(), run: { kind: 'round' } }), deck.id, index), null, '战绩坏了整份不要');

  const gone = parsePlaySession(roundTrip(session({ play: { name: 'question', kind: 'round', questionId: 'no-such-question', kpId: 'x', reason: 'new' } })), deck.id, index);
  assert.ok(gone);
  assert.equal(gone.play, null, '题不在题库里了：这一步不要，战绩留着');
  assert.ok(gone.run);

  assert.equal(parsePlaySession(roundTrip(session({ run: null })), deck.id, index)?.play, null, '没有战绩就不知道是哪一局的那一步');
  assert.deepEqual(parsePlaySession(roundTrip(session({ queue: [q1.id, 'no-such-question', q2.id] })), deck.id, index)?.queue, [q1.id, q2.id]);

  assert.equal(parseView({ name: 'feedback', fb: { ...fb, questionId: 'no-such-question' } }, index), null);
  assert.equal(parseView({ name: 'summary', why: 'whatever' }, index), null);
  assert.equal(parseRun({ ...round, results: ['right', 'maybe'] }), null);
});

test('举一反三回来接着做：暂存的只能是今日练习', () => {
  const practice = { ...newRun('practice', 135), title: '举一反三', total: 3, startedAt: 1_800_000_100_000 };
  const away = session({ run: practice, play: { name: 'summary', why: 'done' }, ended: true, paused: { run: { ...round, results: [...round.results] }, combo: 1 } });
  const back = parsePlaySession(roundTrip(away), deck.id, index);
  assert.deepEqual(back?.paused, roundTrip(away.paused), '做完举一反三刷新了，原来那组也还在');
  const wrongKind = session({ paused: { run: practice, combo: 0 } });
  assert.equal(parsePlaySession(roundTrip(wrongKind), deck.id, index)?.paused, null);
});
