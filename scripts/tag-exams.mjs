// 考频统计：给 data/exams/ 里的回忆版客观题逐题标出「考的是哪个学科、哪部法的哪几条、什么考点」，汇总成 data/freq/objective.json。
// 输出里只有「哪一年考了哪个考点」，不带题干和选项：题目文字不进产品，只当考频样本用。
//
// 做法（每道题调两次模型）：
//   1. 模型看题，给出学科、法律、它认为的条文号、考点名、几个关键词；
//   2. 脚本按条文号（连同前后相邻的条）和关键词，从 data/law/ 里取出候选条文的原文；
//      再让模型对着原文选「这道题直接考的是哪几条」，只认候选里的。选不出来就不记条文，只记学科和考点名。
// 所以条文归属是「模型标注 + 对照原文」，没有经过人工核对，可能有错；样本也不全（三年约 600 道客观题里的 241 道）。
//
// 用法：node scripts/tag-exams.mjs          已经标过的题读缓存（.mygw/tasks/freq-cache.json），只标新的
//      node scripts/tag-exams.mjs --fresh  全部重标
// 密钥从 apps/web/.env.local 读（DEEPSEEK_API_KEY），不会打印出来。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.mygw', 'tasks', 'freq-cache.json');
const OUT = path.join(ROOT, 'data', 'freq', 'objective.json');
const MODEL = process.env.FREQ_MODEL || 'deepseek-flash';
const YEARS = [2024, 2025, 2026];
const CONCURRENCY = 6;

function readEnv(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}
const env = { ...readEnv(path.join(ROOT, 'apps', 'web', '.env.local')), ...process.env };
const KEY = env.DEEPSEEK_API_KEY;
const BASE = (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
if (!KEY) {
  console.error('没有模型密钥：在 apps/web/.env.local 里配 DEEPSEEK_API_KEY。');
  process.exit(1);
}

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const lawIndex = readJson('data/law/index.json').laws;
const laws = new Map(lawIndex.map((l) => [l.id, { ...l, articles: readJson(`data/law/${l.id}.json`).articles }]));
const subjects = readJson('data/syllabus/2026.json').subjects.map((s) => s.subject);

async function chat(messages, maxTokens) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: MODEL, messages, stream: false, thinking: { type: 'disabled' }, response_format: { type: 'json_object' }, max_tokens: maxTokens, temperature: 0 }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`模型接口返回 ${res.status}`);
      const body = await res.json();
      usage.prompt += body.usage?.prompt_tokens ?? 0;
      usage.completion += body.usage?.completion_tokens ?? 0;
      return JSON.parse(body.choices[0].message.content);
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}
const usage = { prompt: 0, completion: 0 };

const LAW_LIST = lawIndex.map((l) => `${l.id}（${l.title}）`).join('；');
const STEP1 = `你是法考教研编辑。给你一道法考客观题（考生回忆版，可能不完整），判断它考的是什么。只输出 JSON。
- subject：从这些学科里选一个，照抄名字：${subjects.join('、')}。
- law：这道题最直接依据的法律，从下面的编号里选一个；都不是就写 "other"。${LAW_LIST}。
- articles：这部法律里最直接考到的条文号（阿拉伯数字，最多 3 个）。law 是 other 时给空数组。
- keywords：2 到 3 个能在条文原文里搜到的法律用语（每个 2 到 6 个字），比如「善意」「诉讼时效」。
- topic：考点名，不超过 12 个字，比如「善意取得」「正当防卫的限度」。
输出格式：{"subject":"…","law":"…","articles":[1],"keywords":["…"],"topic":"…"}`;
const STEP2 = `你是法考教研编辑。给你一道题和几条候选条文的原文。选出这道题直接考的条文：做对这道题必须用到的那几条，最多 3 条。只能从候选里选；候选里没有直接依据就给空数组，不要凑数。只输出 JSON：{"articles":[1]}`;

const clip = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const showQuestion = (heading, q) => `【来源小节】${heading}\n【题干】${q.stem}\n${q.options.map((o) => `${o.id}. ${o.text}`).join('\n')}`;

/** 候选条文：模型猜的条文号和它前后各一条，加上原文里命中关键词最多的几条 */
function candidates(law, guessed, keywords) {
  const byNo = new Map(law.articles.map((a) => [a.no, a]));
  const picked = new Map();
  for (const no of guessed) for (const n of [no - 1, no, no + 1]) if (byNo.has(n)) picked.set(n, byNo.get(n));
  const words = keywords.filter((w) => w.length >= 2);
  if (words.length) {
    const scored = law.articles
      .map((a) => ({ a, hits: words.filter((w) => a.text.includes(w)).length }))
      .filter((x) => x.hits > 0)
      .sort((x, y) => y.hits - x.hits || x.a.text.length - y.a.text.length)
      .slice(0, 6);
    for (const { a } of scored) picked.set(a.no, a);
  }
  return [...picked.values()].sort((a, b) => a.no - b.no).slice(0, 14);
}

