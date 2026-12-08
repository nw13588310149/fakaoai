import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startRound, startSession, submitAnswer, submitRecheck } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { journey, pickForKp, practiceLimit, starsOf, starTotals } from '../lib/journey.ts';
import { DAY } from '../lib/logic.ts';
import { answer, isPerfect, tally } from '../lib/play.ts';
import { applyAnswer, applyCount, applyRunEnd, awardBadges, BADGES, dayKey, daysToExam, emptyProfile, gainFor, levelOf, nextCombo, parseProfile, recentDays, streakOf, todayStat } from '../lib/profile.ts';
import type { AnswerOutcome, Profile } from '../lib/profile.ts';
import type { Saved } from '../lib/progress-store.ts';
import { newRun, routeKindOf } from '../lib/view.ts';
import { addWrong, markFixed, parseWrongBook, pruneWrong, WRONG_BOOK_MAX } from '../lib/wrong-book.ts';

const deck = sample as unknown as ContentDeck;
const T0 = Date.UTC(2026, 11, 8, 4);

const outcome = (o: Partial<AnswerOutcome> = {}): AnswerOutcome => ({ correct: true, guessed: false, mastered: false, recheckOk: false, cleared: false, combo: 1, ...o });
const rightOf = (id: string): string[] => deck.questions.find((q) => q.id === id)?.options.filter((o) => o.correct).map((o) => o.id) ?? [];
const wrongOf = (id: string): string[] => [deck.questions.find((q) => q.id === id)?.options.find((o) => !o.correct)?.id ?? 'A'];
const question = (id: string) => {
  const q = deck.questions.find((x) => x.id === id);
  assert.ok(q, `样本题库里要有 ${id}`);
  return q;
};
const fresh = (): Saved => ({ v: 1, deckId: deck.id, round: startSession(startRound(deck, deck.tiers)), clockOffset: 0 });
/** 记一道题到档案里 */
const earn = (profile: Profile, o: AnswerOutcome, now: number): Profile => applyAnswer(profile, o, gainFor(o), now);

test('经验值：确定地答对最多，蒙对和答错只给一点；连对有加成，有上限', () => {
  assert.deepEqual(gainFor(outcome()), { xp: 10, parts: [{ label: '答对', xp: 10 }] });
  assert.equal(gainFor(outcome({ combo: 2 })).xp, 10, '连对两题还没有加成');
  assert.equal(gainFor(outcome({ combo: 3 })).xp, 12);
  assert.equal(gainFor(outcome({ combo: 4 })).xp, 14);
  assert.equal(gainFor(outcome({ combo: 7 })).xp, 20);
  assert.equal(gainFor(outcome({ combo: 40 })).xp, 20, '连对加成封顶');
  assert.equal(gainFor(outcome({ guessed: true, combo: 0 })).xp, 3);
  assert.equal(gainFor(outcome({ correct: false, combo: 0 })).xp, 2);
  assert.ok(gainFor(outcome({ correct: false, combo: 0 })).xp < gainFor(outcome({ guessed: true, combo: 0 })).xp + 10, '乱点不比认真答划算');
  assert.equal(gainFor(outcome({ mastered: true })).xp, 30);
  assert.equal(gainFor(outcome({ recheckOk: true })).xp, 25);
  assert.equal(gainFor(outcome({ mastered: true, cleared: true })).xp, 80);
  assert.deepEqual(gainFor(outcome({ mastered: true, combo: 3 })).parts.map((p) => p.label), ['答对', '连对 3 题', '消灭考点']);

  assert.equal(nextCombo(2, true, false), 3);
  assert.equal(nextCombo(2, true, true), 0, '蒙对不算连对');
  assert.equal(nextCombo(9, false, false), 0);
});

test('等级：经验值够了升级，最高的称号以后还能接着升', () => {
  assert.deepEqual(levelOf(0), { level: 1, title: '预备考生', floor: 0, next: 60, progress: 0 });
  assert.equal(levelOf(59).level, 1);
  assert.deepEqual([levelOf(60).level, levelOf(60).title, levelOf(60).progress], [2, '入门考生', 0]);
  assert.equal(levelOf(110).progress, 0.5);
  assert.deepEqual([levelOf(4200).level, levelOf(4200).title, levelOf(4200).next], [10, '法考大师', 5700]);
  assert.deepEqual([levelOf(5700).level, levelOf(5700).title, levelOf(5700).floor, levelOf(5700).next], [11, '法考大师', 5700, 7200]);
  assert.equal(levelOf(100_000).level, 10 + Math.floor((100_000 - 4200) / 1500));
  assert.equal(levelOf(-5).level, 1);
  for (const xp of [0, 1, 59, 60, 899, 900, 4199, 4200, 5699, 5700, 99_999]) {
    const l = levelOf(xp);
    assert.ok(l.floor <= xp && xp < l.next && l.progress >= 0 && l.progress < 1, `经验值 ${xp} 要落在这一级的范围里`);
  }
});

