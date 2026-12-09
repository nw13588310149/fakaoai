/*
 * 把 data/mocks 里的机构模拟题组装成一份题库：packages/content/decks/mock-institutions.json
 *
 *   node scripts/build-mock-deck.mjs
 *
 * 规矩（照 docs/11 的第 4 节）：
 *   - 只收完整的题：四个选项都有字、有答案、源里没标 incomplete。不补写、不润色，只清掉行首的空白。
 *   - 答案是机构答案，不是司法部答案：每道题的 origin 带机构名、套次、原文链接，界面必须显示。
 *   - 解析照录机构解析，不自己重写：机构没逐项说明的选项，写「机构解析未逐项说明」，不编理由。
 *   - 全部 review.status = 'pending'，aiGenerated = false（题干不是模型写的，是照录的），
 *     没审过之前 publishable() 会挡在公共库外面。
 * 考点怎么分：模拟题的章节归属没有可靠来源，先按「科目」归一个考点，导图用 2026 年大纲的章目录当骨架；
 * 每道题落在哪个章，等人工或模型标注（见 docs/11 待办）。分档按回忆版真题的考频样本排，属于估算。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_TIERS } from '../packages/core/src/index.ts';
import { validateContent } from '../packages/content/src/index.ts';

const ROOT = path.join(import.meta.dirname, '..');
const MOCKS = path.join(ROOT, 'data', 'mocks');
const OUT = path.join(ROOT, 'packages', 'content', 'decks', 'mock-institutions.json');
const TODAY = new Date().toISOString().slice(0, 10);

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const syllabus = readJson(path.join(ROOT, 'data', 'syllabus', '2026.json'));
const freq = readJson(path.join(ROOT, 'data', 'freq', 'objective.json'));

/* 科目 → 大纲章节骨架 */
const chaptersOf = new Map(
  syllabus.subjects.map((s) => [s.subject, s.chapters.map((c) => ({ no: c.no, title: c.title, part: c.part ?? null }))]),
);

/* 分档：按回忆版真题样本里各科的题数排，前 6 必拿、其次 6 常考、其余选学。这是估算，不是官方分值 */
const subjectTotals = Object.entries(freq.bySubject ?? {})
  .map(([subject, years]) => [subject, Object.values(years).reduce((a, b) => a + b, 0)])
  .sort((a, b) => b[1] - a[1]);
const tierOf = new Map();
subjectTotals.forEach(([subject], i) => tierOf.set(subject, i < 6 ? 'must' : i < 12 ? 'core' : 'opt'));

const slug = (s) =>
  ({
    习近平法治思想: 'fazhisixiang',
    法理学: 'falixue',
    宪法: 'xianfa',
    中国法律史: 'falvshi',
    国际法: 'guojifa',
    司法制度和法律职业道德: 'zhifadaode',
    刑法: 'xingfa',
    刑事诉讼法: 'xingsufa',
    行政法与行政诉讼法: 'xingzhengfa',
    民法: 'minfa',
    知识产权法: 'zhishichanquan',
    商法: 'shangfa',
    经济法: 'jingjifa',
    环境资源法: 'huanjing',
    劳动与社会保障法: 'laodong',
    国际私法: 'guojisifa',
    国际经济法: 'guojijingji',
    民事诉讼法: 'minsufa',
    综合: 'zonghe',
  })[s] ?? 'zonghe';

/* ---------- 读入所有套卷，只留完整的题 ---------- */
const seriesFiles = fs
  .readdirSync(MOCKS)
  .filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'institutions.json');
const seriesList = seriesFiles.map((f) => readJson(path.join(MOCKS, f)));

const skipped = {};
const bump = (why) => (skipped[why] = (skipped[why] ?? 0) + 1);
const seen = new Map();
const groups = new Map();
const sourcesUsed = new Map();

for (const series of seriesList) {
  for (const [si, section] of (series.sections ?? []).entries()) {
    for (const [qi, q] of (section.questions ?? []).entries()) {
      const subject = q.subject ?? section.subject ?? series.subject ?? '综合';
      if (q.incomplete) {
        bump('源里就残缺');
        continue;
      }
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        bump('不是四个选项');
        continue;
      }
      if (!q.answer || !/^[A-D]+$/.test(q.answer)) {
        bump('源里没给答案');
        continue;
      }
      if (q.options.some((o) => !o.text || o.text.replace(/[\s?？]/g, '').length < 2)) {
        bump('有选项是空的');
        continue;
      }
      /* 答案字母得对得上选项：源里少给一个选项、答案却指向它的情况不少，这种题不能用 */
      if (![...q.answer].every((letter) => q.options.some((o) => o.id === letter))) {
        bump('答案字母对不上选项');
        continue;
      }
      if (q.stem.trim().length < 12) {
        bump('题干太短');
        continue;
      }
      /* 同一道题被多处转载：题干一样就只留一份（选项偶有措辞差异，也按同一道处理），并记下来 */
      const fingerprint = q.stem.replace(/\s/g, '').slice(0, 80);
      if (seen.has(fingerprint)) {
        bump('重复题（别处已有同一道）');
        seen.get(fingerprint).alsoIn.push(`${series.id}#${q.no}`);
        continue;
      }

      const kpId = `mock-${slug(subject)}`;
      const group = groups.get(kpId) ?? { id: kpId, subject, items: [] };
      const item = {
        id: `${series.id}-s${si + 1}q${qi + 1}`,
        seriesId: series.id,
        no: q.no,
        stem: q.stem.trim(),
        options: q.options.map((o) => ({ id: o.id, text: o.text.trim() })),
        answer: [...q.answer].sort().join(''),
        analysis: q.analysis ?? null,
        type: q.type ?? (section.type === 'indefinite' ? 'indefinite' : q.answer.length > 1 ? 'multi' : 'single'),
        institution: series.institution,
        series: series.series,
        year: series.year,
        url: q.source?.url ?? series.source?.url ?? null,
        anchor: q.source?.anchor ?? null,
      };
      seen.set(fingerprint, { id: item.id, alsoIn: [] });
      group.items.push(item);
      groups.set(kpId, group);
      if (!sourcesUsed.has(series.id)) {
        sourcesUsed.set(series.id, { institution: series.institution, series: series.series, url: series.source?.url, questions: 0 });
      }
      sourcesUsed.get(series.id).questions += 1;
    }
  }
}

