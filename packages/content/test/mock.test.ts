import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateContent } from '../src/index.ts';
import type { ContentDeck } from '../src/index.ts';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import civil from '../decks/civil-general.json' with { type: 'json' };
import manifest from '../decks/mock/manifest.json' with { type: 'json' };
import syllabus from '../../../data/syllabus/2026.json' with { type: 'json' };

/* 机构题按板块拆成多份，合计 70 MB 上下：逐份从磁盘读，不 import */
const MOCK_DIR = path.join(import.meta.dirname, '..', 'decks', 'mock');
const entries = manifest.decks;
const loadMock = (file: string): ContentDeck => JSON.parse(readFileSync(path.join(MOCK_DIR, file), 'utf8')) as ContentDeck;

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

test('机构题按板块拆成多份：每份合规，逐题带机构与原文，没审过的一道都不给考生', () => {
  assert.ok(entries.length >= 8, '至少按法考板块拆成八份');
  const subjects = new Set([...syllabus.subjects.map((s) => s.subject), '综合']);
  const stems = new Set<string>();
  const ids = new Set<string>();
  const institutions = new Set<string>();
  let total = 0;

  for (const entry of entries) {
    const deck = loadMock(entry.file);
    assert.equal(deck.id, entry.id, `${entry.file} 的编号要和清单一致`);
    assert.deepEqual(errorsOf(deck), [], `${deck.id} 不能有校验错误`);
    assert.equal(deck.visibility, 'public');
    assert.ok(deck.notes?.includes('机构'), `${deck.id} 的说明里要写清这是机构题，不是真题`);
    assert.equal(deck.kps.length, entry.kps, `${deck.id} 清单里的考点数要和文件一致`);
    assert.equal(deck.questions.length, entry.questions, `${deck.id} 清单里的题数要和文件一致`);
    assert.ok(deck.questions.length > 0, `${deck.id} 不能是空的`);
    total += deck.questions.length;

    const perKp = new Map<string, number>();
    for (const q of deck.questions) {
      assert.equal(q.origin?.kind, 'mock', `${q.id} 要标明是机构题`);
      const origin = q.origin!;
      assert.ok(origin.institution, `${q.id} 要写明哪家机构`);
      assert.ok(origin.series, `${q.id} 要写明哪一套`);
      assert.ok(origin.url, `${q.id} 要附原文链接，出处要能核对`);
      assert.equal(origin.answerBy, 'institution', `${q.id} 的答案是机构给的，不能标成官方答案`);
      assert.ok(origin.year >= 2002 && origin.year <= 2026, `${q.id} 的年份要在法考/司考的范围里`);
      assert.deepEqual([q.review.status, q.review.aiGenerated], ['pending', false], `${q.id} 是照录不是 AI 生成，但要等人工复核`);
      assert.equal(q.options.length, 4, `${q.id} 要四个选项`);
      assert.ok(q.options.every((o) => o.text.trim() && o.why.trim()), `${q.id} 的每个选项都要有文字和「为什么」`);
      assert.ok(q.options.some((o) => o.correct), `${q.id} 至少要有一个正确项`);
      assert.ok(!ids.has(q.id), `${q.id} 题目编号在几份题库之间也不能重复`);
      ids.add(q.id);
      const stem = q.stem.replace(/\s/g, '');
      assert.ok(!stems.has(stem), `${q.id} 同一道题不收两次（跨题库也不行）`);
      stems.add(stem);
      perKp.set(q.primaryKpId, (perKp.get(q.primaryKpId) ?? 0) + 1);
      institutions.add(origin.institution!);
    }

    for (const kp of deck.kps) {
      assert.ok(kp.group && subjects.has(kp.group), `${kp.id} 的科目「${kp.group}」要是大纲里的科目`);
      assert.ok(kp.mindmap.children?.length, `${kp.id} 的导图不能是光杆`);
      assert.ok((perKp.get(kp.id) ?? 0) > 0, `${kp.id} 要有题`);
    }
    /* 按考点细分之后，单个考点不该再是一整科上千道 */
    assert.ok(Math.max(...perKp.values()) < 1000, `${deck.id} 有考点超过 1000 题，分得太粗`);
  }
  assert.ok(institutions.size >= 3, `要覆盖多家机构，现在只有 ${[...institutions].join('、')}`);
  assert.ok(total > 20000, `机构题合计 ${total} 道，比预期少很多，检查组题脚本`);
});

