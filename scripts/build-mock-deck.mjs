/*
 * 把 data/mocks 里的机构题组装成按板块拆开的题库：packages/content/decks/mock/<题库编号>.json + manifest.json
 *
 *   NODE_OPTIONS=--max-old-space-size=4096 node scripts/build-mock-deck.mjs
 *
 * 规矩（照 docs/11 第 4 节、docs/13 第 5 节）：
 *   - 只收完整的题：四个选项都有字、有答案、答案字母对得上选项、源里没标 incomplete；重复题只留一份。
 *   - 题干、选项、答案、解析照录，不补写、不润色；只清行首行尾空白，把 &nbsp; 之类的 HTML 实体还原成字。
 *   - 答案是机构答案：origin 带机构名、套次、原文链接，answerBy = 'institution'，界面必须显示。
 *   - 全部 review.status = 'pending'，aiGenerated = false；没审过之前 publishable() 挡在公共库外面。
 *
 * 题目架构（2026-12-11 改）：
 *   题库 = 法考复习板块（刑法 / 刑诉 / 民法 / 民诉 / 行政 / 商经知 / 理论法 / 三国法 / 综合），一份一个文件，按需读；
 *   考点分组 group = 科目（2026 大纲的 18 科）；
 *   考点 = 机构自己标的考点名（厚大的章节名、觉晓的章节名），不到 MIN_KP 题的并进「其他考点」，没标或标坏的进「未标考点」。
 *   科目推断：厚大把几科合成「理论法」「三国法」「商法（商经知）」，按考点名对大纲章名、再按关键词拆回具体科目；
 *   觉晓有一批章节没写科目，按章节编号找最近的、写了科目的觉晓章节。推断出来的科目在题目的 review.note 里注明。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_TIERS } from '../packages/core/src/index.ts';
import { validateContent } from '../packages/content/src/index.ts';

const ROOT = path.join(import.meta.dirname, '..');
const MOCKS = path.join(ROOT, 'data', 'mocks');
const OUT_DIR = path.join(ROOT, 'packages', 'content', 'decks', 'mock');
const LEGACY = path.join(ROOT, 'packages', 'content', 'decks', 'mock-institutions.json');
const MIN_KP = 8;

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const syllabus = readJson(path.join(ROOT, 'data', 'syllabus', '2026.json'));
const freq = readJson(path.join(ROOT, 'data', 'freq', 'objective.json'));
const norm = (s) => String(s ?? '').replace(/\s/g, '');

/* ---------- 科目与板块 ---------- */
const SUBJECTS = syllabus.subjects.map((s) => s.subject);
const chaptersOf = new Map(syllabus.subjects.map((s) => [s.subject, s.chapters.map((c) => norm(c.title))]));
const ALIAS = { 民事诉讼法: '民事诉讼法与仲裁制度', 仲裁法: '民事诉讼法与仲裁制度', 中国特色社会主义法治理论: '习近平法治思想' };

const BOARDS = [
  { id: 'mock-xingfa', name: '刑法', subjects: ['刑法'] },
  { id: 'mock-xingsu', name: '刑事诉讼法', subjects: ['刑事诉讼法'] },
  { id: 'mock-minfa', name: '民法', subjects: ['民法'] },
  { id: 'mock-minsu', name: '民事诉讼法与仲裁', subjects: ['民事诉讼法与仲裁制度'] },
  { id: 'mock-xingzheng', name: '行政法与行政诉讼法', subjects: ['行政法与行政诉讼法'] },
  { id: 'mock-shangjing', name: '商经知', subjects: ['商法', '经济法', '知识产权法', '环境资源法', '劳动与社会保障法'] },
  { id: 'mock-lilun', name: '理论法', subjects: ['习近平法治思想', '法理学', '宪法', '中国法律史', '司法制度和法律职业道德'] },
  { id: 'mock-sanguo', name: '三国法', subjects: ['国际法', '国际私法', '国际经济法'] },
  { id: 'mock-zonghe', name: '综合（未分科目）', subjects: ['综合'] },
];
const boardOf = new Map(BOARDS.flatMap((b) => b.subjects.map((s) => [s, b])));

