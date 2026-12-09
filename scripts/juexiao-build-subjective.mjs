/*
 * 觉晓主观题 → data/mocks/subjective/juexiao-subjective.json
 *
 *   node scripts/juexiao-build-subjective.mjs
 *
 * 输入：.mygw/tasks/web/juexiao/subjective/raw-<subjectId>.jsonl（scripts/juexiao-pull-subjective.mjs 拉的原文）
 * 输出：一份主观题语料。字段参照 data/exams/subjective-*.json，但多了出处：
 *       items[].source.url = https://www.juexiaotime.com/exam-subjective?topicId=<id>
 *
 * 注意：主观题进不了客观题题库（引擎要四个选项），这份是语料 + 参考答案库，给「主观题批改 / 案例练习」用。
 * 只照录：案情、设问、参考答案、结论、采分点、法条引用都来自觉晓原文；缺什么就是 null，不补写。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const DIR = path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'subjective');
const OUT_DIR = path.join(ROOT, 'data', 'mocks', 'subjective');
const OUT = path.join(OUT_DIR, 'juexiao-subjective.json');

if (!fs.existsSync(DIR)) {
  console.error(`没有原文目录 ${path.relative(ROOT, DIR)}，先跑 node scripts/juexiao-pull-subjective.mjs`);
  process.exit(1);
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.jsonl'));
const rows = [];
for (const f of files) {
  for (const line of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {
      /* 半行忽略 */
    }
  }
}

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** 参考答案：officialAnswer 优先，其次 answerContent；结论单独存 */
function answerOf(a) {
  if (!a) return null;
  const laws = (a.laws ?? [])
    .map((l) => ({
      name: text(String(l.keyword ?? '').split('_')[0]),
      article: text(String(l.keyword ?? '').split('_').slice(-1)[0]),
      text: text(String(l.keyword ?? '').split('_').slice(1, -1).join('_')),
    }))
    .filter((l) => l.name || l.text);
  const points = (a.keys ?? [])
    .flatMap((k) => (k.points ?? []).map((p) => text(p.scorepoint)))
    .filter(Boolean);
  return {
    officialAnswer: text(a.officialAnswer),
    answerContent: text(a.answerContent),
    conclusions: Array.isArray(a.conclusions) ? a.conclusions.map((c) => text(typeof c === 'string' ? c : c?.content ?? '')).filter(Boolean) : [],
    maxScore: a.maxScore ?? null,
    laws,
    scorePoints: [...new Set(points)],
  };
}

const items = [];
let questionCount = 0;
let withAnswer = 0;
for (const r of rows) {
  const d = r.detail ?? {};
  const body = text(d.content) ?? text(r.listContent);
  if (!body) continue;
  const rawQuestions = Array.isArray(d.questions) ? d.questions : [];
  const questions = rawQuestions.map((q, i) => {
    const answers = Array.isArray(q.answers) ? q.answers : [];
    const first = answers[0] ?? null;
    return {
      no: q.num ?? i + 1,
      text: text(q.questionContent) ?? '',
      goal: q.goal ?? null,
      knowledgePoints: Array.isArray(q.knowledgePoints) ? q.knowledgePoints.map((k) => text(k?.name ?? k)).filter(Boolean) : [],
      answer: answerOf(first),
      alternatives: answers.length > 1 ? answers.length - 1 : 0,
    };
  });
  questionCount += questions.length;
  if (questions.some((q) => q.answer?.officialAnswer || q.answer?.answerContent)) withAnswer++;

  const title = body.split('\n').map((s) => s.trim()).filter(Boolean)[0]?.slice(0, 40) ?? `主观题 ${r.topicId}`;
  items.push({
    id: `jx-sub-${r.topicId}`,
    topicId: r.topicId,
    topicNumber: r.topicNumber ?? null,
    subject: r.subjectName ?? null,
    year: Number(r.year) || null,
    kind: r.mtypeName ?? null,
    typeName: r.typeName ?? null,
    title,
    body,
    readTime: d.readTime ?? null,
    answerTime: d.answerTime ?? null,
    questions,
    source: {
      url: `https://www.juexiaotime.com/exam-subjective?topicId=${r.topicId}`,
      site: 'www.juexiaotime.com',
      anchor: `${r.subjectName ?? ''} ${r.year ?? ''} ${r.mtypeName ?? ''}`.trim(),
    },
  });
}

items.sort((a, b) => (a.subject ?? '').localeCompare(b.subject ?? '') || (a.topicId ?? 0) - (b.topicId ?? 0));
const bySubject = {};
for (const it of items) bySubject[it.subject ?? '未分科目'] = (bySubject[it.subject ?? '未分科目'] ?? 0) + 1;

const data = {
  id: 'juexiao-subjective',
  institutionId: 'juexiao',
  institution: '觉晓法考',
  series: '觉晓主观题（官方模拟题/专项/真题类，含参考答案与采分点）',
  year: 2026,
  kind: 'subjective',
  tier: 'C',
  channel: 'api',
  itemCount: items.length,
  questionCount,
  withAnswerCount: withAnswer,
  fetchedAt: new Date().toISOString().slice(0, 10),
  parsedAt: new Date().toISOString().slice(0, 10),
  source: {
    url: 'https://www.juexiaotime.com/exam-subjective',
    site: 'www.juexiaotime.com',
    title: '觉晓主观题（api.juexiaotime.com/studyNewApi/subjectiveUserTopic/*）',
    declaredBy: '登录态接口（token + 前端内嵌签名私钥）',
  },
  usage:
    '案情、设问、参考答案、结论、采分点、法条引用均照录觉晓原文，未改写、未补全；参考答案是觉晓给的，不是司法部答案。' +
    '只作主观题练习与批改语料，对外展示必须标机构与原文链接；没有人工复核前一律按待审处理。',
  note: `按科目×类型拉取（官方模拟题 / 真题类 / 专项），去重后 ${items.length} 道大题、${questionCount} 个设问，其中 ${withAnswer} 道带参考答案`,
  bySubject,
  items,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`觉晓主观题：${items.length} 道大题 / ${questionCount} 个设问（带参考答案 ${withAnswer} 道）`);
console.log(`科目分布：${JSON.stringify(bySubject)}`);
console.log(`-> ${path.relative(ROOT, OUT)}（${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} MB）`);

/* 顺手把这个汇总写进 data/mocks/index.json，资料库总览和台账都能看到主观题的量 */
const INDEX = path.join(ROOT, 'data', 'mocks', 'index.json');
if (fs.existsSync(INDEX)) {
  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  index.subjective = {
    id: 'juexiao-subjective',
    institution: '觉晓法考',
    institutionId: 'juexiao',
    items: items.length,
    questions: questionCount,
    withAnswer,
    bySubject,
    path: path.relative(ROOT, OUT),
    updatedAt: data.parsedAt,
    note: '主观题（案情 + 设问 + 参考答案 + 采分点 + 法条），进不了客观题题库，供主观题练习/批改用',
  };
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1), 'utf8');
}