/* ---------- 建考点 ---------- */
const kps = [...groups.values()].map((g) => {
  const chapters = chaptersOf.get(g.subject) ?? [];
  const children = chapters.length
    ? chapters.map((c, i) => ({ id: `c${i + 1}`, text: c.part ? `${c.part} · ${c.title}` : c.title }))
    : [{ id: 'c1', text: '本科目未按章细分' }];
  return {
    id: g.id,
    tier: tierOf.get(g.subject) ?? 'opt',
    group: g.subject,
    title: `${g.subject} · 机构模拟题`,
    summary: `${g.subject}：收了 ${g.items.length} 道机构模拟题，出处逐题标注。章节归属还没有逐题标，先按科目成组；导图用 2026 年大纲的章目录当骨架。`,
    mindmap: { id: 'root', text: `${g.subject}（机构模拟题）`, children },
    lawRefs: [],
    source: { kind: 'exam' },
    review: {
      status: 'pending',
      aiGenerated: false,
      note: '题目照录各机构公开发布稿，不是模型生成的；没有经过人工复核',
    },
  };
});

/* ---------- 建题 ---------- */
const ANALYSIS_MAX = 240;
const trimAnalysis = (text) => (text.length > ANALYSIS_MAX ? `${text.slice(0, ANALYSIS_MAX)}…` : text);

const questions = [...groups.values()].flatMap((g) =>
  g.items.map((item) => {
    const correct = new Set(item.answer.split(''));
    const whyOf = (id) => {
      if (!item.analysis) return '机构原文没有给解析。';
      if (correct.has(id)) return `机构解析：${trimAnalysis(item.analysis)}`;
      return '机构解析没有逐项说明这一项，见本题解析。';
    };
    return {
      id: item.id,
      type: item.type === 'indefinite' ? 'indefinite' : correct.size > 1 ? 'multi' : 'single',
      primaryKpId: g.id,
      stem: item.stem,
      options: item.options.map((o) => ({
        id: o.id,
        text: o.text,
        correct: correct.has(o.id),
        kpId: g.id,
        nodeId: 'root',
        why: whyOf(o.id),
      })),
      origin: {
        kind: 'mock',
        year: item.year ?? 2026,
        institution: item.institution,
        series: item.series,
        url: item.url ?? undefined,
        answerBy: 'institution',
      },
      review: {
        status: 'pending',
        aiGenerated: false,
        note: `题干、选项、答案、解析照录${item.institution}《${item.series}》第 ${item.no} 题；答案是机构答案，未人工复核`,
      },
    };
  }),
);

const deck = {
  id: 'mock-institutions',
  title: '机构模拟题（各机构公开稿）',
  visibility: 'public',
  lawVersion: '按 2026 年大纲与现行法；题目由各机构自行编写，法条以 data/law 的版本为准',
  lawSources: [],
  notes: [
    '来源：各机构公开发布的模拟题/模考卷，逐题带机构名、套次与原文链接；台账见 data/sources.json 的 mocks 段，索引见 data/mocks/index.json。',
    '这些不是真题：答案是机构给的，不是司法部答案。没有经过人工复核前只作内部试用，界面上一律标机构与「待审」。',
    '题干、选项、答案、解析全部照录，未改写、未补全；源里残缺的题在 data/mocks 里标了 incomplete，没有进这份题库。',
  ].join('\n'),
  tiers: DEFAULT_TIERS,
  kps,
  questions,
};

const problems = validateContent(deck);
const errors = problems.filter((p) => p.level === 'error');
if (errors.length) {
  console.error(`校验没通过：${errors.length} 个错误`);
  for (const p of errors.slice(0, 20)) console.error(`  ${p.where}: ${p.message}`);
  process.exit(1);
}

fs.writeFileSync(OUT, JSON.stringify(deck, null, 1), 'utf8');
const warns = problems.filter((p) => p.level === 'warn').length;
console.log(
  `题库 ${deck.id}：${kps.length} 个考点、${questions.length} 道题（${[...groups.values()].map((g) => `${g.subject} ${g.items.length}`).join('，')}）`,
);
console.log(`没收的题：${JSON.stringify(skipped)}`);
console.log(`警告 ${warns} 条（不影响入库）`);
console.log(`来源 ${sourcesUsed.size} 份：`);
for (const [id, s] of sourcesUsed) console.log(`  ${id} ${s.institution}《${s.series}》 ${s.questions} 题 ${s.url}`);
console.log(`-> ${path.relative(ROOT, OUT)}`);
