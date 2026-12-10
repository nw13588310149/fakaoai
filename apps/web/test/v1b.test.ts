import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { addExam, buildPaper, examMinutes, examSizes, EXAM_HISTORY_MAX, gradePaper, parseExamHistory, pointsOf } from '../lib/exam.ts';
import type { ExamRecord } from '../lib/exam.ts';
import { indexDeck } from '../lib/logic.ts';
import { isLawFav, noteOf, NOTE_TEXT_MAX, parseLawFavs, parseNotes, setNote, toggleLawFav } from '../lib/notes.ts';
import { dayKey, emptyProfile } from '../lib/profile.ts';
import { filterWrong, reminders, searchDeck, shouldNotify, trail } from '../lib/record.ts';
import { mergeTime, progressWeight, resolveItem, unionList } from '../lib/sync-shared.ts';
import { addTime, dayMs, parseTimeLog, studyText, totalMs } from '../lib/time-log.ts';
import { stageTitleOf } from '../lib/today.ts';
import type { WrongEntry } from '../lib/wrong-book.ts';

const deck = sample as unknown as ContentDeck;
const index = indexDeck(deck);
const subjectOf = (q: ContentQuestion): string => stageTitleOf(deck, index.kp.get(q.primaryKpId) ?? deck.kps[0]);
const DAY = 24 * 60 * 60 * 1000;
/* 用本地时间的中午，免得时区把日期算到前后一天 */
const T0 = new Date(2026, 11, 9, 12).getTime();
const rightOf = (q: ContentQuestion): string[] => q.options.filter((o) => o.correct).map((o) => o.id);

test('模拟考试：题量档位、时间、组卷', () => {
  assert.deepEqual(examSizes(0), []);
  assert.deepEqual(examSizes(15), [15]);
  assert.deepEqual(examSizes(84), [20, 50, 84]);
  assert.deepEqual(examSizes(100), [20, 50, 100]);
  assert.deepEqual(examSizes(250), [20, 50, 100]);
  assert.deepEqual(examSizes(21), [21], '和全部只差一两道的档不单列，免得出现「20 题 / 21 题」两个差不多的选项');
  assert.deepEqual(examSizes(55), [20, 55], '55 离 50 太近，50 那档不要');
  assert.equal(examMinutes(100), 180);
  assert.equal(examMinutes(1), 5, '再少也给 5 分钟');

  const total = deck.questions.length;
  const size = Math.min(10, total);
  const paper = buildPaper(deck, size, 42, subjectOf);
  assert.equal(paper.length, size);
  assert.equal(new Set(paper).size, size, '不重复出题');
  assert.ok(paper.every((id) => index.question.has(id)));
  assert.deepEqual(buildPaper(deck, size, 42, subjectOf), paper, '同一个种子抽出来的卷子一样（刷新页面能接着考）');
  assert.equal(buildPaper(deck, total + 50, 7, subjectOf).length, total, '题库不够就有多少出多少');
  assert.deepEqual(buildPaper(deck, 0, 7, subjectOf), []);
  /* 同一科的题排在一起 */
  const subjects = paper.map((id) => subjectOf(index.question.get(id) as ContentQuestion));
  assert.equal(subjects.filter((s, i) => i === 0 || s !== subjects[i - 1]).length, new Set(subjects).size);
});

test('模拟考试：判卷。少选多选都不得分，没答的不得分', () => {
  const ids = deck.questions.slice(0, 6).map((q) => q.id);
  const qs = ids.map((id) => index.question.get(id) as ContentQuestion);
  const full = qs.reduce((n, q) => n + pointsOf(q.type), 0);

  const allRight = gradePaper(deck, ids, Object.fromEntries(qs.map((q) => [q.id, rightOf(q)])), subjectOf);
  assert.deepEqual([allRight.score, allRight.full, allRight.right, allRight.answered, allRight.count, allRight.wrong.length], [full, full, 6, 6, 6, 0]);
  assert.equal(
    allRight.subjects.reduce((n, s) => n + s.count, 0),
    6,
  );

  const none = gradePaper(deck, ids, {}, subjectOf);
  assert.deepEqual([none.score, none.right, none.answered, none.wrong.length], [0, 0, 0, 6]);
  assert.ok(none.wrong.every((w) => w.selected.length === 0));

  /* 第一题选一个错的，其余全对 */
  const first = qs[0];
  const wrongPick = [first.options.find((o) => !o.correct)?.id ?? ''];
  const mixed = gradePaper(deck, ids, { ...Object.fromEntries(qs.map((q) => [q.id, rightOf(q)])), [first.id]: wrongPick }, subjectOf);
  assert.equal(mixed.score, full - pointsOf(first.type));
  assert.deepEqual(mixed.wrong, [{ q: first.id, selected: wrongPick }]);
  /* 多选题少选不得分 */
  const multi = deck.questions.find((q) => rightOf(q).length > 1);
  if (multi) assert.equal(gradePaper(deck, [multi.id], { [multi.id]: rightOf(multi).slice(0, 1) }, subjectOf).score, 0);
  assert.equal(gradePaper(deck, ['不存在的题'], {}, subjectOf).count, 0);
});

