/*
 * 觉晓客观题题库 → data/mocks/juexiao-objective.json
 *
 *   node scripts/juexiao-build.mjs
 *
 * 输入：.mygw/tasks/web/juexiao/topics.jsonl（scripts/juexiao-pull.mjs 拉下来的原题，不进版本库）
 * 输出：data/mocks/juexiao-objective.json，按「章节」分段，逐题带出处：
 *        source.url = https://www.juexiaotime.com/exam-objective?categoryId=<章节id>（能打开的原页面）
 *        anchor     = 「<章节名> 第 N 题」
 *
 * 规矩（和别的模拟题一致）：
 *   - 题干、选项、答案、解析全部照录，不改写、不补全；选项串按 A./B./C./D. 拆，拆不出来就标 incomplete；
 *   - 答案是觉晓给的（correctAnswer/answer 字段），不是司法部答案 → 题库里 answerBy 一律 institution；
 *   - 科目按章节名认（认不出就留空，组装题库时归「综合」），不硬猜。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'topics.jsonl');
const OUT = path.join(ROOT, 'data', 'mocks', 'juexiao-objective.json');

if (!fs.existsSync(SRC)) {
  console.error(`没有原文：${path.relative(ROOT, SRC)}，先跑 node scripts/juexiao-pull.mjs`);
  process.exit(1);
}

/** "A.甲\nB.乙\n C.丙\r\nD.丁" → [{id,text}×4]；认不出四个就返回 null */
function splitOptions(item) {
  const text = String(item ?? '').replace(/\r/g, '');
  const marks = [...text.matchAll(/(?:^|[\s\n])([A-D])\s*[.．、:：]\s*/g)];
  if (marks.length < 4) return null;
  const picked = marks.slice(0, 4);
  if (picked.map((m) => m[1]).join('') !== 'ABCD') return null;
  const options = picked.map((m, i) => {
    const from = m.index + m[0].length;
    const to = i + 1 < picked.length ? picked[i + 1].index : text.length;
    return { id: m[1], text: text.slice(from, to).trim() };
  });
  return options.every((o) => o.text.length > 0) ? options : null;
}

const SUBJECTS = [
  ['习近平法治思想', ['法治思想']],
  ['国际私法', ['国际私法', '涉外', '冲突规范', '准据法', '国际民商事', '区际', '司法协助', '外国法']],
  ['国际经济法', ['国际经济法', '信用证', '贸易术语', '反倾销', '国际货物买卖', 'WTO']],
  ['国际法', ['国际法', '领海', '毗连区', '专属经济区', '条约', '外交关系', '国籍', '引渡']],
  ['知识产权法', ['商标', '专利', '著作权', '知识产权', '邻接权']],
  ['商法', ['公司', '破产', '票据', '保险', '海商', '证券', '合伙', '清算', '股东']],
  ['经济法', ['反垄断', '竞争法', '税法', '税收', '商业银行', '土地管理', '消费者', '产品质量', '房地产']],
  ['环境资源法', ['环境', '资源法', '污染', '生态']],
  ['劳动与社会保障法', ['劳动', '工伤', '社会保险', '竞业', '工资']],
  ['行政法与行政诉讼法', ['行政', '公务员', '复议', '许可', '处罚', '强制', '赔偿', '监察']],
  ['刑事诉讼法', ['刑诉', '刑事诉讼', '侦查', '审查起诉', '辩护', '强制措施', '取保', '死刑复核']],
  ['刑法', ['罪', '刑', '共犯', '正当防卫', '未遂', '中止', '量刑', '假释', '累犯', '自首', '数罪']],
  ['民法', ['民事', '物权', '合同', '侵权', '婚姻', '继承', '担保', '抵押', '代理', '时效', '人格权', '不当得利']],
  ['民事诉讼法', ['民诉', '民事诉讼', '管辖', '举证', '执行', '仲裁', '调解', '简易程序', '审判监督']],
  ['宪法', ['宪法', '基本权利', '国家机构', '特别行政区', '选举']],
  ['中国法律史', ['法制史', '法律史', '唐律', '西周', '明清', '汉代', '宋代']],
  ['法理学', ['法理学', '法的价值', '法律解释', '法律效力', '法的作用', '法的运行', '法律推理', '法律渊源', '法律责任']],
  ['司法制度和法律职业道德', ['职业道德', '公证', '法官', '检察官', '律师']],
];
const detectSubject = (...texts) => {
  const joined = texts.filter(Boolean).join(' ');
  for (const [subject, keys] of SUBJECTS) if (keys.some((k) => joined.includes(k))) return subject;
  return null;
};

