import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateContent } from '../src/index.ts';
import type { ContentDeck } from '../src/index.ts';
import civil from '../decks/civil-general.json' with { type: 'json' };
import mock from '../decks/mock-institutions.json' with { type: 'json' };

const problemsOf = (deck: ContentDeck) => validateContent(deck);
const errorsOf = (deck: ContentDeck): string[] =>
  problemsOf(deck)
    .filter((p) => p.level === 'error')
    .map((p) => `${p.where}：${p.message}`);
const copy = (): ContentDeck => structuredClone(civil) as unknown as ContentDeck;

test('机构模拟题：出处要写明机构、套次，最好带原文链接', () => {
  const ok = copy();
  ok.questions[0].origin = { kind: 'mock', year: 2026, institution: '厚大', series: '2026 万人模考 第四期 卷二', url: 'https://example.com/a', answerBy: 'institution' };
  assert.deepEqual(errorsOf(ok), []);

  const noInstitution = copy();
  noInstitution.questions[0].origin = { kind: 'mock', year: 2026, series: '某模考' };
  assert.ok(
    errorsOf(noInstitution).some((e) => e.includes('机构')),
    '不写机构就等于把机构的题当成自己出的题',
  );

  const noSeries = copy();
  noSeries.questions[0].origin = { kind: 'mock', year: 2026, institution: '厚大' };
  assert.ok(errorsOf(noSeries).some((e) => e.includes('哪一套')));

  const noUrl = copy();
  noUrl.questions[0].origin = { kind: 'mock', year: 2026, institution: '厚大', series: '某模考' };
  assert.deepEqual(errorsOf(noUrl), [], '没有链接只是核对不了，不挡入库');
  assert.ok(
    problemsOf(noUrl).some((p) => p.level === 'warn' && p.message.includes('链接')),
    '要提醒一句没附链接',
  );
});

test('机构模拟题题库：合规，逐题带机构与原文，没审过的一道都不给考生', () => {
  const deck = mock as unknown as ContentDeck;
  assert.deepEqual(errorsOf(deck), []);
  assert.equal(deck.visibility, 'public');
  assert.ok(deck.questions.length > 0, '题库不能是空的');

  const institutions = new Set<string>();
  for (const q of deck.questions) {
    assert.equal(q.origin?.kind, 'mock', `${q.id} 要标明是机构模拟题`);
    const origin = q.origin!;
    assert.ok(origin.institution, `${q.id} 要写明哪家机构`);
    assert.ok(origin.series, `${q.id} 要写明哪一套`);
    assert.ok(origin.url, `${q.id} 要附原文链接，出处要能核对`);
    assert.equal(origin.answerBy, 'institution', `${q.id} 的答案是机构给的，不能标成官方答案`);
    assert.ok(origin.year >= 2008 && origin.year <= 2026, `${q.id} 的年份要在资料库的范围里`);
    assert.deepEqual([q.review.status, q.review.aiGenerated], ['pending', false], `${q.id} 是照录不是 AI 生成，但要等人工复核`);
    assert.equal(q.options.length, 4, `${q.id} 要四个选项`);
    assert.ok(q.options.every((o) => o.text.trim() && o.why.trim()), `${q.id} 的每个选项都要有文字和「为什么」`);
    assert.ok(q.options.some((o) => o.correct), `${q.id} 至少要有一个正确项`);
    institutions.add(origin.institution!);
  }
  assert.ok(institutions.size >= 3, `要覆盖多家机构，现在只有 ${[...institutions].join('、')}`);

  for (const kp of deck.kps) {
    assert.ok(kp.group, `${kp.id} 要写所属科目`);
    assert.ok(kp.mindmap.children?.length, `${kp.id} 的导图不能是光杆`);
    assert.ok(deck.questions.some((q) => q.primaryKpId === kp.id), `${kp.id} 要有题`);
  }

  assert.equal(new Set(deck.questions.map((q) => q.id)).size, deck.questions.length, '题目编号不能重复');
  assert.equal(new Set(deck.questions.map((q) => q.stem.replace(/\s/g, ''))).size, deck.questions.length, '同一道题不收两次');
  assert.ok(deck.notes?.includes('机构'), '题库说明里要写清这是机构模拟题，不是真题');
});
