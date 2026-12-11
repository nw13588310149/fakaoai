import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardLabel, boardStat, emptyFocusLog, habitDays, MAX_PICKS, parseFocusLog, recordPick, scopeOf, suggestBoard, suggestSubject, todaySubject } from '../lib/focus.ts';
import type { BoardStat, SubjectStat } from '../lib/focus.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 11, 9).getTime();
const board = (id: string, attempts: number, errors: number, left = 10): BoardStat => ({ id, title: `机构题 · ${id}`, total: 20, left, attempts, errors });
const subject = (title: string, attempts: number, errors: number, left = 5): SubjectStat => ({ title, kpIds: [`${title}-1`, `${title}-2`], total: 5, left, attempts, errors });

test('今日方向：选择按天记，同一天同一份题库只留最新的；隔天不算今天的', () => {
  let log = recordPick(emptyFocusLog(), 'mock-sanguo', '国际法', NOW);
  log = recordPick(log, 'mock-sanguo', '国际私法', NOW + 1000);
  assert.equal(log.picks.length, 1);
  assert.equal(todaySubject(log, 'mock-sanguo', NOW), '国际私法');
  assert.equal(todaySubject(log, 'mock-sanguo', NOW + DAY), null);
  assert.equal(todaySubject(log, 'mock-xingfa', NOW), null);
  for (let i = 0; i < MAX_PICKS + 5; i++) log = recordPick(log, `d${i}`, null, NOW + i);
  assert.equal(log.picks.length, MAX_PICKS);
});

test('今日方向：只有一个科目或没选时不限定范围；选了就只出它的考点', () => {
  const subs = [subject('国际法', 0, 0), subject('国际私法', 0, 0)];
  assert.equal(scopeOf(subs, null), null);
  assert.equal(scopeOf([subs[0]], '国际法'), null);
  assert.deepEqual([...(scopeOf(subs, '国际私法') ?? [])], ['国际私法-1', '国际私法-2']);
  assert.equal(scopeOf(subs, '不存在'), null);
});

test('建议：先补错误率高的（作答要够数），其次好几天没练的，再次最近常练的', () => {
  const log0 = emptyFocusLog();
  /* 只答了 4 道错 3 道：不够数，不说薄弱 */
  assert.equal(suggestBoard([board('a', 4, 3), board('b', 0, 0)], log0, NOW), null);
  const weak = suggestBoard([board('a', 40, 8), board('b', 30, 15)], log0, NOW);
  assert.equal(weak?.deckId, 'b');
  assert.equal(weak?.label, '错误率 50%，建议先补');
  /* 已经清零的不建议 */
  assert.equal(suggestBoard([board('b', 30, 15, 0)], log0, NOW), null);

  let log = recordPick(log0, 'a', null, NOW - 6 * DAY);
  log = recordPick(log, 'b', null, NOW - DAY);
  const stale = suggestBoard([board('a', 20, 2), board('b', 20, 2)], log, NOW);
  assert.equal(stale?.reason, 'stale');
  assert.equal(stale?.deckId, 'a');

  let habit = emptyFocusLog();
  for (let i = 0; i < 4; i++) habit = recordPick(habit, 'b', null, NOW - i * DAY);
  assert.equal(habitDays(habit, NOW).get('b'), 4);
  const h = suggestBoard([board('a', 20, 2), board('b', 20, 2)], habit, NOW);
  assert.equal(h?.reason, 'habit');
  assert.equal(h?.deckId, 'b');
});

test('建议科目：错误率最高的；只有一个科目或作答不够数不建议', () => {
  assert.equal(suggestSubject([subject('商法', 50, 30)]), null);
  assert.equal(suggestSubject([subject('商法', 5, 4), subject('经济法', 5, 4)]), null);
  assert.deepEqual(suggestSubject([subject('商法', 50, 10), subject('经济法', 20, 12)]), { subject: '经济法', label: '错误率 60%' });
});

test('板块统计、名字、读回的记录要检查形状', () => {
  assert.deepEqual(boardStat('x', '机构题 · 刑法', 35, null), { id: 'x', title: '机构题 · 刑法', total: 35, left: 35, attempts: 0, errors: 0 });
  assert.equal(boardLabel('机构题 · 刑法'), '刑法');
  assert.equal(boardLabel('机构题 · 综合（未分科目）'), '综合');
  assert.deepEqual(parseFocusLog({ v: 2, picks: [] }), emptyFocusLog());
  const ok = { day: '2026-12-11', deckId: 'a', subject: null, at: NOW };
  assert.deepEqual(parseFocusLog({ v: 1, picks: [ok, { day: 1 }, null] }).picks, [ok]);
});