/* 合并科目拆回具体科目：先对大纲章名，再按关键词，最后落到默认科目 */
const COMPOSITE = {
  理论法: {
    candidates: BOARDS.find((b) => b.id === 'mock-lilun').subjects,
    rules: [
      [/习近平|法治思想|全面依法治国|法治中国|法治国家/, '习近平法治思想'],
      [/职业道德|律师|法官|检察|公证|司法制度|法律援助|仲裁员/, '司法制度和法律职业道德'],
      [/法律史|法制|西周|春秋|战国|秦|汉|魏晋|隋|唐|宋|元|明|清|民国|革命|根据地|苏维埃/, '中国法律史'],
      [/宪法|国家机构|人大|人民代表|基本权利|公民|选举|国家主席|国务院|监察委|特别行政区|民族区域|基层群众|立法法|国家制度/, '宪法'],
    ],
    fallback: '法理学',
  },
  三国法: {
    candidates: BOARDS.find((b) => b.id === 'mock-sanguo').subjects,
    rules: [
      [/国际私法|法律适用|冲突规范|准据法|民商事|司法协助|涉外|外国判决|国际商事仲裁/, '国际私法'],
      [/贸易|买卖|世界贸易|WTO|投资|货币|金融|税|海上|运输|保险|信用证|支付|托收|反倾销|反补贴|保障措施|经济/, '国际经济法'],
    ],
    fallback: '国际法',
  },
  商经知: {
    candidates: BOARDS.find((b) => b.id === 'mock-shangjing').subjects,
    rules: [
      [/专利|商标|著作权|知识产权|版权/, '知识产权法'],
      [/劳动|社会保险|社会保障|工伤|军人保险/, '劳动与社会保障法'],
      [/环境|自然资源|森林|矿产|草原|水法|生态/, '环境资源法'],
      [/消费者|竞争|垄断|银行|商业银行|税|财政|审计|土地|房地产|城乡规划|食品|产品质量|价格|广告|反洗钱|会计|统计/, '经济法'],
    ],
    fallback: '商法',
  },
};
function splitComposite(kind, point) {
  const rule = COMPOSITE[kind];
  const p = norm(point);
  if (p) {
    for (const subject of rule.candidates) {
      if ((chaptersOf.get(subject) ?? []).some((c) => c === p || (c.length >= 4 && (p.includes(c) || c.includes(p))))) return subject;
    }
    for (const [re, subject] of rule.rules) if (re.test(p)) return subject;
  }
  return rule.fallback;
}

/* 分档：按回忆版真题样本里各科的题数排，前 6 必拿、其次 6 常考、其余选学。这是估算，不是官方分值 */
const subjectTotals = Object.entries(freq.bySubject ?? {})
  .map(([subject, years]) => [subject, Object.values(years).reduce((a, b) => a + b, 0)])
  .sort((a, b) => b[1] - a[1]);
const tierOf = new Map();
subjectTotals.forEach(([subject], i) => tierOf.set(subject, i < 6 ? 'must' : i < 12 ? 'core' : 'opt'));

const SLUG = {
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
  民事诉讼法与仲裁制度: 'minsufa',
  综合: 'zonghe',
};
const hash8 = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);

