import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startRound, submitAnswer } from '@fakao/core';
import { validateContent } from '@fakao/content';
import type { ContentDeck } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { applyBackup, deletePrivateDeck, listPrivateDecks, makeBackup, parseBackup, parsePrivateDeck, savePrivateDeck } from '../lib/deck-store.ts';
import { buildDemo } from '../lib/demo.ts';
import { assembleDeck } from '../lib/ingest-shared.ts';
import { filterKps, nodeText, removeQuestion } from '../lib/logic.ts';
import { applyAnswer, emptyProfile, gainFor, loadProfile, saveProfile } from '../lib/profile.ts';
import { DEFAULT_SETTINGS, loadActiveDeckId, loadSettings, localProgressStore, parseSaved, parseSettings, saveActiveDeckId } from '../lib/progress-store.ts';
import type { Saved } from '../lib/progress-store.ts';
import { formatRoute, parseRoute, tabOf } from '../lib/route.ts';
import type { Route } from '../lib/route.ts';
import { addWrong, loadWrongBook, saveWrongBook } from '../lib/wrong-book.ts';

const deck = sample as unknown as ContentDeck;
const T0 = Date.UTC(2026, 11, 8, 12);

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

const myDeck = (now = T0): ContentDeck =>
  assembleDeck(
    '我的笔记',
    [
      {
        title: '善意取得',
        summary: '无权处分时，受让人善意、价格合理、已经交付，就取得所有权。',
        mindmap: { id: 'root', text: '善意取得', children: [{ id: 'n1', text: '受让时是善意' }, { id: 'n2', text: '价格合理' }] },
        excerpt: '受让人受让时是善意，以合理的价格转让，并且已经登记或者交付的，受让人取得所有权。',
        questions: [
          {
            type: 'judge',
            stem: '受让人明知出卖人无权处分，仍然可以善意取得。',
            options: [
              { text: '正确', correct: false, nodeId: 'n1', why: '明知就不是善意。' },
              { text: '错误', correct: true, nodeId: 'n1', why: '善意是条件之一。' },
            ],
          },
          {
            type: 'judge',
            stem: '善意取得要求以合理的价格转让。',
            options: [
              { text: '正确', correct: true, nodeId: 'n2', why: '资料里写明了。' },
              { text: '错误', correct: false, nodeId: 'n2', why: '和资料相反。' },
            ],
          },
        ],
      },
    ],
    now,
  );

test('页面地址：解析和生成对得上，不认识的地址回到地图', () => {
  const routes: Route[] = [{ name: 'today' }, { name: 'practice' }, { name: 'kps' }, { name: 'kps', group: '刑法' }, { name: 'kps', group: '必拿档' }, { name: 'kp', id: 'ke-chexiao' }, { name: 'kp', id: '带 空格/斜杠' }, { name: 'review' }, { name: 'library' }, { name: 'import' }, { name: 'law' }, { name: 'law', id: 'civil-code' }, { name: 'me' }, { name: 'me', section: 'record' }, { name: 'me', section: 'settings' }, { name: 'play' }, { name: 'recheck' }];
  for (const route of routes) assert.deepEqual(parseRoute(formatRoute(route)), route);
  assert.deepEqual(parseRoute(''), { name: 'today' });
  assert.deepEqual(parseRoute('#/没有这一页'), { name: 'today' });
  assert.deepEqual(parseRoute('#/kp'), { name: 'kps' }, '没写是哪个考点就回列表');
  assert.deepEqual(parseRoute('#/kp/%E0%A4%A'), { name: 'kp', id: '%E0%A4%A' }, '编码坏了也不报错');
  assert.deepEqual(parseRoute('#/me/没有这一页'), { name: 'me' }, '「我的」下面不认识的二级页回到「我的」');
  assert.equal(tabOf({ name: 'kp', id: 'x' }), 'practice', '考点列表和考点精讲算在「刷题」入口下');
  assert.equal(tabOf({ name: 'kps', group: '刑法' }), 'practice');
  assert.equal(tabOf({ name: 'practice' }), 'practice');
  assert.equal(tabOf({ name: 'me', section: 'plan' }), 'me', '计划、记录、收藏、设置都在「我的」下面');
  assert.equal(tabOf({ name: 'today' }), 'today');
  assert.equal(tabOf({ name: 'review' }), 'review');
  assert.equal(tabOf({ name: 'import' }), 'practice', '题库、导入、法条库也算在「刷题」下');
  assert.equal(tabOf({ name: 'play' }), null, '刷题时不显示导航');
});