async function tag(heading, q) {
  const first = await chat(
    [
      { role: 'system', content: STEP1 },
      { role: 'user', content: showQuestion(heading, q) },
    ],
    200,
  );
  const subject = subjects.includes(first.subject) ? first.subject : null;
  const topic = clip(first.topic, 16);
  const law = laws.get(first.law);
  const out = { subject, topic, law: law ? law.id : null, articles: [] };
  if (!law) return out;
  const guessed = (Array.isArray(first.articles) ? first.articles : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 3);
  const keywords = (Array.isArray(first.keywords) ? first.keywords : []).map((w) => clip(w, 8)).filter(Boolean).slice(0, 3);
  const pool = candidates(law, guessed, keywords);
  if (!pool.length) return out;
  const second = await chat(
    [
      { role: 'system', content: STEP2 },
      { role: 'user', content: `${showQuestion(heading, q)}\n\n【候选条文（${law.title}）】\n${pool.map((a) => `第 ${a.no} 条：${a.text}`).join('\n')}` },
    ],
    60,
  );
  const allowed = new Set(pool.map((a) => a.no));
  out.articles = [...new Set((Array.isArray(second.articles) ? second.articles : []).map(Number).filter((n) => allowed.has(n)))].sort((a, b) => a - b).slice(0, 3);
  return out;
}

/* ---------- 跑 ---------- */
const fresh = process.argv.includes('--fresh');
const cache = !fresh && fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const jobs = [];
for (const year of YEARS) {
  const exam = readJson(`data/exams/${year}.json`);
  exam.sections.forEach((section, s) => {
    for (const q of section.questions) {
      /* 连题干都没有的没法标 */
      if (!q.stem || q.stem.trim().length < 8) continue;
      /* 缓存按「年份 + 第几节 + 题号 + 题干开头」认题：资料重新解析后题变了就会重标 */
      jobs.push({ year, s, heading: section.heading, q, key: `${year}|${s}|${q.no}|${q.stem.slice(0, 24)}` });
    }
  });
}
console.log(`共 ${jobs.length} 道题，已有缓存 ${jobs.filter((j) => cache[j.key]).length} 道，模型 ${MODEL}`);

let done = 0;
let failed = 0;
let cursor = 0;
async function worker() {
  for (;;) {
    const job = jobs[cursor++];
    if (!job) return;
    if (!cache[job.key]) {
      try {
        cache[job.key] = await tag(job.heading, job.q);
      } catch (e) {
        failed++;
        console.error(`  没标成：${job.year} ${job.heading} 第 ${job.q.no} 题（${e instanceof Error ? e.message : e}）`);
      }
    }
    done++;
    if (done % 20 === 0) {
      fs.mkdirSync(path.dirname(CACHE), { recursive: true });
      fs.writeFileSync(CACHE, JSON.stringify(cache));
      console.log(`  ${done} / ${jobs.length}`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.mkdirSync(path.dirname(CACHE), { recursive: true });
fs.writeFileSync(CACHE, JSON.stringify(cache));

/* ---------- 汇总（不带题目文字） ---------- */
const items = [];
const sample = {};
const bySubject = {};
const byArticle = {};
for (const job of jobs) {
  const t = cache[job.key];
  sample[job.year] = (sample[job.year] ?? 0) + 1;
  if (!t) continue;
  /* s = data/exams/年份.json 里第几个小节（从 0 数），加上题号就能找回原题 */
  items.push({ year: job.year, s: job.s, section: job.heading, no: job.q.no, subject: t.subject, law: t.law, articles: t.articles, topic: t.topic });
  if (t.subject) {
    bySubject[t.subject] ??= {};
    bySubject[t.subject][job.year] = (bySubject[t.subject][job.year] ?? 0) + 1;
  }
  if (t.law) {
    for (const no of t.articles) {
      byArticle[t.law] ??= {};
      const slot = (byArticle[t.law][no] ??= { count: 0, years: [], topics: [] });
      slot.count++;
      if (!slot.years.includes(job.year)) slot.years.push(job.year);
      if (t.topic && !slot.topics.includes(t.topic) && slot.topics.length < 3) slot.topics.push(t.topic);
    }
  }
}
for (const law of Object.values(byArticle)) for (const slot of Object.values(law)) slot.years.sort((a, b) => a - b);

const result = {
  generatedAt: new Date().toISOString().slice(0, 10),
  model: MODEL,
  note: '根据考生回忆版统计（法考真题官方不公布）。样本只有三年约 600 道客观题里的一部分，各科覆盖不均：只能看出「考过」，不能推断「没考过」。学科、条文和考点名由模型标注，条文对照过法条原文但没有经过人工核对，可能有错。这里不含题目文字。',
  sourceTier: 'D',
  sample,
  tagged: items.length,
  withArticles: items.filter((i) => i.articles.length).length,
  bySubject,
  byArticle,
  items,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n');
const cost = (usage.prompt * 1 + usage.completion * 4) / 1_000_000;
console.log(`标了 ${items.length} / ${jobs.length} 道（没标成 ${failed}），其中 ${result.withArticles} 道对上了条文。写到 data/freq/objective.json`);
console.log(`这次用量：输入 ${usage.prompt} 输出 ${usage.completion} token，按空闲时段价约 ${cost.toFixed(3)} 元（高峰时段翻倍）`);
console.log('各科：' + Object.entries(bySubject).map(([s, y]) => `${s} ${Object.values(y).reduce((a, b) => a + b, 0)}`).join('，'));