test('连续天数：今天还没学时到昨天为止还算数，隔了一天就断', () => {
  let profile = emptyProfile();
  assert.deepEqual(streakOf(profile.days, T0), { count: 0, doneToday: false });
  for (const back of [2, 1, 0]) profile = earn(profile, outcome(), T0 - back * DAY);
  assert.deepEqual(streakOf(profile.days, T0), { count: 3, doneToday: true });
  assert.deepEqual(streakOf(profile.days, T0 + DAY), { count: 3, doneToday: false }, '第二天还没学：还是 3 天，等着接上');
  assert.deepEqual(streakOf(profile.days, T0 + 2 * DAY), { count: 0, doneToday: false }, '空了一整天：断了');
  profile = earn(profile, outcome(), T0 + 2 * DAY);
  assert.deepEqual(streakOf(profile.days, T0 + 2 * DAY), { count: 1, doneToday: true });

  const week = recentDays(profile.days, T0, 7);
  assert.equal(week.length, 7);
  assert.deepEqual([week[0].key, week[6].key, week[6].today, week[5].today], [dayKey(T0 - 6 * DAY), dayKey(T0), true, false]);
  assert.deepEqual(week.map((d) => Boolean(d.stat)), [false, false, false, false, true, true, true]);
  assert.deepEqual(todayStat(profile, T0), { xp: 10, answered: 1, correct: 1, mastered: 0, runs: 0 });
  assert.equal(todayStat(profile, T0 + 9 * DAY).xp, 0);

  assert.equal(daysToExam(dayKey(T0 + 10 * DAY), T0), 10);
  assert.equal(daysToExam(dayKey(T0), T0), 0);
  assert.equal(daysToExam(dayKey(T0 - DAY), T0), -1);
  assert.equal(daysToExam(null, T0), null);
  assert.equal(daysToExam('明年九月', T0), null);
});

test('记账和成就：答题、一局结束、导入和报错都记到档案里，成就只发一次', () => {
  let profile = earn(emptyProfile(), outcome({ mastered: true }), T0);
  assert.deepEqual([profile.xp, profile.totals.answered, profile.totals.correct, profile.totals.mastered, profile.bestCombo], [30, 1, 1, 1, 1]);
  let awarded = awardBadges(profile, T0);
  assert.deepEqual(awarded.fresh.map((b) => b.id), ['kp-1']);
  assert.equal(awarded.profile.badges['kp-1'], dayKey(T0));
  assert.deepEqual(awardBadges(awarded.profile, T0).fresh, [], '拿过的不再发');
  profile = awarded.profile;

  profile = earn(profile, outcome({ guessed: true, combo: 0 }), T0);
  profile = earn(profile, outcome({ correct: false, combo: 0 }), T0);
  assert.deepEqual([profile.totals.answered, profile.totals.correct], [3, 1], '蒙对和答错都不算「答对」');

  profile = earn(profile, outcome({ combo: 5 }), T0);
  profile = earn(profile, outcome({ recheckOk: true, combo: 6 }), T0);
  profile = earn(profile, outcome({ mastered: true, cleared: true, combo: 7 }), T0);
  assert.deepEqual([profile.bestCombo, profile.totals.rechecks, profile.totals.rounds], [7, 1, 1]);
  profile = applyRunEnd(profile, true, T0);
  profile = applyCount(applyCount(profile, 'imports'), 'reports');
  assert.deepEqual([profile.totals.perfectRuns, profile.totals.imports, profile.totals.reports, todayStat(profile, T0).runs], [1, 1, 1, 1]);
  awarded = awardBadges(profile, T0);
  assert.deepEqual(awarded.fresh.map((b) => b.id).sort(), ['clear-1', 'combo-5', 'importer', 'perfect', 'reporter']);

  /* 连续三天、累计 500 经验值 */
  let long = emptyProfile();
  for (let i = 0; i < 60; i++) long = earn(long, outcome(), T0 - (i % 3) * DAY);
  assert.ok(long.xp >= 500);
  assert.deepEqual(awardBadges(long, T0).fresh.map((b) => b.id).sort(), ['streak-3', 'xp-500']);
  assert.ok(BADGES.every((b) => b.title && b.how), '每个成就都要说清怎么拿');
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);

  /* 每天的数据只留最近 400 天 */
  let old = emptyProfile();
  for (let i = 0; i < 420; i++) old = earn(old, outcome(), T0 + i * DAY);
  assert.equal(Object.keys(old.days).length, 400);
  assert.equal(old.totals.answered, 420, '累计数不丢');
});

