/*
 * 厚大爱题库客观题 → data/mocks/houda-objective.json
 *
 *   node scripts/houda-build.mjs
 *
 * 输入：.mygw/tasks/web/houda/topics.jsonl（scripts/houda-pull.mjs 拉的原题，不进版本库）
 * 输出：data/mocks/houda-objective.json（按科目分段，逐题带出处）
 *
 * 规矩和别的机构模拟题一致：题干/选项/答案/解析照录，不改写不补全；
 * 答案是厚大给的 → answerBy 一律 institution；科目按厚大的法名映射，认不出留空。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'houda', 'topics.jsonl');
const OUT = path.join(ROOT, 'data', 'mocks', 'houda-objective.json');

if (!fs.existsSync(SRC)) {
  console.error(`没有原文：${path.relative(ROOT, SRC)}，先跑 node .mygw/tasks/web/houda/pull.mjs`);
  process.exit(1);
}

const clean = (s) =>
  String(s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** 厚大的法名 → 题库科目名（法考八科口径） */
const SUBJECT_MAP = [
  [/民法|物权|合同|侵权|婚姻|继承|人格权/, '民法'],
  [/刑法/, '刑法'],
  [/行政/, '行政法与行政诉讼法'],
  [/刑诉|刑事诉讼法/, '刑事诉讼法'],
  [/民诉|民事诉讼法|仲裁/, '民事诉讼法'],
  [/商经|商法|公司|破产|票据|保险|证券/, '商法'],
  [/经济法|竞争|税收|消费者|土地|环境|劳动/, '经济法'],
  [/理论法|法理|宪法|法制史|职业道德|习近平/, '理论法'],
  [/三国|国际法|国际私法|国际经济法/, '三国法'],
];
const toSubject = (lawName) => {
  const name = String(lawName ?? '');
  for (const [re, subject] of SUBJECT_MAP) if (re.test(name)) return subject;
  return null;
};

