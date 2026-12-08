import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { ContentDeck } from '@fakao/content';
import sample from '@fakao/content/decks/civil-general.json' with { type: 'json' };
import { articleNumber, articlesToText, chineseToNumber, describeQuery, parseArticleQuery, searchArticles } from '../lib/law-search.ts';
import type { Article } from '../lib/law-search.ts';
import { formatRoute, parseRoute, tabOf } from '../lib/route.ts';

const deck = sample as unknown as ContentDeck;

test('中文数字和条号认得出来', () => {
  const cases: [string, number][] = [
    ['十', 10],
    ['十五', 15],
    ['二十', 20],
    ['一百零五', 105],
    ['一百一十', 110],
    ['一百八十八', 188],
    ['两百', 200],
    ['一千零六十四', 1064],
    ['一千二百六十', 1260],
  ];
  for (const [text, n] of cases) assert.equal(chineseToNumber(text), n, text);
  assert.equal(chineseToNumber('十五条'), null);
  assert.equal(chineseToNumber(''), null);

  assert.equal(articleNumber('第一百四十五条'), 145);
  assert.equal(articleNumber('第一百四十五条第二款'), 145, '带款的只取条号');
  assert.equal(articleNumber('第145条'), 145);
  assert.equal(articleNumber(' １４５ '), 145, '全角数字也认');
  assert.equal(articleNumber('总则'), null);
});

test('输入的是条号还是关键词', () => {
  assert.deepEqual(parseArticleQuery(''), { range: null, words: [] });
  assert.deepEqual(parseArticleQuery(' 188 '), { range: { from: 188, to: 188 }, words: [] });
  assert.deepEqual(parseArticleQuery('188-199'), { range: { from: 188, to: 199 }, words: [] });
  assert.deepEqual(parseArticleQuery('199 到 188'), { range: { from: 188, to: 199 }, words: [] }, '写反了也行');
  assert.deepEqual(parseArticleQuery('第一百八十八条至第一百九十九条'), { range: { from: 188, to: 199 }, words: [] });
  assert.deepEqual(parseArticleQuery('第 20 条'), { range: { from: 20, to: 20 }, words: [] });
  assert.deepEqual(parseArticleQuery('诉讼时效  中断'), { range: null, words: ['诉讼时效', '中断'] });
  assert.deepEqual(parseArticleQuery('三年'), { range: null, words: ['三年'] }, '带数字的词不当条号');
  assert.equal(parseArticleQuery('a b c d e f g').words.length, 5, '最多 5 个词');
});

const ARTICLES: Article[] = [
  { no: 1, label: '第一条', text: '为了保护民事主体的合法权益，制定本法。' },
  { no: 2, label: '第二条', text: '诉讼时效期间为三年。' },
  { no: 3, label: '第三条', text: '有下列情形之一的，诉讼时效中断。' },
  { no: 5, label: '第五条', text: '诉讼时效中止的原因消除之日起满六个月，诉讼时效期间届满。' },
];

test('找法条：按条号范围、按关键词、只看考过的、翻页', () => {
  const page = { offset: 0, limit: 10 };
  assert.deepEqual(searchArticles(ARTICLES, parseArticleQuery('2-4'), page).articles.map((a) => a.no), [2, 3]);
  assert.deepEqual(searchArticles(ARTICLES, parseArticleQuery('诉讼时效'), page).articles.map((a) => a.no), [2, 3, 5]);
  assert.deepEqual(searchArticles(ARTICLES, parseArticleQuery('诉讼时效 中断'), page).articles.map((a) => a.no), [3], '几个词要同时出现');
  assert.equal(searchArticles(ARTICLES, parseArticleQuery('没有这个词'), page).total, 0);
  assert.equal(searchArticles(ARTICLES, parseArticleQuery(''), page).total, 4, '没有条件就是全文');
  assert.deepEqual(searchArticles(ARTICLES, parseArticleQuery('诉讼时效'), page, new Set([3, 5])).articles.map((a) => a.no), [3, 5]);

  const second = searchArticles(ARTICLES, parseArticleQuery(''), { offset: 3, limit: 2 });
  assert.deepEqual([second.total, second.articles.map((a) => a.no)], [4, [5]], '总数不受翻页影响');

  const two = searchArticles(ARTICLES, parseArticleQuery('2-3'), page);
  const text = articlesToText(two.articles);
  assert.equal(text, '第二条 诉讼时效期间为三年。\n第三条 有下列情形之一的，诉讼时效中断。');
  assert.equal(two.chars, text.length + 1, '字数按拼成资料以后的长度算（每条末尾算一个换行）');

  assert.equal(describeQuery('民法典', parseArticleQuery('188-199'), false), '民法典 第 188–199 条');
  assert.equal(describeQuery('民法典', parseArticleQuery('188'), false), '民法典 第 188 条');
  assert.equal(describeQuery('刑法', parseArticleQuery('正当防卫'), true), '刑法：正当防卫（考过的）');
  assert.equal(describeQuery('刑法', parseArticleQuery(''), true), '刑法（考过的）');
});