test('档案来路不明时要检查：坏掉的部分用空值，整个不对就给一份新的', () => {
  assert.deepEqual(parseProfile(null), emptyProfile());
  assert.deepEqual(parseProfile({ v: 2, xp: 999 }), emptyProfile());
  const profile = awardBadges(earn(emptyProfile(), outcome({ mastered: true }), T0), T0).profile;
  assert.deepEqual(parseProfile(JSON.parse(JSON.stringify(profile))), profile);
  const dirty = parseProfile({ v: 1, xp: -50, days: { '不是日期': { xp: 1 }, '2026-12-08': { xp: 'abc', answered: 2 } }, badges: { 'kp-1': '2026-12-08', 假成就: '2026-12-08' }, totals: { answered: 'x', mastered: 3 } });
  assert.equal(dirty.xp, 0);
  assert.deepEqual(dirty.days, { '2026-12-08': { xp: 0, answered: 2, correct: 0, mastered: 0, runs: 0 } });
  assert.deepEqual(dirty.badges, { 'kp-1': '2026-12-08' });
  assert.deepEqual([dirty.totals.answered, dirty.totals.mastered, dirty.totals.imports], [0, 3, 0]);
});

test('闯关地图：一关一个考点，状态和星星都来自引擎记的进度', () => {
  const blank = journey(deck, null, T0);
  assert.deepEqual(blank.map((s) => s.title), [...deck.tiers].sort((a, b) => b.weight - a.weight).filter((t) => deck.kps.some((k) => k.tier === t.id)).map((t) => `${t.label}档`), '没写科目的题库按档位分站，权重大的在前');
  assert.equal(blank.flatMap((s) => s.nodes).length, deck.kps.length);
  assert.ok(blank.flatMap((s) => s.nodes).every((n) => n.state === 'new' && n.stars === 0 && !n.due && n.passes === 0));
  assert.deepEqual(starTotals(blank), { got: 0, max: deck.kps.length * 3 });
  for (const node of blank.flatMap((s) => s.nodes)) {
    const mine = deck.questions.filter((q) => q.primaryKpId === node.kp.id).length;
    const rule = deck.tiers.find((t) => t.id === node.kp.tier);
    assert.equal(node.need, Math.min(rule?.passes ?? 1, mine), '要对几道不超过这一关的题数');
  }

  let round = startRound(deck, deck.tiers, undefined, { skipTiers: ['skip'] });
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-jm-01', selected: rightOf('q-jm-01'), guessed: false, now: T0 }).state;
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-xm-01', selected: wrongOf('q-xm-01'), guessed: false, now: T0 }).state;
  const nodes = journey(deck, round, T0).flatMap((s) => s.nodes);
  const node = (id: string) => {
    const hit = nodes.find((n) => n.kp.id === id);
    assert.ok(hit);
    return hit;
  };
  assert.deepEqual([node('shixiao-jieman').state, node('shixiao-jieman').stars, node('shixiao-jieman').due], ['done', 1, false]);
  assert.deepEqual([node('chexiaoquan-xiaomie').state, node('chexiaoquan-xiaomie').errors], ['weak', 1]);
  assert.equal(node('taier-liyi').state, 'skipped');
  const stage = journey(deck, round, T0).find((s) => s.nodes.some((n) => n.state === 'skipped'));
  assert.ok(stage && stage.total === stage.nodes.filter((n) => n.state !== 'skipped').length, '这一轮不练的不算在要消灭的数里');

  /* 第二天该抽查了；抽查过关拿第二颗星 */
  assert.equal(journey(deck, round, T0 + DAY).flatMap((s) => s.nodes).find((n) => n.kp.id === 'shixiao-jieman')?.due, true);
  const checked = submitRecheck(round, 'shixiao-jieman', true, T0 + DAY).state;
  assert.equal(starsOf(checked.progress['shixiao-jieman']), 2);
  assert.equal(starsOf({ ...checked.progress['shixiao-jieman'], recheckStage: 3 }), 3);
  assert.equal(starsOf(submitRecheck(round, 'shixiao-jieman', false, T0 + DAY).state.progress['shixiao-jieman']), 0, '抽查没过，星星收回');
  assert.equal(starsOf(undefined), 0);

  /* 写了科目的题库按科目分站，按首次出现的顺序 */
  const grouped: ContentDeck = { ...deck, kps: deck.kps.map((kp, i) => ({ ...kp, group: i % 2 ? '刑法' : '民法' })) };
  const stages = journey(grouped, null, T0);
  assert.deepEqual(stages.map((s) => s.title), ['民法', '刑法']);
  assert.deepEqual(stages.map((s) => s.nodes.length), [Math.ceil(deck.kps.length / 2), Math.floor(deck.kps.length / 2)]);
});