test('考试记录：新的在前，最多留 30 次，坏数据丢掉', () => {
  const rec = (n: number): ExamRecord => ({ id: `e-${n}`, deckId: 'd', deckTitle: '题库', at: T0 + n, count: 20, minutes: 36, usedMs: 1000, score: 10, full: 25, right: 9, answered: 18, subjects: [], wrong: [] });
  let history: ExamRecord[] = [];
  for (let i = 0; i < 35; i++) history = addExam(history, rec(i));
  assert.equal(history.length, EXAM_HISTORY_MAX);
  assert.equal(history[0].id, 'e-34');
  assert.equal(addExam(history, { ...rec(34), score: 20 }).filter((r) => r.id === 'e-34').length, 1, '同一场只记一次');
  const parsed = parseExamHistory([rec(1), null, { id: 1 }, rec(5), { ...rec(3), wrong: [{ q: 'q1', selected: ['A', 2] }, { nope: 1 }], subjects: [{ title: '民法', right: 1, count: 2 }, 5] }]);
  assert.deepEqual(
    parsed.map((r) => r.id),
    ['e-5', 'e-3', 'e-1'],
  );
  assert.deepEqual(parsed[1].wrong, [{ q: 'q1', selected: ['A'] }]);
  assert.deepEqual(parsed[1].subjects, [{ title: '民法', right: 1, count: 2 }]);
  assert.deepEqual(parseExamHistory('x'), []);
});

test('同步：只有一边改过就用改过的那边，不受设备时钟快慢影响', () => {
  const base = T0;
  const remote = { key: 'settings', value: { dailyGoal: 60 }, at: base };
  /* 本地在对齐以后改过，但这台设备的钟慢，记的时间反而早 */
  const slow = resolveItem({ key: 'settings', value: { dailyGoal: 100 }, at: base - 5000 }, remote, base);
  assert.equal(slow?.winner, 'local');
  assert.ok((slow?.item.at ?? 0) > remote.at, '发给服务器时时间要比服务器上的新，不然会被当成旧数据拒掉');
  /* 本地没动过，服务器上被另一台设备改了 */
  const pulled = resolveItem({ key: 'progress:d', value: { round: { round: 2, answered: 90 } }, at: base }, { key: 'progress:d', value: { round: { round: 1, answered: 3 } }, at: base + 10 }, base);
  assert.equal(pulled?.winner, 'remote', '另一台设备清空重来也要跟过来，不能因为本地学得多就不认');
  /* 收藏：另一台设备取消了一条，这边没动过 → 跟着取消，不会又并回来 */
  const favGone = resolveItem({ key: 'fav:d', value: [{ q: 'a', kp: 'k', at: 1 }, { q: 'b', kp: 'k', at: 2 }], at: base }, { key: 'fav:d', value: [{ q: 'b', kp: 'k', at: 2 }], at: base + 10 }, base);
  assert.equal(favGone?.winner, 'remote');
});

