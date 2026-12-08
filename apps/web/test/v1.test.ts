import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueRechecks, startRound, submitAnswer } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { applyBackup, makeBackup, parseBackup } from '../lib/deck-store.ts';
import { buildDemo } from '../lib/demo.ts';
import { FAV_MAX, isFav, loadFavs, parseFavs, pruneFavs, saveFavs, toggleFav } from '../lib/favorites.ts';
import { journey } from '../lib/journey.ts';
import { indexDeck } from '../lib/logic.ts';
import { dayKey, emptyProfile } from '../lib/profile.ts';
import type { Profile } from '../lib/profile.ts';
import { DEFAULT_SETTINGS } from '../lib/progress-store.ts';
import { agoText, clockText, daySeries, durationText, fixedToday, percent, planStages, recommend, stageTitleOf, studyPlan, todayTasks, wrongByKp, wrongBySubject, WRONG_PER_DAY } from '../lib/today.ts';
import type { WrongEntry } from '../lib/wrong-book.ts';

const deck = sample as unknown as ContentDeck;
const DAY = 24 * 60 * 60 * 1000;
/* 用本地时间的中午，免得时区把日期算到前后一天 */
const T0 = new Date(2026, 11, 9, 12).getTime();

/* 测试里没有浏览器：用一个内存里的假存储顶替 window.localStorage */
const stored = new Map<string, string>();
(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      stored.set(key, value);
    },
    removeItem: (key: string) => {
      stored.delete(key);
    },
  },
};

/** 答了两道：诉讼时效届满答对（选学档，对 1 道就掌握），撤销权消灭答错 */
function playedRound() {
  let round = startRound(deck, deck.tiers, undefined, { skipTiers: ['skip'] });
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-jm-01', selected: ['B'], guessed: false, now: T0 }).state;
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-xm-01', selected: ['B'], guessed: false, now: T0 }).state;
  return round;
}

const withDays = (days: Record<number, { answered: number; correct: number; mastered: number }>): Profile['days'] =>
  Object.fromEntries(Object.entries(days).map(([back, d]) => [dayKey(T0 - Number(back) * DAY), { xp: d.correct * 10 + d.mastered * 20, answered: d.answered, correct: d.correct, mastered: d.mastered, runs: 1 }]));

test('今天的任务：练习和每日目标天天有，抽查和订正只在有事可做时出现', () => {
  const base = { answered: 0, sessionSize: 8, due: 0, openWrong: 0, fixedToday: 0, xp: 0, goal: 60 };
  const fresh = todayTasks(base);
  assert.deepEqual(fresh.map((t) => t.id), ['practice', 'goal']);
  assert.ok(fresh.every((t) => !t.done));
  assert.equal(fresh[0].detail, '0 / 8 题');

  const busy = todayTasks({ ...base, answered: 3, due: 2, openWrong: 12, fixedToday: 1, xp: 30 });
  assert.deepEqual(busy.map((t) => t.id), ['practice', 'recheck', 'wrong', 'goal']);
  assert.equal(busy[2].detail, `1 / ${WRONG_PER_DAY} 道`, '错题多的时候一天只要求订正几道');
  assert.equal(busy[2].done, false);

  const done = todayTasks({ ...base, answered: 9, openWrong: 0, fixedToday: 2, xp: 75 });
  assert.deepEqual(done.map((t) => [t.id, t.done]), [['practice', true], ['wrong', true], ['goal', true]]);
  assert.equal(done[0].detail, '8 / 8 题', '超过了也只显示到满');
  assert.equal(done[2].detail, '60 / 60 经验');
  assert.equal(todayTasks({ ...base, openWrong: 7, fixedToday: WRONG_PER_DAY }).find((t) => t.id === 'wrong')?.done, true, '今天订正够数就算完成，不要求清空');
});

test('推荐：只在没掌握的考点里挑，错过的排最前，其次是考频高的', () => {
  const nodes = journey(deck, playedRound(), T0).flatMap((s) => s.nodes);
  const picks = recommend(nodes, { 'ke-chexiao': { count: 3, years: [2024, 2025] } }, null, 3);
  assert.equal(picks.length, 3);
  assert.deepEqual([picks[0].kp.id, picks[0].reason], ['chexiaoquan-xiaomie', 'weak']);
  assert.match(picks[0].label, /错过 1 次/);
  assert.deepEqual([picks[1].kp.id, picks[1].reason], ['ke-chexiao', 'frequent']);
  assert.ok(!picks.some((p) => p.kp.id === 'shixiao-jieman'), '掌握了的不推荐');
  assert.ok(!picks.some((p) => p.kp.id === 'taier-liyi'), '这一轮不练的不推荐');
  assert.equal(new Set(picks.map((p) => p.kp.id)).size, picks.length, '不重复');

  const fresh = recommend(journey(deck, null, T0).flatMap((s) => s.nodes), null, deck.kps[2].id, 2);
  assert.deepEqual([fresh[0].kp.id, fresh[0].reason, fresh[0].label], [deck.kps[2].id, 'next', '接下来该学']);
  assert.equal(fresh.length, 2);
});