test('挑战某一关：只出这个考点的题，先出没做过的，不紧接着出同一道', () => {
  const kpId = 'ke-chexiao';
  const mine = deck.questions.filter((q) => q.primaryKpId === kpId);
  assert.ok(mine.length >= 2, '样本题库里这个考点要有两道以上的题');
  const first = pickForKp(deck, null, kpId);
  assert.equal(first?.primaryKpId, kpId);
  assert.notEqual(pickForKp(deck, null, kpId, first?.id)?.id, first?.id);
  assert.equal(pickForKp(deck, null, '没有这个考点'), null);
  assert.equal(practiceLimit(deck, kpId), Math.min(3, mine.length));
  assert.equal(practiceLimit(deck, '没有这个考点'), 0);

  const saved = fresh();
  assert.ok(first);
  const done = answer({ saved, deck, question: first, kind: 'practice', kpId, selected: rightOf(first.id), guessed: false, now: T0, combo: 0 });
  const second = pickForKp(deck, done.saved.round, kpId, first.id);
  assert.ok(second && second.id !== first.id && !done.saved.round.progress[kpId].usedQuestionIds.includes(second.id));
});

test('交一道题：引擎的判定和激励算在一起，激励不改变判定', () => {
  const saved = fresh();
  const q = question('q-jm-01');

  const right = answer({ saved, deck, question: q, kind: 'round', kpId: q.primaryKpId, selected: rightOf(q.id), guessed: false, now: T0, combo: 2 });
  assert.deepEqual(right.saved.round, submitAnswer(saved.round, deck, deck.tiers, { questionId: q.id, selected: rightOf(q.id), guessed: false, now: T0 }).state, '进度和直接问引擎完全一样');
  assert.deepEqual([right.fb.correct, right.fb.combo, right.fb.stars, right.outcome.mastered], [true, 3, 1, true]);
  assert.deepEqual(right.fb.gain.parts.map((p) => p.label), ['答对', '连对 3 题', '消灭考点']);

  const guess = answer({ saved, deck, question: q, kind: 'round', kpId: q.primaryKpId, selected: rightOf(q.id), guessed: true, now: T0, combo: 2 });
  assert.deepEqual([guess.fb.correct, guess.fb.combo, guess.fb.gain.xp, guess.fb.stars, guess.outcome.mastered], [true, 0, 3, 0, false]);

  const wrong = answer({ saved, deck, question: q, kind: 'round', kpId: q.primaryKpId, selected: wrongOf(q.id), guessed: false, now: T0, combo: 5 });
  assert.deepEqual([wrong.fb.correct, wrong.fb.combo, wrong.fb.gain.xp], [false, 0, 2]);
  assert.ok(wrong.fb.groups.length > 0 && wrong.fb.misjudgedIds.length > 0);
  assert.equal(wrong.saved.round.progress[q.primaryKpId].status, 'STRUGGLING');

  /* 抽查：确定地答对才算过，蒙对算没过 */
  const later = T0 + DAY;
  const pass = answer({ saved: right.saved, deck, question: q, kind: 'recheck', kpId: q.primaryKpId, selected: rightOf(q.id), guessed: false, now: later, combo: 0 });
  assert.deepEqual([pass.outcome.recheckOk, pass.fb.recheck?.ok, pass.fb.stars, pass.fb.gain.xp], [true, true, 2, 25]);
  assert.ok((pass.fb.recheck?.nextDue ?? 0) > later);
  const lucky = answer({ saved: right.saved, deck, question: q, kind: 'recheck', kpId: q.primaryKpId, selected: rightOf(q.id), guessed: true, now: later, combo: 0 });
  assert.deepEqual([lucky.fb.correct, lucky.outcome.recheckOk, lucky.fb.stars], [true, false, 0]);
  assert.equal(lucky.saved.round.progress[q.primaryKpId].status, 'STRUGGLING');

  /* 已经消灭的考点「再练一遍」：答对不改变什么，答错回到待消灭 */
  const again = answer({ saved: right.saved, deck, question: q, kind: 'practice', kpId: q.primaryKpId, selected: rightOf(q.id), guessed: false, now: later, combo: 0 });
  assert.deepEqual([again.saved.round.progress[q.primaryKpId].status, again.outcome.mastered, again.fb.stars, again.fb.gain.xp], ['MASTERED', false, 1, 10]);
  const slip = answer({ saved: right.saved, deck, question: q, kind: 'practice', kpId: q.primaryKpId, selected: wrongOf(q.id), guessed: false, now: later, combo: 0 });
  assert.deepEqual([slip.saved.round.progress[q.primaryKpId].status, slip.fb.stars], ['STRUGGLING', 0]);
});