test('同步：第一次登录或两边都改过时，不让少的盖掉多的', () => {
  const light = { round: { round: 1, answered: 2 } };
  const heavy = { round: { round: 1, answered: 150 } };
  /* 新设备上刚做了两题（时间更新）再登录：账号里的进度不能被盖掉 */
  assert.equal(resolveItem({ key: 'progress:d', value: light, at: T0 + 100 }, { key: 'progress:d', value: heavy, at: T0 })?.winner, 'remote');
  /* 反过来：这台设备上学了很多（时间早），账号里只有一点（时间新）：用这台设备的 */
  const keep = resolveItem({ key: 'progress:d', value: heavy, at: T0 }, { key: 'progress:d', value: light, at: T0 + 100 });
  assert.equal(keep?.winner, 'local');
  assert.ok((keep?.item.at ?? 0) > T0 + 100);
  assert.equal(progressWeight({ round: { round: 2, answered: 1 } }) > progressWeight(heavy), true, '轮次高的算学得多');
  assert.equal(progressWeight('坏的'), -1);
  /* 两边都改过（都和上次对齐时不一样） */
  assert.equal(resolveItem({ key: 'progress:d', value: light, at: T0 + 100 }, { key: 'progress:d', value: heavy, at: T0 + 50 }, T0)?.winner, 'remote');
  /* 学习档案：经验多的那份 */
  assert.equal(resolveItem({ key: 'profile', value: { xp: 30 }, at: T0 + 100 }, { key: 'profile', value: { xp: 900 }, at: T0 })?.winner, 'remote');
  /* 收藏、笔记、法条收藏：两边并起来 */
  const fav = resolveItem({ key: 'fav:d', value: [{ q: 'a', kp: 'k', at: 5 }], at: T0 + 100 }, { key: 'fav:d', value: [{ q: 'b', kp: 'k', at: 9 }], at: T0 });
  assert.equal(fav?.winner, 'merged');
  assert.deepEqual(
    (fav?.item.value as { q: string }[]).map((e) => e.q),
    ['b', 'a'],
  );
  assert.equal(resolveItem({ key: 'notes:d', value: [{ q: 'a', kp: 'k', text: '旧', at: 5 }], at: T0 }, { key: 'notes:d', value: [{ q: 'a', kp: 'k', text: '新', at: 9 }], at: T0 + 1 })?.winner, 'merged');
  assert.equal(resolveItem({ key: 'favlaw', value: [{ id: 'x#1', at: 5 }], at: T0 }, { key: 'favlaw', value: [{ id: 'y#2', at: 9 }], at: T0 + 1 })?.winner, 'merged');
  /* 设置没有专门的规则：谁新用谁 */
  assert.equal(resolveItem({ key: 'settings', value: { a: 1 }, at: T0 + 100 }, { key: 'settings', value: { a: 2 }, at: T0 })?.winner, 'local');
  assert.equal(resolveItem({ key: 'settings', value: { a: 1 }, at: T0 }, { key: 'settings', value: { a: 2 }, at: T0 + 100 })?.winner, 'remote');
});

test('同步：考试记录和学习时长总是两边并起来', () => {
  const a = [{ id: 'e-1', at: 10 }];
  const b = [{ id: 'e-2', at: 20 }];
  const exams = resolveItem({ key: 'exams', value: a, at: T0 + 5 }, { key: 'exams', value: b, at: T0 }, T0);
  assert.equal(exams?.winner, 'merged', '哪怕只有本地改过也并，反正只增不减');
  assert.deepEqual(exams?.item.value, [...b, ...a]);
  assert.deepEqual(unionList([{ id: 'x', at: 1, v: '旧' }], [{ id: 'x', at: 2, v: '新' }]), [{ id: 'x', at: 2, v: '新' }], '同一条留新的');
  assert.equal(unionList([{ id: 'a', at: 1 }, { id: 'b', at: 2 }, { id: 'c', at: 3 }], [], 2).length, 2);

  const merged = mergeTime({ '2026-12-09': { pc: 600_000 }, '2026-12-08': { pc: 100 } }, { '2026-12-09': { pc: 300_000, phone: 120_000 } });
  assert.deepEqual(merged, { '2026-12-08': { pc: 100 }, '2026-12-09': { pc: 600_000, phone: 120_000 } });
  const time = resolveItem({ key: 'time', value: { '2026-12-09': { pc: 600_000 } }, at: T0 }, { key: 'time', value: { '2026-12-09': { phone: 120_000 } }, at: T0 + 9 });
  assert.equal(time?.winner, 'merged');
  assert.deepEqual(time?.item.value, { '2026-12-09': { pc: 600_000, phone: 120_000 } });
});