test('设置和进度：来路不明的数据要检查过才用', () => {
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings({ sessionSize: 5 }), { ...DEFAULT_SETTINGS, sessionSize: 5 }, '老版本存的设置只有一局题数，其余用默认值');
  assert.deepEqual(parseSettings({ sessionSize: 7, dailyGoal: 45 }), DEFAULT_SETTINGS, '只认给出的几个档');
  assert.deepEqual(parseSettings({ sessionSize: 12, dailyGoal: 100, sound: false, haptics: false, examDate: '2027-09-18', onboarded: true }), { sessionSize: 12, dailyGoal: 100, sound: false, haptics: false, examDate: '2027-09-18', onboarded: true, remind: false, remindAt: '20:00' });
  assert.deepEqual([parseSettings({ remind: true, remindAt: '07:30' }).remind, parseSettings({ remind: true, remindAt: '07:30' }).remindAt], [true, '07:30']);
  assert.equal(parseSettings({ remindAt: '25:99' }).remindAt, '20:00', '不是时间就用默认的');
  assert.equal(parseSettings({ examDate: '明年九月' }).examDate, null);
  assert.equal(parseSettings({ onboarded: 'yes' }).onboarded, false);

  const saved: Saved = { v: 1, deckId: deck.id, round: startRound(deck, deck.tiers), clockOffset: 0 };
  assert.deepEqual(parseSaved(JSON.parse(JSON.stringify(saved)), deck.id), saved);
  assert.equal(parseSaved(saved, '另一份题库'), null);
  assert.equal(parseSaved({ ...saved, v: 2 }), null);
  assert.equal(parseSaved({ v: 1, deckId: deck.id, round: { progress: {}, order: '不是数组' } }), null);
  assert.equal(parseSaved('乱写的'), null);
});

test('选项考的是导图上的哪一节；考点按状态筛选', () => {
  const kp = deck.kps.find((k) => k.id === 'ke-chexiao');
  assert.ok(nodeText(kp, 'n-fraud-third').length > 0);
  assert.equal(nodeText(kp, '没有这个节点'), '');
  assert.equal(nodeText(undefined, 'n-fraud-third'), '');
  assert.equal(nodeText(kp, undefined), '');

  assert.equal(filterKps(deck, null, 'all').length, deck.kps.length);
  assert.equal(filterKps(deck, null, 'open').length, deck.kps.length, '还没开始：都算没消灭');
  assert.equal(filterKps(deck, null, 'done').length, 0);

  let round = startRound(deck, deck.tiers, undefined, { skipTiers: ['skip'] });
  /* 诉讼时效届满（选学档，答对 1 道就消灭）答对；撤销权消灭答错 */
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-jm-01', selected: ['B'], guessed: false, now: T0 }).state;
  round = submitAnswer(round, deck, deck.tiers, { questionId: 'q-xm-01', selected: ['B'], guessed: false, now: T0 }).state;
  assert.deepEqual(filterKps(deck, round, 'done').map((k) => k.id), ['shixiao-jieman']);
  assert.deepEqual(filterKps(deck, round, 'wrong').map((k) => k.id), ['chexiaoquan-xiaomie']);
  const open = filterKps(deck, round, 'open').map((k) => k.id);
  assert.equal(open.length, deck.kps.length - 2, '消灭的和这一轮不练的都不算');
  assert.ok(!open.includes('taier-liyi') && !open.includes('shixiao-jieman'));
});

test('删掉一道题：考点的题删完了，考点也一起去掉，剩下的题库仍然合规', () => {
  const one = removeQuestion(deck, 'q-te-01');
  assert.equal(one.questions.length, deck.questions.length - 1);
  assert.equal(one.kps.length, deck.kps.length);
  assert.equal(removeQuestion(deck, '没有这道题').questions.length, deck.questions.length);

  const both = removeQuestion(one, 'q-te-02');
  assert.ok(!both.kps.some((k) => k.id === 'taier-liyi'), '没有题的考点不留');
  assert.ok(both.questions.every((q) => q.options.every((o) => o.kpId !== 'taier-liyi')), '牵涉到这个考点的题也不留');
  assert.deepEqual(validateContent(both).filter((p) => p.level === 'error'), []);
  assert.equal(deck.kps.length, 7, '不改动原来的题库');

  let rest = myDeck();
  for (const q of myDeck().questions) rest = removeQuestion(rest, q.id);
  assert.deepEqual([rest.kps.length, rest.questions.length], [0, 0]);
});

test('自己的题库：只收合规的私有题库，存得进、读得出、删得掉', () => {
  stored.clear();
  const mine = myDeck();
  assert.equal(mine.visibility, 'private');
  assert.deepEqual(validateContent(mine).filter((p) => p.level === 'error'), []);
  assert.ok(parsePrivateDeck(JSON.parse(JSON.stringify(mine))));
  assert.equal(parsePrivateDeck(deck), null, '公共题库不能冒充自己的');
  assert.equal(parsePrivateDeck({ ...mine, kps: [] }), null);
  assert.equal(parsePrivateDeck({ ...mine, questions: [{ ...mine.questions[0], primaryKpId: '不存在' }] }), null);
  assert.equal(parsePrivateDeck({ id: 'x', visibility: 'private' }), null, '缺胳膊少腿的不报错，只是不收');
  assert.equal(parsePrivateDeck(null), null);

  assert.equal(listPrivateDecks().length, 0);
  assert.equal(savePrivateDeck(mine), true);
  assert.equal(savePrivateDeck(mine), true, '再存一次不会多出一份');
  assert.deepEqual(listPrivateDecks(), [mine]);

  localProgressStore.save({ v: 1, deckId: mine.id, round: startRound(mine, mine.tiers), clockOffset: 0 });
  assert.ok(localProgressStore.load(mine.id));
  deletePrivateDeck(mine.id);
  assert.equal(listPrivateDecks().length, 0);
  assert.equal(localProgressStore.load(mine.id), null, '进度跟着题库一起删');
});