/* ---------- 文本清理：只还原 HTML 实体和去首尾空白，不改字 ---------- */
const ENTITIES = { nbsp: ' ', lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', hellip: '…', mdash: '—', ndash: '–', times: '×' };
const decode = (text) =>
  String(text ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .trim();

/* 机构标的考点名：太长、带解析标记的是抓取时串进来的正文，当作没标 */
const UNTAGGED = '未标考点';
const OTHER = '其他考点';
function cleanPoint(point) {
  const p = decode(point).replace(/\s+/g, '').replace(/[。．.；;：:]+$/, '');
  if (!p || p.length > 24 || /[【】《》]|解析|答案|选项|规定|^\d/.test(p)) return UNTAGGED;
  return p;
}

/* ---------- 读入所有套卷 ---------- */
const seriesFiles = fs
  .readdirSync(MOCKS)
  .filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'institutions.json')
  .sort();
const seriesList = seriesFiles.map((f) => readJson(path.join(MOCKS, f)));

/* 觉晓：没写科目的章节按章节编号就近找写了科目的章节 */
const chapterIdOf = (heading) => Number(/章节\s*id\s*(\d+)/.exec(heading ?? '')?.[1] ?? NaN);
const labelledChapters = [];
for (const series of seriesList) {
  if (series.institutionId !== 'juexiao') continue;
  for (const section of series.sections ?? []) {
    const id = chapterIdOf(section.heading);
    const subject = section.subject ?? section.questions?.find((q) => q.subject)?.subject;
    if (Number.isFinite(id) && subject) labelledChapters.push([id, ALIAS[subject] ?? subject]);
  }
}
function guessByChapter(heading) {
  const id = chapterIdOf(heading);
  if (!Number.isFinite(id) || !labelledChapters.length) return null;
  let best = null;
  for (const [cid, subject] of labelledChapters) if (!best || Math.abs(cid - id) < Math.abs(best[0] - id)) best = [cid, subject];
  return Math.abs(best[0] - id) <= 40 ? best[1] : null;
}

/* 没写科目的题：先看同名考点在写了科目的题里归哪科（多数票），再对大纲章名，再看几条明确的关键词，最后才按章节编号就近 */
const pointVotes = new Map();
for (const series of seriesList) {
  for (const section of series.sections ?? []) {
    for (const q of section.questions ?? []) {
      const raw = q.subject ?? section.subject ?? series.subject;
      const s = ALIAS[raw] ?? raw;
      if (!SUBJECTS.includes(s) || (s === '商法' && series.institutionId === 'houda')) continue;
      const p = norm(q.point);
      if (!p) continue;
      const votes = pointVotes.get(p) ?? new Map();
      votes.set(s, (votes.get(s) ?? 0) + 1);
      pointVotes.set(p, votes);
    }
  }
}
const GLOBAL_RULES = [
  [/立法法|人大|人民代表大会|国家机构|基本权利|选举|特别行政区|民族区域自治|基层群众自治/, '宪法'],
  [/社会保障|社会保险|劳动/, '劳动与社会保障法'],
  [/专利|商标|著作权/, '知识产权法'],
  [/债的|物权|所有权|用益|担保|侵权|继承|婚姻|收养|人格权|自然人|法人/, '民法'],
];
function guessByPoint(point) {
  const p = norm(point);
  if (!p || point === UNTAGGED) return null;
  const votes = [...(pointVotes.get(p) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]);
  if (votes.length && votes[0][1] >= 2 && votes[0][1] >= 2 * (votes[1]?.[1] ?? 0)) return votes[0][0];
  const exact = SUBJECTS.filter((s) => (chaptersOf.get(s) ?? []).some((c) => c.replace(/的/g, '') === p.replace(/的/g, '')));
  if (exact.length === 1) return exact[0];
  for (const [re, s] of GLOBAL_RULES) if (re.test(p)) return s;
  return null;
}

/* 考点名能对上大纲章名（忽略空格和「的」）就用大纲的写法，几家机构叫法不同的同一章归成一个考点 */
function canonicalPoint(subject, point) {
  if (point === UNTAGGED) return point;
  const key = norm(point).replace(/的/g, '');
  const hit = (chaptersOf.get(subject) ?? []).find((c) => c.replace(/的/g, '') === key);
  return hit ?? point;
}

/*
 * 觉晓有些章节的科目在源里就标错了（比如「强制措施」挂在行政法下、「民事证据」挂在民法下）。
 * 考点名像程序法的章节，把整章题干合起来按三大诉讼法的特征词打分，某一科明显占优、又和源里标的不一样，就按题干改归，并注明。
 */
const PROCEDURAL = /证据|证明|一审|二审|再审|审判|程序|管辖|当事人|执行|强制措施|侦查|起诉|回避|辩护|诉讼|裁判|上诉|期间|送达/;
const PROC_SIGNS = [
  ['刑事诉讼法', /犯罪嫌疑人|被告人|公诉|自诉|侦查|检察院|羁押|逮捕|取保候审|监视居住|辩护人|刑事|涉嫌|罪/g],
  ['民事诉讼法与仲裁制度', /民事|诉讼请求|反诉|仲裁|借款|合同纠纷|离婚|原告|被告(?!人)|支付令|调解书|财产保全/g],
  ['行政法与行政诉讼法', /行政|复议|政府|许可|处罚决定|行政机关/g],
];
const sectionFix = new Map();
for (const series of seriesList) {
  if (series.institutionId !== 'juexiao') continue;
  for (const section of series.sections ?? []) {
    const qs = section.questions ?? [];
    const point = norm(qs.find((q) => q.point)?.point ?? section.heading);
    if (!qs.length || !PROCEDURAL.test(point)) continue;
    const text = qs.map((q) => `${q.stem}${(q.options ?? []).map((o) => o.text).join('')}`).join('\n');
    const scores = PROC_SIGNS.map(([s, re]) => [s, (text.match(re) ?? []).length]).sort((a, b) => b[1] - a[1]);
    const raw = section.subject ?? qs.find((q) => q.subject)?.subject;
    const labelled = ALIAS[raw] ?? raw;
    const [top, second] = scores;
    /* 考点名本来就是所标科目大纲里的一章（比如刑法的「刑罚的执行和消灭」），不动 */
    /* 三大诉讼法的章名大量重名（管辖、执行程序、审判监督程序），它们之间只看题干 */
    const procedural = PROC_SIGNS.some(([s]) => s === labelled);
    const ownChapter = !procedural && (chaptersOf.get(labelled) ?? []).some((c) => c.length >= 2 && (point.includes(c) || c.includes(point)));
    if (ownChapter || (labelled === '刑法' && /刑罚|量刑|减刑|假释|时效/.test(point))) continue;
    if (top[1] >= qs.length && top[1] >= 2 * second[1] && top[0] !== labelled) sectionFix.set(section, [top[0], labelled]);
  }
}

/** 定科目：返回 [科目, 推断说明 | null] */
function subjectOf(series, section, q, point) {
  const fix = sectionFix.get(section);
  if (fix) return [fix[0], fix[1] ? `源里这一章标的是「${fix[1]}」，按题干改归` : '源里没写科目，按题干推断'];
  const raw = q.subject ?? section.subject ?? series.subject ?? null;
  if (raw === '理论法' || raw === '三国法') return [splitComposite(raw, point), `科目按考点名从「${raw}」拆出`];
  if (raw === '商法' && series.institutionId === 'houda') {
    const s = splitComposite('商经知', point);
    return [s, s === '商法' ? null : '科目按考点名从厚大「商法（商经知）」拆出'];
  }
  if (raw) {
    const s = ALIAS[raw] ?? raw;
    return SUBJECTS.includes(s) ? [s, null] : ['综合', null];
  }
  const byPoint = guessByPoint(point);
  if (byPoint) return [byPoint, '源里没写科目，按考点名推断'];
  const guessed = guessByChapter(section.heading);
  if (guessed && SUBJECTS.includes(guessed)) return [guessed, '源里没写科目，按章节编号就近推断'];
  return ['综合', null];
}

const skipped = {};
const bump = (why) => (skipped[why] = (skipped[why] ?? 0) + 1);
const seen = new Map();
/* 板块编号 → 科目 → 考点名 → 题 */
const tree = new Map();
let inferred = 0;

for (const series of seriesList) {
  for (const [si, section] of (series.sections ?? []).entries()) {
    for (const [qi, q] of (section.questions ?? []).entries()) {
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
      if (q.options.some((o) => !o.text || decode(o.text).replace(/[\s?？]/g, '').length < 2)) {
        bump('有选项是空的');
        continue;
      }
      /* 答案字母得对得上选项：源里少给一个选项、答案却指向它的情况不少，这种题不能用 */
      if (![...q.answer].every((letter) => q.options.some((o) => o.id === letter))) {
        bump('答案字母对不上选项');
        continue;
      }
      const stem = decode(q.stem);
      if (stem.length < 12) {
        bump('题干太短');
        continue;
      }
      /* 同一道题被多处转载（厚大和觉晓都收了历年真题）：题干一样就只留一份，并记下来 */
      const fingerprint = norm(stem).slice(0, 80);
      const full = norm(stem);
      if (seen.has(fingerprint) || seen.has(full)) {
        bump('重复题（别处已有同一道）');
        continue;
      }

      const rawPoint = cleanPoint(q.point);
      const [subject, guess] = subjectOf(series, section, q, rawPoint);
      const point = canonicalPoint(subject, rawPoint);
      if (guess) inferred += 1;
      const board = boardOf.get(subject) ?? boardOf.get('综合');
      const origin = q.origin ?? {};
      const year = Number.isInteger(origin.year) && origin.year >= 2002 && origin.year <= 2026 ? origin.year : Number.isInteger(series.year) ? series.year : 2026;
      const baseSeries = origin.series ?? series.series;
      const item = {
        id: `${series.id}-s${si + 1}q${qi + 1}`,
        no: q.no,
        stem,
        options: q.options.map((o) => ({ id: o.id, text: decode(o.text) })),
        answer: [...q.answer].sort().join(''),
        analysis: q.analysis ? decode(q.analysis) : null,
        type: q.type ?? (section.type === 'indefinite' ? 'indefinite' : q.answer.length > 1 ? 'multi' : 'single'),
        institution: origin.institution ?? series.institution,
        series: origin.label ? `${baseSeries}（${origin.label}）` : baseSeries,
        year,
        url: origin.url ?? q.source?.url ?? series.source?.url ?? null,
        guess,
      };
      seen.set(fingerprint, item.id);
      seen.set(full, item.id);

      const subjects = tree.get(board.id) ?? new Map();
      const points = subjects.get(subject) ?? new Map();
      const list = points.get(point) ?? [];
      list.push(item);
      points.set(point, list);
      subjects.set(subject, points);
      tree.set(board.id, subjects);
    }
  }
}

/* ---------- 每个板块建一份题库 ---------- */
const ANALYSIS_MAX = 240;
const trimAnalysis = (text) => (text.length > ANALYSIS_MAX ? `${text.slice(0, ANALYSIS_MAX)}…` : text);
const countBy = (items, key) => {
  const m = new Map();
  for (const it of items) m.set(it[key], (m.get(it[key]) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
/* 考点排序：能对上大纲章的按章序，其余按题量；「其他」「未标」放最后 */
function chapterRank(subject, point) {
  if (point === OTHER) return 1e6;
  if (point === UNTAGGED) return 1e6 + 1;
  const chapters = chaptersOf.get(subject) ?? [];
  const p = norm(point);
  const i = chapters.findIndex((c) => c === p || (c.length >= 2 && (p.includes(c) || c.includes(p))));
  return i < 0 ? 1e5 : i;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.json')) fs.unlinkSync(path.join(OUT_DIR, f));

const manifest = [];
let failed = false;
for (const board of BOARDS) {
  const subjects = tree.get(board.id);
  if (!subjects) continue;
  const kps = [];
  const questions = [];
  const subjectSummary = [];

  for (const subject of board.subjects) {
    const points = subjects.get(subject);
    if (!points) continue;
    /* 小考点并进「其他考点」 */
    const merged = new Map();
    const mergedNames = [];
    for (const [point, items] of points) {
      if (point !== UNTAGGED && items.length < MIN_KP) {
        merged.set(OTHER, [...(merged.get(OTHER) ?? []), ...items]);
        mergedNames.push(point);
      } else merged.set(point, [...(merged.get(point) ?? []), ...items]);
    }
    const ordered = [...merged.entries()].sort((a, b) => chapterRank(subject, a[0]) - chapterRank(subject, b[0]) || b[1].length - a[1].length);
    let subjectQuestions = 0;

    for (const [point, items] of ordered) {
      const kpId = `${board.id}-${SLUG[subject] ?? 'x'}-${hash8(point)}`;
      const byInst = countBy(items, 'institution');
      const children = byInst.map(([inst, n], i) => ({ id: `i${i + 1}`, text: `${inst} ${n} 题` }));
      if (point === OTHER) mergedNames.slice(0, 20).forEach((name, i) => children.push({ id: `p${i + 1}`, text: name }));
      const title = point === OTHER || point === UNTAGGED ? `${subject} · ${point}` : point;
      const what =
        point === OTHER
          ? `题量不到 ${MIN_KP} 道的 ${mergedNames.length} 个小考点合在这里`
          : point === UNTAGGED
            ? '机构没有标考点（或标的是解析正文），先放在这里'
            : '考点名照机构原标';
      kps.push({
        id: kpId,
        tier: tierOf.get(subject) ?? 'opt',
        group: subject,
        title,
        summary: `${subject} · ${title === point ? point : point}：${items.length} 道机构题（${byInst.map(([i, n]) => `${i} ${n}`).join('，')}）。${what}；答案是机构答案，未人工复核。`,
        mindmap: { id: 'root', text: title, children },
        lawRefs: [],
        source: { kind: 'exam' },
        review: { status: 'pending', aiGenerated: false, note: '题目照录各机构发布稿，不是模型生成的；考点名照机构原标，没有经过人工复核' },
      });
      subjectQuestions += items.length;

      for (const item of items) {
        const correct = new Set(item.answer.split(''));
        const whyOf = (id) => {
          if (!item.analysis) return '机构原文没有给解析。';
          if (correct.has(id)) return `机构解析：${trimAnalysis(item.analysis)}`;
          return '机构解析没有逐项说明这一项，见本题解析。';
        };
        questions.push({
          id: item.id,
          type: item.type === 'indefinite' ? 'indefinite' : correct.size > 1 ? 'multi' : 'single',
          primaryKpId: kpId,
          stem: item.stem,
          options: item.options.map((o) => ({ id: o.id, text: o.text, correct: correct.has(o.id), kpId, nodeId: 'root', why: whyOf(o.id) })),
          origin: {
            kind: 'mock',
            year: item.year,
            institution: item.institution,
            series: item.series,
            url: item.url ?? undefined,
            answerBy: 'institution',
          },
          review: {
            status: 'pending',
            aiGenerated: false,
            note: `题干、选项、答案、解析照录${item.institution}《${item.series}》第 ${item.no} 题；答案是机构答案，未人工复核${item.guess ? `；${item.guess}` : ''}`,
          },
        });
      }
    }
    subjectSummary.push({ subject, kps: ordered.length, questions: subjectQuestions });
  }

  const institutions = Object.fromEntries(countBy(questions.map((q) => ({ i: q.origin.institution })), 'i'));
  const deck = {
    id: board.id,
    title: `机构题 · ${board.name}`,
    visibility: 'public',
    lawVersion: '按 2026 年大纲与现行法；题目由各机构自行编写，法条以 data/law 的版本为准',
    lawSources: [],
    notes: [
      `来源：各机构发布的模拟题与机构整理的历年题（${Object.keys(institutions).join('、')}），逐题带机构名、套次与原文链接；索引见 data/mocks/index.json。`,
      '这些是机构题：答案是机构给的，不是司法部答案。没有经过人工复核前只作内部试用，界面上一律标机构与「待审」。',
      '题干、选项、答案、解析全部照录，未改写、未补全；考点名照机构原标，题量太少的考点合进「其他考点」。',
    ].join('\n'),
    tiers: DEFAULT_TIERS,
    kps,
    questions,
  };

  const problems = validateContent(deck);
  const errors = problems.filter((p) => p.level === 'error');
  if (errors.length) {
    failed = true;
    console.error(`${deck.id} 校验没通过：${errors.length} 个错误`);
    for (const p of errors.slice(0, 10)) console.error(`  ${p.where}: ${p.message}`);
    continue;
  }
  const file = `${board.id}.json`;
  const text = JSON.stringify(deck);
  fs.writeFileSync(path.join(OUT_DIR, file), text, 'utf8');
  const approved = (r) => r.review.status === 'approved';
  manifest.push({
    id: deck.id,
    file,
    title: deck.title,
    blurb: `${subjectSummary.map((s) => s.subject).join('、')}：${questions.length.toLocaleString('zh-CN')} 道机构题，按机构标的考点分成 ${kps.length} 个考点。题干答案解析照录，每题标机构、期次和原文链接；不是真题，答案是机构答案。`,
    kps: kps.length,
    questions: questions.length,
    approvedKps: kps.filter(approved).length,
    approvedQuestions: questions.filter(approved).length,
    subjects: subjectSummary,
    institutions,
    bytes: Buffer.byteLength(text),
    warnings: problems.length - errors.length,
  });
  console.log(
    `${deck.id}：${kps.length} 个考点、${questions.length} 道题、${(Buffer.byteLength(text) / 1048576).toFixed(1)} MB（${subjectSummary.map((s) => `${s.subject} ${s.questions}题/${s.kps}点`).join('，')}）`,
  );
}

if (failed) process.exit(1);
fs.writeFileSync(
  path.join(OUT_DIR, 'manifest.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: 'build-mock-deck.mjs 生成：机构题按板块拆成多份题库，服务端按需读（apps/web/lib/decks.ts）。不要手改。',
      decks: manifest,
    },
    null,
    1,
  ),
  'utf8',
);
if (fs.existsSync(LEGACY)) fs.unlinkSync(LEGACY);

const total = manifest.reduce((a, m) => a + m.questions, 0);
console.log(`合计 ${manifest.length} 份题库、${manifest.reduce((a, m) => a + m.kps, 0)} 个考点、${total} 道题；科目是推断出来的 ${inferred} 道`);
console.log(`没收的题：${JSON.stringify(skipped)}`);
console.log(`-> ${path.relative(ROOT, OUT_DIR)}/`);