test('笔记：一道题一条，写空就是删；法条收藏：再点一次取消', () => {
  let notes = setNote([], { q: 'q1', kp: 'k1', text: '  善意取得要看交付  ', at: T0 });
  notes = setNote(notes, { q: 'q2', kp: 'k1', text: '第二条', at: T0 + 1 });
  assert.deepEqual(
    notes.map((n) => n.q),
    ['q2', 'q1'],
  );
  assert.equal(noteOf(notes, 'q1')?.text, '善意取得要看交付', '前后的空格去掉');
  notes = setNote(notes, { q: 'q1', kp: 'k1', text: '改过了', at: T0 + 2 });
  assert.equal(notes.length, 2);
  assert.equal(notes[0].text, '改过了');
  assert.equal(setNote(notes, { q: 'q1', kp: 'k1', text: '   ', at: T0 + 3 }).length, 1, '写空就是删掉');
  assert.equal(setNote([], { q: 'q', kp: 'k', text: '字'.repeat(NOTE_TEXT_MAX + 50), at: T0 })[0].text.length, NOTE_TEXT_MAX);
  assert.deepEqual(
    parseNotes([{ q: 'a', kp: 'k', text: '有', at: 2 }, { q: 'a', kp: 'k', text: '重复', at: 3 }, { q: 'b', kp: 'k', text: '  ', at: 4 }, null, { q: 'c' }, { q: 'd', kp: 'k', text: '新', at: 9 }]).map((n) => n.q),
    ['d', 'a'],
  );

  const entry = { law: 'civil-code', lawTitle: '民法典', article: '第一百四十三条', text: '具备下列条件的民事法律行为有效……', at: T0 };
  let favs = toggleLawFav([], entry);
  assert.equal(isLawFav(favs, 'civil-code', '第一百四十三条'), true);
  assert.equal(favs[0].id, 'civil-code#第一百四十三条');
  favs = toggleLawFav(favs, { ...entry, article: '第一百四十四条', at: T0 + 1 });
  assert.equal(favs.length, 2);
  favs = toggleLawFav(favs, entry);
  assert.deepEqual(
    favs.map((f) => f.article),
    ['第一百四十四条'],
  );
  assert.equal(parseLawFavs([favs[0], { law: 'x' }, null, favs[0]]).length, 1);
});

test('学习时长：按天按设备记，各台设备加起来', () => {
  const today = dayKey(T0);
  const yesterday = dayKey(T0 - DAY);
  let log = addTime({}, today, 'pc', 60_000);
  log = addTime(log, today, 'pc', 30_000);
  log = addTime(log, today, 'phone', 600_000);
  log = addTime(log, yesterday, 'pc', 3_600_000);
  assert.equal(addTime(log, today, 'pc', 0), log, '没有时长就不动');
  assert.equal(dayMs(log, today), 690_000);
  assert.equal(totalMs(log, T0, 1), 690_000);
  assert.equal(totalMs(log, T0, 7), 690_000 + 3_600_000);
  assert.equal(totalMs(log, T0), 690_000 + 3_600_000);
  assert.equal(dayMs(addTime({}, today, 'pc', 30 * 3_600_000), today), DAY, '一天最多算 24 小时');
  assert.equal(studyText(0), '0 分钟');
  assert.equal(studyText(20_000), '不到 1 分钟');
  assert.equal(studyText(35 * 60_000), '35 分钟');
  assert.equal(studyText(80 * 60_000), '1 小时 20 分');
  assert.equal(studyText(120 * 60_000), '2 小时');
  assert.deepEqual(parseTimeLog({ [today]: { pc: 1000, bad: -5, text: 'x' }, '不是日期': { pc: 1 }, [yesterday]: 'x' }), { [today]: { pc: 1000 } });
  assert.deepEqual(parseTimeLog(null), {});
});