test('备份：导出再导入，题库、进度、错题本、学习档案、设置都回来；不认识的文件不收', () => {
  stored.clear();
  const mine = myDeck();
  savePrivateDeck(mine);
  saveActiveDeckId(mine.id);
  const publicProgress: Saved = { v: 1, deckId: deck.id, round: startRound(deck, deck.tiers), clockOffset: 0 };
  const myProgress: Saved = { v: 1, deckId: mine.id, round: startRound(mine, mine.tiers), clockOffset: 0 };
  localProgressStore.save(publicProgress);
  localProgressStore.save(myProgress);
  const outcome = { correct: true, guessed: false, mastered: true, recheckOk: false, cleared: false, combo: 1 };
  const profile = applyAnswer(emptyProfile(), outcome, gainFor(outcome), T0);
  saveProfile(profile);
  const book = addWrong([], { q: deck.questions[0].id, kp: deck.questions[0].primaryKpId, at: T0, selected: ['A'] });
  saveWrongBook(deck.id, book);
  const settings = { ...DEFAULT_SETTINGS, sessionSize: 12, dailyGoal: 100, onboarded: true };

  const backup = makeBackup(new Date(T0), settings, mine.id, [deck.id, mine.id, '没有进度的题库']);
  assert.equal(backup.decks.length, 1, '只带自己的题库，公共题库不导出');
  assert.equal(backup.progress.length, 2);
  assert.equal(backup.profile.xp, 30);
  assert.deepEqual(Object.keys(backup.wrong), [deck.id]);

  const parsed = parseBackup(JSON.parse(JSON.stringify(backup)));
  assert.ok(parsed);
  stored.clear();
  assert.deepEqual(applyBackup(parsed), { decks: 1, progress: 2 });
  assert.deepEqual(listPrivateDecks(), [mine]);
  assert.deepEqual(localProgressStore.load(deck.id), publicProgress);
  assert.deepEqual(localProgressStore.load(mine.id), myProgress);
  assert.deepEqual(loadSettings(), settings);
  assert.equal(loadActiveDeckId(), mine.id);
  assert.deepEqual(loadProfile(), profile);
  assert.deepEqual(loadWrongBook(deck.id), book);

  /* 0.2 版导出的备份没有档案和错题本，设置也只有一局题数：照样能导 */
  const old = parseBackup({ app: 'fakao', v: 1, exportedAt: '2026-12-01T00:00:00.000Z', settings: { sessionSize: 5 }, active: null, decks: [mine], progress: [myProgress] });
  assert.ok(old);
  assert.deepEqual([old.profile.xp, Object.keys(old.wrong).length, old.settings.sessionSize, old.settings.dailyGoal], [0, 0, 5, DEFAULT_SETTINGS.dailyGoal]);

  assert.equal(parseBackup({ app: '别的应用', v: 1 }), null);
  assert.equal(parseBackup({ app: 'fakao', v: 9 }), null);
  assert.equal(parseBackup('乱写的'), null);
  const dirty = parseBackup({ app: 'fakao', v: 1, decks: [mine, deck, { id: '坏的' }], progress: [myProgress, { v: 1 }], settings: { sessionSize: 99 } });
  assert.ok(dirty);
  assert.deepEqual([dirty.decks.length, dirty.progress.length, dirty.settings.sessionSize], [1, 1, DEFAULT_SETTINGS.sessionSize], '坏掉的部分丢掉，好的留下');
});

test('演示状态：消灭一个考点的那一屏', () => {
  const mastered = buildDemo('mastered', deck, T0);
  assert.ok(mastered?.view?.name === 'feedback');
  assert.equal(mastered.view.fb.correct, true);
  assert.ok(mastered.view.fb.events.some((e) => e.kind === 'mastered'));
  assert.equal(mastered.view.fb.stars, 1, '消灭了拿一颗星');
  assert.ok(mastered.view.fb.gain.parts.some((p) => p.label === '消灭考点'));
  assert.equal(buildDemo('home', deck, T0)?.view, null, '不在刷题页的演示不带刷题步骤');

  const session = buildDemo('session', deck, T0);
  assert.deepEqual(session?.view, { name: 'summary', why: 'length' });
  assert.equal(session.run.results.length, 8);
  assert.equal(session.run.results[1], 'wrong', '演示里第二道故意答错');
  assert.equal(session.profile.xp, session.run.xp, '档案里的经验值就是这一局拿的');
  assert.equal(session.profile.totals.answered, 8);
});