test('一局的战绩：边答边记；完美一局要至少三道、全部确定地答对', () => {
  let run = newRun('round', 120);
  assert.deepEqual([run.results.length, run.xp, run.xpBefore, run.badges.length], [0, 0, 120, 0]);
  run = tally(run, outcome({ combo: 1 }), 10);
  run = tally(run, outcome({ combo: 2, mastered: true }), 30);
  assert.equal(isPerfect(run), false, '只有两道不算');
  run = tally(run, outcome({ combo: 3 }), 12);
  assert.deepEqual([run.results, run.mastered, run.xp, run.bestCombo, isPerfect(run)], [['right', 'right', 'right'], 1, 52, 3, true]);
  assert.equal(isPerfect(tally(run, outcome({ guessed: true, combo: 0 }), 3)), false, '蒙对一道就不完美');
  assert.equal(tally(run, outcome({ correct: false, combo: 0 }), 2).results[3], 'wrong');

  assert.equal(routeKindOf({ name: 'summary', why: 'done' }, newRun('recheck', 0)), 'recheck');
  assert.equal(routeKindOf({ name: 'summary', why: 'done' }, newRun('practice', 0, 'ke-chexiao')), 'round', '专练用闯关的地址');
  assert.equal(routeKindOf({ name: 'cleared' }, null), 'round');
  assert.equal(routeKindOf({ name: 'question', kind: 'recheck', questionId: 'q', kpId: 'k', reason: 'recheck' }, newRun('round', 0)), 'recheck');
});

test('错题本：答错记一笔，再错次数加一并挪到最前，确定地答对了标成已订正', () => {
  let book = addWrong([], { q: 'q1', kp: 'k1', at: T0, selected: ['A'] });
  book = addWrong(book, { q: 'q2', kp: 'k1', at: T0 + 1, selected: ['B', 'C'] });
  assert.deepEqual(book.map((e) => [e.q, e.times]), [['q2', 1], ['q1', 1]]);

  book = markFixed(book, 'q1', T0 + 2);
  assert.equal(book.find((e) => e.q === 'q1')?.fixedAt, T0 + 2);
  assert.deepEqual(markFixed(book, '不在本子里', T0 + 3), book);
  assert.equal(markFixed(book, 'q1', T0 + 9).find((e) => e.q === 'q1')?.fixedAt, T0 + 2, '已经订正过的不改时间');

  book = addWrong(book, { q: 'q1', kp: 'k1', at: T0 + 4, selected: ['D'] });
  assert.deepEqual(book[0], { q: 'q1', kp: 'k1', at: T0 + 4, selected: ['D'], times: 2 }, '又错了：回到待订正，排到最前');

  let many: ReturnType<typeof addWrong> = [];
  for (let i = 0; i < WRONG_BOOK_MAX + 20; i++) many = addWrong(many, { q: `q${i}`, kp: 'k', at: T0 + i, selected: ['A'] });
  assert.equal(many.length, WRONG_BOOK_MAX);
  assert.equal(many[0].q, `q${WRONG_BOOK_MAX + 19}`, '超过上限丢最旧的');

  assert.deepEqual(pruneWrong(book, new Set(['q2'])).map((e) => e.q), ['q2']);
  assert.deepEqual(parseWrongBook(JSON.parse(JSON.stringify(book))), book);
  assert.deepEqual(parseWrongBook('乱写的'), []);
  assert.deepEqual(parseWrongBook([null, { q: 'q1' }, { q: 'q9', kp: 'k', at: 5, selected: ['A', 7], times: -2 }]), [{ q: 'q9', kp: 'k', at: 5, selected: ['A'], times: 1 }]);
});