/** 解析文本里的 {…} / #…#' 是厚大的标记语法，去掉标记只留内容 */
const tidyAnalysis = (s) =>
  clean(s)
    .replace(/[{}]/g, '')
    .replace(/#([^#]+)#/g, '$1')
    .trim();

/** 厚大给的来源串，形如「2009-卷二 第1题」「2024-卷三 第 88 题」「模拟题」 */
function parseOrigin(ly) {
  const s = clean(ly);
  if (!s) return { year: null, paper: null, label: null };
  const y = s.match(/(19|20)\d{2}/);
  const p = s.match(/卷[一二三1-3]/);
  return {
    year: y ? Number(y[0]) : null,
    paper: p ? p[0].replace('1', '一').replace('2', '二').replace('3', '三') : null,
    label: s,
  };
}

const QT = { ZT: '真题', MC: '模拟题', FFBX: '专享题' };
const TYPE = { 1: 'single', 2: 'multi', 3: 'indefinite' };

const rows = [];
for (const line of fs.readFileSync(SRC, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  try { rows.push(JSON.parse(line)); } catch { /* 坏行 */ }
}

const byId = new Map();
for (const r of rows) if (r?.id != null) byId.set(String(r.id), r);

const dropped = { 缺题干: 0, 选项不全: 0, 缺答案: 0, 答案对不上选项: 0, 重复: 0 };
const seenStem = new Set();
const sectionsByKey = new Map();

for (const r of byId.values()) {
  const stem = clean(r.content ?? r.stem);
  if (stem.length < 6) { dropped.缺题干++; continue; }

  const options = ['A', 'B', 'C', 'D'].map((id) => ({ id, text: clean(r[`option${id}`]) }));
  if (options.some((o) => !o.text)) { dropped.选项不全++; continue; }

  const answer = String(r.correctAnswer ?? '')
    .toUpperCase()
    .replace(/[^A-E]/g, '');
  if (!answer) { dropped.缺答案++; continue; }
  const answerSorted = [...new Set(answer.split(''))].sort().join('');
  if (![...answerSorted].every((c) => options.some((o) => o.id === c))) { dropped.答案对不上选项++; continue; }

  const dupKey = stem.replace(/\s/g, '').slice(0, 80);
  if (seenStem.has(dupKey)) { dropped.重复++; continue; }
  seenStem.add(dupKey);

  const lawName = r._law ?? '未分科目';
  const qtype = r._qtype ?? 'ZT';
  const key = `${qtype}|${lawName}`;
  const bucket = sectionsByKey.get(key) ?? {
    heading: `${lawName} · ${QT[qtype] ?? qtype}`,
    type: null,
    subject: toSubject(lawName),
    questions: [],
  };

  const no = bucket.questions.length + 1;
  const origin = parseOrigin(r.ly);
  bucket.questions.push({
    id: `hd-${r.id}`,
    no,
    type: TYPE[Number(r.type)] ?? (answerSorted.length > 1 ? 'multi' : 'single'),
    subject: toSubject(lawName),
    stem: r.stuff ? `${clean(r.stuff)}\n\n${stem}` : stem,
    options,
    answer: answerSorted,
    analysis: tidyAnalysis(r.questionResolution) || null,
    point: r._chapter ? clean(r._chapter) : null,
    difficulty: r.difficulty ?? null,
    incomplete: null,
    origin: {
      kind: 'mock',
      institution: '厚大法考',
      series: `厚大爱题库 · ${lawName} · ${QT[qtype] ?? qtype}`,
      year: origin.year,
      paper: origin.paper,
      label: origin.label,
      video: clean(r.spjx) || null,
      url: `https://atk.houdask.com/hdapp/static/www/pages/keExam/keExam.html?qtype=${qtype}&lawId=${r._lawId}&chapter=${r._chapterId}`,
      answerBy: 'institution',
      fetchedAt: r._fetchedAt ?? null,
    },
    source: {
      url: `https://atk.houdask.com/hdapp/static/www/pages/keExam/keExam.html?qtype=${qtype}&lawId=${r._lawId}&chapter=${r._chapterId}`,
      anchor: `${clean(r._chapter)} 第 ${no} 题${origin.label ? `（${origin.label}）` : ''}`,
      site: 'atk.houdask.com',
    },
  });
  sectionsByKey.set(key, bucket);
}

const sections = [...sectionsByKey.values()].filter((s) => s.questions.length);
const total = sections.reduce((n, s) => n + s.questions.length, 0);

const data = {
  id: 'houda-objective',
  institutionId: 'houda',
  institution: '厚大法考',
  series: '厚大爱题库 · 客观题（真题/模拟题/专享题，含机构解析）',
  year: new Date().getFullYear(),
  paper: null,
  kind: 'mock',
  tier: 'C',
  channel: 'api',
  questionCount: total,
  usableCount: total,
  incompleteCount: 0,
  fetchedAt: new Date().toISOString().slice(0, 10),
  parsedAt: new Date().toISOString().slice(0, 10),
  source: {
    url: 'https://atk.houdask.com/hdapp/static/www/index.html',
    site: 'atk.houdask.com',
    title: '厚大爱题库 Web 客观题（/hdapp/a/m/index/v202302/ques/getByIds）',
    fetchedAt: new Date().toISOString().slice(0, 10),
    declaredBy: '登录态接口（手机验证码登录 + 爱题库单点会话）',
  },
  usage:
    '题干、选项、答案、解析均照录厚大题库接口原样，未改写、未补全；答案是厚大给的，不是司法部答案。' +
    '只作题库语料，对外展示必须标出机构、科目和原页面链接；未经人工复核前一律按待审处理。',
  note: `按 科目→章节→题目 id 全量拉取，去重后 ${total} 题；丢弃：${JSON.stringify(dropped)}`,
  sections,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`厚大客观题：${sections.length} 个分段、${total} 道题 -> ${path.relative(ROOT, OUT)}`);
console.log(`丢弃统计：${JSON.stringify(dropped)}`);
for (const s of sections.slice(0, 20)) console.log(`  ${s.heading} => ${s.questions.length} 题（${s.subject ?? '科目未定'}）`);

/*
 * 台账：data/mocks/index.json 的 totals / byInstitution 按目录里实际的语料重算。
 * 不重跑 scripts/mock-parse.mjs —— 它会把 index.json 整个重建，顺手把主观题那几段抹掉。
 */
const MOCKS = path.join(ROOT, 'data', 'mocks');
const INDEX = path.join(MOCKS, 'index.json');
if (fs.existsSync(INDEX)) {
  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  const all = fs
    .readdirSync(MOCKS)
    .filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'institutions.json')
    .map((f) => JSON.parse(fs.readFileSync(path.join(MOCKS, f), 'utf8')))
    .filter((s) => s && s.institutionId && s.questionCount != null);
  const byInstitution = {};
  for (const s of all) {
    const bucket = (byInstitution[s.institutionId] ??= { institution: s.institution, series: 0, questions: 0, usable: 0, seriesIds: [] });
    bucket.series += 1;
    bucket.questions += s.questionCount;
    bucket.usable += s.usableCount;
    bucket.seriesIds.push(s.id);
  }
  index.updatedAt = new Date().toISOString().slice(0, 10);
  index.totals = {
    series: all.length,
    questions: all.reduce((n, s) => n + s.questionCount, 0),
    usable: all.reduce((n, s) => n + s.usableCount, 0),
  };
  index.byInstitution = byInstitution;
  index.series = all
    .map((s) => ({
      id: s.id,
      institution: s.institution,
      institutionId: s.institutionId,
      series: s.series,
      year: s.year,
      paper: s.paper ?? null,
      questions: s.questionCount,
      usable: s.usableCount,
      url: s.source?.url ?? null,
      site: s.source?.site ?? null,
      fetchedAt: s.fetchedAt ?? null,
    }))
    .sort((a, b) => (a.institution < b.institution ? -1 : 1));
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1), 'utf8');
  console.log(`台账已更新：${index.totals.series} 套 / ${index.totals.questions} 题（可用 ${index.totals.usable}）`);
}
