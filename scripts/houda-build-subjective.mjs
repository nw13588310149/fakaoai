/*
 * 厚大主观题 → data/mocks/subjective/houda-subjective.json
 *
 *   node scripts/houda-build-subjective.mjs
 *
 * 输入：.mygw/tasks/web/houda/zgt.jsonl（.mygw/tasks/web/houda/pull-zgt.mjs 拉的原文）
 * 输出：一份主观题语料（案情 + 若干设问 + 参考答案 + 采分点标记），给主观题练习/批改用。
 *
 * 只照录：案情、设问、参考答案、AI 参考答案都是厚大原文；{…} 是厚大的采分点标记，「N」是分值，原样保留另存一份解析结果。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'houda', 'zgt.jsonl');
const OUT_DIR = path.join(ROOT, 'data', 'mocks', 'subjective');
const OUT = path.join(OUT_DIR, 'houda-subjective.json');

if (!fs.existsSync(SRC)) {
  console.error(`没有原文：${path.relative(ROOT, SRC)}，先跑 node .mygw/tasks/web/houda/pull-zgt.mjs`);
  process.exit(1);
}

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const SUBJECT_MAP = [
  [/刑法/, '刑法'],
  [/民法/, '民法'],
  [/行政/, '行政法与行政诉讼法'],
  [/刑诉/, '刑事诉讼法'],
  [/民诉/, '民事诉讼法'],
  [/商经|商法|经济法/, '商法'],
  [/理论法/, '理论法'],
  [/三国|国际/, '三国法'],
  [/融合/, '学科融合'],
];
const toSubject = (name) => {
  for (const [re, s] of SUBJECT_MAP) if (re.test(String(name))) return s;
  return name ?? null;
};

/** 「2025回Z」→ { year: 2025, recall: true } */
const parseYear = (raw) => {
  const m = String(raw ?? '').match(/(\d{4})/);
  return { year: m ? Number(m[1]) : null, recall: /回/.test(String(raw ?? '')), label: raw ?? null };
};

/** 把 {采分点}「N分」拆出来：原文保留，另给结构化一份 */
function parsePoints(answer) {
  if (!answer) return [];
  const out = [];
  const re = /\{([^}]+)\}「?(\d+(?:\.\d+)?)?」?/g;
  let m;
  while ((m = re.exec(answer))) out.push({ text: m[1].trim(), score: m[2] ? Number(m[2]) : null });
  return out;
}

const rows = [];
for (const line of fs.readFileSync(SRC, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  try { rows.push(JSON.parse(line)); } catch { /* 坏行 */ }
}

const seen = new Set();
const items = [];
let questionCount = 0;
let withAnswer = 0;

for (const r of rows) {
  const body = text(r.content);
  if (!body || seen.has(String(r.id))) continue;
  seen.add(String(r.id));
  const list = Array.isArray(r.questionList) ? r.questionList : [];
  const questions = list.map((q, i) => {
    const answer = text(q.answer);
    const points = parsePoints(answer);
    return {
      no: Number(q.sort ?? i + 1) || i + 1,
      text: text(q.content) ?? '',
      score: q.score != null && q.score !== '' ? Number(q.score) : null,
      answer,
      scorePoints: points,
      aiAnswer: text(q.answerAi),
      sourceQuestionId: q.id ?? null,
    };
  }).filter((q) => q.text);
  questionCount += questions.length;

  const y = parseYear(r._year);
  items.push({
    id: `hd-sub-${r.id}`,
    topicId: r.id,
    subject: toSubject(r._law),
    year: y.year,
    yearLabel: y.label,
    recall: y.recall,
    kind: r._qtype === 'ZT' ? '真题' : r._qtype === 'MC' ? '模拟题' : '专享题',
    typeName: r.type ?? null,
    totalScore: r.score != null && r.score !== '' ? Number(r.score) : null,
    title: body.split('\n').map((s) => s.trim()).filter(Boolean)[0]?.slice(0, 40) ?? `主观题 ${r.id}`,
    body,
    questions,
    source: {
      url: `https://atk.houdask.com/hdapp/static/www/pages/zgt/zgt.html?page_type=ZTSS_ZT&qtype=ZT&law=${r._lawId}&year=${encodeURIComponent(r._year ?? '')}`,
      site: 'atk.houdask.com',
      anchor: `${r._law ?? ''} ${r._year ?? ''} 第 ${r.sort ?? ''} 题`.trim(),
    },
  });
}

const hasAnswer = items.filter((it) => it.questions.some((q) => q.answer)).length;
const bySubject = {};
for (const it of items) bySubject[it.subject ?? '未分科目'] = (bySubject[it.subject ?? '未分科目'] ?? 0) + 1;

const data = {
  id: 'houda-subjective',
  institutionId: 'houda',
  institution: '厚大法考',
  series: '厚大爱题库 · 主观题（真题，含参考答案与采分点标记）',
  year: new Date().getFullYear(),
  kind: 'subjective',
  tier: 'C',
  channel: 'api',
  itemCount: items.length,
  questionCount,
  withAnswerCount: hasAnswer,
  fetchedAt: new Date().toISOString().slice(0, 10),
  parsedAt: new Date().toISOString().slice(0, 10),
  source: {
    url: 'https://atk.houdask.com/hdapp/static/www/pages/zgt/zgt.html',
    site: 'atk.houdask.com',
    title: '厚大爱题库 Web 主观题（/hdapp/a/m/anon/v202302/tkztg/tkZgtItem/findZgtById.hd）',
    declaredBy: '登录态接口（手机验证码登录 + 爱题库单点会话）',
  },
  usage:
    '案情、设问、参考答案均照录厚大原文，未改写、未补全；{…} 是厚大自己的采分点标记，「N」是它标注的分值，结构化字段只是解析副本。' +
    '参考答案是厚大给的，不是司法部答案；只作主观题练习与批改用，对外展示必须标机构与原页面链接，未经人工复核前按待审处理。',
  note: `真题按 科目×年份 拉取，${items.length} 道大题、${questionCount} 个设问，其中 ${hasAnswer} 道带参考答案`,
  bySubject,
  items,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`厚大主观题：${items.length} 道大题 / ${questionCount} 个设问（带参考答案 ${hasAnswer} 道）`);
console.log(`科目分布：${JSON.stringify(bySubject)}`);
console.log(`-> ${path.relative(ROOT, OUT)}（${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} MB）`);

/* 台账：index.json 里按机构记一份主观题，不动既有 subjective 段（那是觉晓那条） */
const INDEX = path.join(ROOT, 'data', 'mocks', 'index.json');
if (fs.existsSync(INDEX)) {
  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  index.subjectiveByInstitution = index.subjectiveByInstitution ?? {};
  index.subjectiveByInstitution.houda = {
    id: 'houda-subjective',
    institution: '厚大法考',
    institutionId: 'houda',
    items: items.length,
    questions: questionCount,
    withAnswer: hasAnswer,
    bySubject,
    path: path.relative(ROOT, OUT),
    updatedAt: data.parsedAt,
    note: '主观题（案情 + 设问 + 厚大参考答案 + 采分点标记），进不了客观题题库，供主观题练习/批改用',
  };
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1), 'utf8');
}