/** 答案统一成 "ABD"；觉晓会给 "D"、"ACD"、"AB" 这种，偶尔带「项」字 */
function tidyAnswer(...candidates) {
  for (const raw of candidates) {
    if (raw === null || raw === undefined) continue;
    const text = String(raw).toUpperCase().replace(/[^A-D]/g, '');
    if (text) return [...new Set(text.split(''))].sort().join('');
  }
  return null;
}

/* 两个来源：topics.jsonl（首轮，没有题目自己的章节 id）与 topics-full.jsonl（补全过字段的）。按 id 去重，优先用后者 */
const files = [path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'topics.jsonl'), path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'topics-full.jsonl')].filter((f) => fs.existsSync(f));
const byId = new Map();
for (const file of files) {
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const old = byId.get(row.id);
    if (!old || (!old.ownCategoryId && row.ownCategoryId)) byId.set(row.id, row);
  }
}
const rows = [...byId.values()];

/** 按章节分组；同一章节里同题干只留一条 */
const chapters = new Map();
const seenStem = new Set();
let dropped = { 缺题干: 0, 选项拆不出: 0, 缺答案: 0, 重复: 0 };
for (const r of rows) {
  const stem = String(r.title ?? '').trim();
  if (stem.length < 8) {
    dropped.缺题干++;
    continue;
  }
  const options = splitOptions(r.item);
  if (!options) {
    dropped.选项拆不出++;
    continue;
  }
  const answer = tidyAnswer(r.correctAnswer, r.answer);
  if (!answer || ![...answer].every((c) => options.some((o) => o.id === c))) {
    dropped.缺答案++;
    continue;
  }
  const key = stem.replace(/\s/g, '').slice(0, 60);
  if (seenStem.has(key)) {
    dropped.重复++;
    continue;
  }
  seenStem.add(key);

  const chapter = r.chapter || '未分章节';
  const catId = r.ownCategoryId ?? r.categoryId ?? r.chapterId;
  const bucket = chapters.get(catId) ?? { name: chapter, categoryId: catId, items: [] };
  bucket.items.push({
    id: `jx-${r.id}`,
    no: bucket.items.length + 1,
    type: options.length && String(r.type) === '2' ? 'multi' : answer.length > 1 ? 'multi' : 'single',
    subject: detectSubject(chapter),
    stem,
    options,
    answer,
    analysis: String(r.resolve ?? '').trim() || null,
    point: chapter,
    difficulty: r.modeDiff ?? null,
    incomplete: null,
    source: { url: `https://www.juexiaotime.com/exam-objective?categoryId=${catId}`, anchor: `${chapter} 第 ${bucket.items.length + 1} 题`, site: 'www.juexiaotime.com' },
  });
  chapters.set(catId, bucket);
}

const sections = [...chapters.values()]
  .filter((c) => c.items.length)
  .sort((a, b) => a.categoryId - b.categoryId)
  .map((c) => ({ heading: `${c.name}（章节 id ${c.categoryId}）`, type: null, subject: c.items[0].subject ?? null, questions: c.items }));

const total = sections.reduce((n, s) => n + s.questions.length, 0);
const data = {
  id: 'juexiao-objective',
  institutionId: 'juexiao',
  institution: '觉晓法考',
  series: '觉晓客观题题库（按章节，含机构解析）',
  year: 2026,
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
    url: 'https://www.juexiaotime.com/exam-objective',
    site: 'www.juexiaotime.com',
    title: '觉晓法考 Web 客观题练习（api.juexiaotime.com/studyNewApi/userTopic/listTopicListForPractice）',
    fetchedAt: new Date().toISOString().slice(0, 10),
    declaredBy: '登录态接口（README 里的 token + 前端内嵌签名私钥）',
  },
  usage:
    '题干、选项、答案、解析均照录觉晓题库接口原样，未改写、未补全；答案是觉晓给的，不是司法部答案。' +
    '只作题库语料，对外展示必须标出机构、章节和原文链接；没有经过人工复核前一律按待审处理。',
  note: `按章节扫 id 拉取，去重后 ${total} 题；丢弃：${JSON.stringify(dropped)}`,
  sections,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`觉晓客观题：${sections.length} 个章节、${total} 道题 -> ${path.relative(ROOT, OUT)}`);
console.log(`丢弃统计：${JSON.stringify(dropped)}`);
for (const s of sections.slice(0, 12)) console.log(`  ${s.heading} => ${s.questions.length} 题（${s.subject ?? '科目未定'}）`);
