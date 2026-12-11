import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TierRule } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { allPlans, autoKps, dailyPlan, parseSetups, questionsPerKp, REVIEW_DAYS } from '../lib/study-setup.ts';

const NOW = new Date(2026, 11, 11, 9).getTime();
const tiers = [
  { id: 'must', label: '必拿', weight: 4, passes: 2, distinctTypes: true, skippable: false },
  { id: 'pick', label: '选学', weight: 2, passes: 1, distinctTypes: false, skippable: true },
] as TierRule[];
const deck = { kps: [{ id: 'a', tier: 'must' }, { id: 'b', tier: 'pick' }, { id: 'c', tier: 'must' }] } as unknown as ContentDeck;

test('学习计划：每个考点约几道题按档位过关题数平均，再乘重做系数；可以只算一个科目', () => {
  // (2 + 1 + 2) / 3 × 1.5 = 2.5
  assert.equal(questionsPerKp(deck, tiers), 2.5);
  assert.equal(questionsPerKp(deck, tiers, new Set(['b'])), 1.5);
  assert.equal(questionsPerKp(deck, tiers, new Set(['x'])), 0);
});

test('学习计划：按考试日期算时离考试够远先留复习天数，至少每天 1 个；没有考试日期按标准', () => {
  assert.equal(autoKps(100, REVIEW_DAYS * 2 + 40), Math.ceil(100 / (REVIEW_DAYS + 40)));
  assert.equal(autoKps(100, 50), 2);
  assert.equal(autoKps(3, 300), 1);
  assert.equal(autoKps(100, null), 2);
  assert.equal(autoKps(0, 100), 0);
});

test('学习计划：每天几个考点 → 约几道题、几组、几分钟、哪天练完、离考试还剩几天', () => {
  const p = dailyPlan('standard', { left: 10, perKp: 3, examDays: 30, sessionSize: 10, now: NOW });
  assert.equal(p.kpsPerDay, 2);
  assert.equal(p.questions, 6);
  assert.equal(p.sessions, 1);
  assert.equal(p.minutes, 5);
  assert.equal(p.days, 5);
  assert.equal(p.finishAt, new Date(2026, 11, 15).getTime());
  assert.equal(p.spare, 25);
});

test('学习计划：节奏太慢考试前练不完时 spare 是负数；练完了是 0 天；剩的比每天的少就按剩的算', () => {
  const slow = dailyPlan('light', { left: 10, perKp: 2, examDays: 3, sessionSize: 10, now: NOW });
  assert.equal(slow.days, 10);
  assert.equal(slow.spare, -7);
  const done = dailyPlan('sprint', { left: 0, perKp: 2, examDays: 3, sessionSize: 10, now: NOW });
  assert.deepEqual([done.kpsPerDay, done.questions, done.sessions, done.days], [0, 0, 0, 0]);
  const few = dailyPlan('sprint', { left: 2, perKp: 2, examDays: null, sessionSize: 10, now: NOW });
  assert.equal(few.kpsPerDay, 2);
  assert.equal(few.spare, null);
  assert.deepEqual(allPlans({ left: 10, perKp: 2, examDays: null, sessionSize: 10, now: NOW }).map((x) => x.pace), ['auto', 'light', 'standard', 'sprint']);
});

test('学习计划：读回本地存的计划，格式不对的丢掉', () => {
  const ok = { v: 1, deckId: 'mock-sanguo', subject: '国际私法', sort: 'errors', pace: 'auto', at: NOW };
  const parsed = parseSetups({ 'mock-sanguo': ok, other: { ...ok }, bad: { ...ok, deckId: 'bad', sort: 'random' }, x: 3 });
  assert.deepEqual(Object.keys(parsed), ['mock-sanguo']);
  assert.deepEqual(parseSetups(null), {});
  assert.deepEqual(parseSetups([ok]), {});
});