test('错题筛选、学习轨迹', () => {
  const book: WrongEntry[] = [
    { q: 'a', kp: 'k', at: T0 - 1 * DAY, selected: ['A'], times: 1 },
    { q: 'b', kp: 'k', at: T0 - 10 * DAY, selected: ['A'], times: 3 },
    { q: 'c', kp: 'k', at: T0 - 2 * DAY, selected: ['A'], times: 2 },
  ];
  assert.deepEqual(
    filterWrong(book, 'all', T0).map((e) => e.q),
    ['a', 'c', 'b'],
  );
  assert.deepEqual(
    filterWrong(book, 'week', T0).map((e) => e.q),
    ['a', 'c'],
  );
  assert.deepEqual(
    filterWrong(book, 'often', T0).map((e) => e.q),
    ['b', 'c'],
    '错得多的在前',
  );

  const profile = emptyProfile();
  profile.days[dayKey(T0)] = { xp: 80, answered: 10, correct: 7, mastered: 2, runs: 1 };
  profile.days[dayKey(T0 - 3 * DAY)] = { xp: 20, answered: 3, correct: 1, mastered: 0, runs: 1 };
  const time = addTime({}, dayKey(T0 - DAY), 'pc', 900_000);
  const exam = { id: 'e-1', deckId: 'd', deckTitle: '', at: T0 - 3 * DAY, count: 20, minutes: 36, usedMs: 1, score: 10, full: 25, right: 9, answered: 20, subjects: [], wrong: [] };
  const days = trail(profile, time, [exam], T0, 30);
  assert.deepEqual(
    days.map((d) => d.key),
    [dayKey(T0), dayKey(T0 - DAY), dayKey(T0 - 3 * DAY)],
    '只列有记录的日子，从近到远',
  );
  assert.deepEqual([days[0].answered, days[0].correct, days[0].mastered], [10, 7, 2]);
  assert.equal(days[1].ms, 900_000);
  assert.equal(days[2].exams.length, 1);
  assert.equal(trail(profile, time, [exam], T0, 2).length, 2);
});

test('提醒：只列现在确实有事的；到点提醒一天一次，目标完成了就不提', () => {
  const quiet = reminders({ due: 0, goal: 60, xpToday: 60, wrongOpen: 0, examDays: null, streak: 5, hour: 21 });
  assert.deepEqual(quiet, []);
  const busy = reminders({ due: 4, goal: 60, xpToday: 0, wrongOpen: 7, examDays: 12, streak: 3, hour: 21 });
  assert.deepEqual(
    busy.map((r) => r.id),
    ['recheck', 'goal', 'streak', 'wrong', 'exam'],
  );
  assert.ok(busy[0].title.includes('4'));
  assert.equal(reminders({ due: 0, goal: 60, xpToday: 20, wrongOpen: 0, examDays: 200, streak: 3, hour: 9 })[0].title, '今天的目标还差 40 经验');
  assert.equal(reminders({ due: 0, goal: 60, xpToday: 0, wrongOpen: 0, examDays: null, streak: 3, hour: 9 }).some((r) => r.id === 'streak'), false, '白天不催连续天数');

  const at = (h: number, m: number): number => new Date(2026, 11, 9, h, m).getTime();
  assert.equal(shouldNotify('20:00', at(19, 59), null, false), false);
  assert.equal(shouldNotify('20:00', at(20, 0), null, false), true);
  assert.equal(shouldNotify('20:00', at(21, 30), dayKey(at(21, 30)), false), false, '今天提醒过了');
  assert.equal(shouldNotify('20:00', at(21, 30), '2026-12-08', false), true);
  assert.equal(shouldNotify('20:00', at(21, 30), null, true), false, '目标完成了不提');
  assert.equal(shouldNotify('乱写', at(21, 30), null, false), false);
});

test('题库内搜索：考点按名字，题目按题干，多个词要都出现', () => {
  assert.deepEqual(searchDeck(deck, '   '), { kps: [], questions: [] });
  const kp = deck.kps[0];
  const word = kp.title.slice(0, 2);
  const hit = searchDeck(deck, word, 50);
  assert.ok(hit.kps.some((h) => h.id === kp.id));
  assert.ok(hit.kps.every((h) => h.title.includes(word) && h.kind === 'kp'));
  const q = deck.questions[0];
  const stemWord = q.stem.slice(2, 6);
  const found = searchDeck(deck, stemWord, 50).questions;
  assert.ok(found.some((h) => h.id === q.id && h.kpId === q.primaryKpId));
  assert.equal(searchDeck(deck, `${stemWord} 绝对不会出现的词xyz`).questions.length, 0);
  assert.ok(searchDeck(deck, word, 1).kps.length <= 1);
});