test('图表数据和学习计划：按最近一周的节奏算赶不赶得上', () => {
  const days = withDays({ 0: { answered: 10, correct: 8, mastered: 3 }, 2: { answered: 4, correct: 1, mastered: 4 } });
  const series = daySeries(days, T0, 4);
  assert.deepEqual(series.map((d) => d.answered), [0, 4, 0, 10]);
  assert.deepEqual(series.map((d) => d.rate), [null, 25, null, 80]);
  assert.deepEqual(series.map((d) => d.today), [false, false, false, true]);
  assert.equal(series[3].label, '12.9');

  assert.equal(studyPlan(0, 30, days, T0).status, 'done');
  assert.equal(studyPlan(10, null, days, T0).status, 'noDate');
  assert.equal(studyPlan(10, -3, days, T0).status, 'noDate', '考试日期过了等于没设');
  const idle = studyPlan(10, 20, {}, T0);
  assert.deepEqual([idle.status, idle.pace, idle.daysNeeded, idle.perDay], ['noPace', 0, null, 1]);
  /* 最近 7 天掌握了 7 个：每天 1 个 */
  const onTrack = studyPlan(10, 20, days, T0);
  assert.deepEqual([onTrack.status, onTrack.pace, onTrack.daysNeeded, onTrack.perDay], ['onTrack', 1, 10, 1]);
  const behind = studyPlan(10, 5, days, T0);
  assert.deepEqual([behind.status, behind.daysNeeded, behind.perDay], ['behind', 10, 2]);
});

test('这一轮走到哪一步：过一遍、逐个掌握、隔天抽查', () => {
  const before = planStages(null, deck.kps.length);
  assert.deepEqual(before.map((s) => [s.id, s.done, s.total, s.state]), [['seen', 0, 7, 'doing'], ['mastered', 0, 7, 'todo'], ['confirmed', 0, 7, 'todo']]);
  const stages = planStages(playedRound(), deck.kps.length);
  assert.deepEqual(stages.map((s) => [s.id, s.done, s.total, s.state]), [['seen', 2, 6, 'doing'], ['mastered', 1, 6, 'todo'], ['confirmed', 0, 6, 'todo']], '这一轮不练的考点不算在内');
});

test('错题归类：按考点、按科目，没订正的多的在前', () => {
  const index = indexDeck(deck);
  const [a, b, c] = deck.kps;
  const q = (kpId: string, n = 0): string => deck.questions.filter((x) => x.primaryKpId === kpId)[n].id;
  const book: WrongEntry[] = [
    { q: q(a.id), kp: a.id, at: T0 - 3 * DAY, selected: ['A'], times: 1 },
    { q: q(b.id), kp: b.id, at: T0 - DAY, selected: ['A'], times: 2 },
    { q: q(b.id, 1), kp: b.id, at: T0 - 2 * DAY, selected: ['C'], times: 1 },
    { q: q(c.id), kp: c.id, at: T0 - 5 * DAY, selected: ['B'], times: 4, fixedAt: T0 },
    { q: '已经删掉的题', kp: '已经删掉的考点', at: T0, selected: [], times: 1 },
  ];
  const groups = wrongByKp(book, index.kp);
  assert.deepEqual(groups.map((g) => [g.kp.id, g.open.length, g.fixed.length, g.times]), [[b.id, 2, 0, 3], [a.id, 1, 0, 1], [c.id, 0, 1, 4]]);
  assert.equal(groups[0].lastAt, T0 - DAY);
  assert.equal(fixedToday(book, T0), 1);
  assert.equal(fixedToday(book, T0 + DAY), 0);

  const subjects = wrongBySubject(groups, (kp) => stageTitleOf(deck, kp));
  assert.equal(subjects.reduce((n, s) => n + s.open, 0), 3);
  assert.equal(subjects.reduce((n, s) => n + s.fixed, 0), 1);
  assert.ok(subjects.every((s, i) => i === 0 || subjects[i - 1].open >= s.open), '没订正的多的科目在前');
  assert.equal(stageTitleOf(deck, a), deck.kps.some((k) => k.group) ? (a.group ?? '其他') : `${deck.tiers.find((t) => t.id === a.tier)?.label}档`);
});