test('法条库的页面地址', () => {
  assert.deepEqual(parseRoute('#/law'), { name: 'law' });
  assert.deepEqual(parseRoute('#/law/minfadian'), { name: 'law', id: 'minfadian' });
  assert.equal(formatRoute({ name: 'law' }), '#/law');
  assert.equal(formatRoute({ name: 'law', id: 'minfadian' }), '#/law/minfadian');
  assert.equal(tabOf({ name: 'law', id: 'xingfa' }), 'practice', '法条库算在「刷题」入口下');
});

/* 下面的测试要读项目根目录下的资料库 data/。没有资料库（比如只拿到了代码）就跳过 */
const DATA = path.join(import.meta.dirname, '..', '..', '..', 'data');
const hasLaws = existsSync(path.join(DATA, 'law', 'index.json'));
const hasFreq = existsSync(path.join(DATA, 'freq', 'objective.json'));
process.env.FAKAO_DATA_DIR = DATA;
const library = await import('../lib/library.ts');
const squeeze = (s: string): string => s.replace(/\s+/g, '');

test('资料库：法条读得出来，编号只认索引里有的', { skip: !hasLaws }, () => {
  const laws = library.listLaws();
  assert.ok(laws.length >= 10);
  const civil = laws.find((l) => l.id === 'minfadian');
  assert.ok(civil);
  assert.deepEqual([civil.short, civil.articleCount], ['民法典', 1260]);
  const loaded = library.loadLaw('minfadian');
  assert.ok(loaded);
  assert.equal(loaded.articles.length, 1260);
  assert.ok(loaded.articles.find((a) => a.no === 188)?.text.startsWith('向人民法院请求保护民事权利的诉讼时效期间为三年'));
  assert.equal(library.loadLaw('../sources'), null);
  assert.equal(library.loadLaw('没有这部法'), null);

  const info = library.examInfo();
  assert.ok(info);
  assert.deepEqual(info.scoreLines, { objective: 180, subjective: 108 });
  assert.ok(info.schedule.length >= 3 && Number(info.schedule[0].year) > Number(info.schedule[1].year), '时间安排新的在前');
});

test('样本题库里引用的法条原文，和资料库里的一字不差', { skip: !hasLaws }, () => {
  const civil = library.loadLaw('minfadian');
  assert.ok(civil);
  let checked = 0;
  for (const kp of deck.kps) {
    for (const ref of kp.lawRefs) {
      const no = articleNumber(ref.article);
      assert.ok(ref.law === '民法典' && no, `${kp.id} 引用的 ${ref.law}${ref.article} 认不出来`);
      const article = civil.articles.find((a) => a.no === no);
      assert.ok(article, `${ref.article} 在资料库里找不到`);
      assert.ok(ref.text && squeeze(article.text).includes(squeeze(ref.text)), `${kp.id} 的 ${ref.article} 和资料库里的原文对不上`);
      checked++;
    }
  }
  assert.ok(checked >= 20);
});

test('考频：只有统计，没有题目文字；考点按绑定的法条对得上', { skip: !hasLaws || !hasFreq }, () => {
  const freq = library.articleFreq('minfadian');
  assert.ok(Object.keys(freq).length > 0);
  for (const slot of Object.values(freq)) assert.ok(slot.count >= 1 && slot.years.length >= 1 && slot.years.every((y) => y >= 2024 && y <= 2026));
  assert.deepEqual(library.articleFreq('没有这部法'), {});

  const byKp = library.kpFrequencies(deck.kps);
  assert.ok(byKp);
  assert.deepEqual(Object.keys(byKp).sort(), deck.kps.map((k) => k.id).sort());
  for (const kp of deck.kps) {
    /* 一个考点的题数不会超过它各条法条的题数之和（一道题考两条只算一次） */
    const sum = kp.lawRefs.reduce((n, ref) => n + (freq[String(articleNumber(ref.article))]?.count ?? 0), 0);
    assert.ok(byKp[kp.id].count <= sum && (sum === 0) === (byKp[kp.id].count === 0), kp.id);
  }

  const info = library.examInfo();
  assert.ok(info?.freq && info.freq.subjects.length > 5 && info.freq.subjects[0].total >= info.freq.subjects[1].total);

  /* 发给浏览器的考频文件里不能有题干和选项 */
  const raw = JSON.parse(readFileSync(path.join(DATA, 'freq', 'objective.json'), 'utf8')) as { items: Record<string, unknown>[] };
  assert.ok(raw.items.length > 200);
  for (const item of raw.items) assert.deepEqual(Object.keys(item).sort(), ['articles', 'law', 'no', 's', 'section', 'subject', 'topic', 'year']);
});