test('时间和百分比的写法', () => {
  assert.equal(agoText(T0, T0), '今天');
  assert.equal(agoText(T0 - 14 * 60 * 60 * 1000, T0), '昨天', '按日历的天算，不按满 24 小时算');
  assert.equal(agoText(T0 - 3 * DAY, T0), '3 天前');
  assert.equal(agoText(T0 - 8 * DAY, T0), '12 月 1 日');
  assert.equal(clockText(0), '00:00');
  assert.equal(clockText(205_400), '03:25');
  assert.equal(durationText(400), '1 秒');
  assert.equal(durationText(32_000), '32 秒');
  assert.equal(durationText(65_000), '1 分 05 秒');
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(5, 0), 0);
  assert.equal(percent(9, 4), 100);
});

test('收藏：点一下收藏、再点取消；存得进、读得出；备份带着走', () => {
  stored.clear();
  const one = toggleFav([], { q: 'q1', kp: 'k1', at: T0 });
  const two = toggleFav(one, { q: 'q2', kp: 'k1', at: T0 + 1 });
  assert.deepEqual(two.map((e) => e.q), ['q2', 'q1'], '新收藏的在前');
  assert.ok(isFav(two, 'q1') && !isFav(two, 'q3'));
  assert.deepEqual(toggleFav(two, { q: 'q1', kp: 'k1', at: T0 + 2 }).map((e) => e.q), ['q2'], '再点一下是取消');
  assert.deepEqual(pruneFavs(two, new Set(['q2'])).map((e) => e.q), ['q2']);
  assert.deepEqual(parseFavs([{ q: 'a', kp: 'k', at: 1 }, { q: 'a', kp: 'k', at: 2 }, { q: 5 }, null, '乱写的']), [{ q: 'a', kp: 'k', at: 1 }], '坏的和重复的丢掉');
  assert.deepEqual(parseFavs('不是数组'), []);
  let many: ReturnType<typeof parseFavs> = [];
  for (let i = 0; i < FAV_MAX + 5; i++) many = toggleFav(many, { q: `q${i}`, kp: 'k', at: i });
  assert.equal(many.length, FAV_MAX, '超过上限丢最旧的');
  assert.equal(many[0].q, `q${FAV_MAX + 4}`);

  saveFavs(deck.id, two);
  assert.deepEqual(loadFavs(deck.id), two);
  const backup = makeBackup(new Date(T0), { ...DEFAULT_SETTINGS, onboarded: true }, deck.id, [deck.id]);
  assert.deepEqual(backup.favorites, { [deck.id]: two });
  const parsed = parseBackup(JSON.parse(JSON.stringify(backup)));
  assert.ok(parsed);
  stored.clear();
  applyBackup(parsed);
  assert.deepEqual(loadFavs(deck.id), two);
  saveFavs(deck.id, []);
  assert.deepEqual(loadFavs(deck.id), []);
  /* 1.0 以前导出的备份没有收藏：照样能导 */
  const old = parseBackup({ app: 'fakao', v: 1, exportedAt: '', settings: {}, active: null, decks: [], progress: [], profile: emptyProfile(), wrong: {} });
  assert.deepEqual(old?.favorites, {});
});

test('演示状态 rich：错题、收藏、每天的记录和到期抽查都是引擎算出来的', () => {
  const rich = buildDemo('rich', deck, T0);
  assert.ok(rich?.saved);
  assert.equal(rich.view, null);
  assert.ok(rich.wrong.some((e) => e.fixedAt === undefined), '有没订正的错题');
  assert.ok(rich.favs.length > 0);
  const active = Object.values(rich.profile.days).filter((d) => d.answered > 0).length;
  assert.ok(active >= 8, `学过的天数：${active}`);
  assert.equal(rich.profile.days[dayKey(T0)], undefined, '今天还没学');
  assert.ok(rich.profile.days[dayKey(T0 - DAY)]);
  assert.equal(rich.profile.totals.answered, Object.values(rich.profile.days).reduce((n, d) => n + d.answered, 0), '累计数和每天的记录对得上');
  assert.ok(dueRechecks(rich.saved.round, T0).length > 0, '掌握过的考点到期该抽查了');
  assert.equal(buildDemo('home', deck, T0)?.wrong.length, 1, 'home 演示里第二道故意答错');
});
