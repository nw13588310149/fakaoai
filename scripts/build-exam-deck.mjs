// 把回忆版真题整理成一份题库：packages/content/decks/exam-recall.json。按用户 2026-12-08 的决定，真题文字进题库。
//
// 规矩（来自 docs/05-资料库交接说明.md 的硬规则）：
//   - 只收完整的题：没有标残缺、四个选项都有字、回忆版带答案。不补写、不润色题干和选项（源里的错字、多余的空格都照录），
//     只去掉题干最前面的来源标记：「·科目」和「【同上】」（源页面用它表示科目和上一题一样）。
//   - 回忆版的答案不是标准答案：让模型在看不到答案的情况下，对着法条原文（法条库里有的话）独立作答并逐项写解析；
//     它的答案和回忆版完全一致、而且它自己有把握的题才留下。不一致的先不收，记在报告里等人工确认。
//   - 全部标「待审 · AI 生成」，题目标明是哪一年的回忆版。没审过的内容只在内部试用时可见（publishable 会挡掉）。
//
// 考点怎么分：考频标注（data/freq/objective.json）里对上了条文的题，按「哪部法的第几条」归成一个考点；
//   没对上条文的，按「科目 + 考点名」归。每个考点调一次模型，做考点卡（结论、导图）和这几道题的解析。
//
// 用法：node scripts/build-exam-deck.mjs             已经做过的考点读缓存（.mygw/tasks/exam-deck-cache.json），只做没做过的
//      node scripts/build-exam-deck.mjs --fresh     全部重做（100 个考点约 7 元，高峰时段翻倍，要半小时左右）
//      node scripts/build-exam-deck.mjs --assemble  不调模型，只用缓存里做好的考点组装
// 密钥从 apps/web/.env.local 读（DEEPSEEK_API_KEY），不会打印出来。报告写在 .mygw/tasks/exam-deck-report.json（不进版本库）。
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_TIERS } from '../packages/core/src/index.ts';
import { validateContent } from '../packages/content/src/index.ts';

const ROOT = path.join(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.mygw', 'tasks', 'exam-deck-cache.json');
const REPORT = path.join(ROOT, '.mygw', 'tasks', 'exam-deck-report.json');
const OUT = path.join(ROOT, 'packages', 'content', 'decks', 'exam-recall.json');
const MODEL = process.env.EXAM_DECK_MODEL || 'deepseek-v4-pro';
const YEARS = [2024, 2025, 2026];
const CONCURRENCY = 8;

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
const laws = new Map(lawIndex.map((l) => [l.id, { ...l, byNo: new Map(readJson(`data/law/${l.id}.json`).articles.map((a) => [a.no, a])) }]));
const subjects = readJson('data/syllabus/2026.json').subjects.map((s) => s.subject);
const freq = readJson('data/freq/objective.json');
const tagOf = new Map(freq.items.map((i) => [`${i.year}|${i.s}|${i.no}`, i]));

/* ---------- 挑出完整的题，按考点分组 ---------- */
const cleanStem = (stem) =>
  stem
    .replace(/^[·\s]+[^\s]{1,6}\s+/, (m) => (m.trim().startsWith('·') ? '' : m))
    .replace(/^\s*【同上】\s*/, '')
    .trim();
const skipped = {};
const groups = new Map();
for (const year of YEARS) {
  readJson(`data/exams/${year}.json`).sections.forEach((section, s) => {
    for (const q of section.questions) {
      const why = q.incomplete
        ? '源里就残缺'
        : q.options.length !== 4
          ? '不是四个选项'
          : !/^[A-D]+$/.test(q.answer ?? '')
            ? '回忆版没给答案'
            : q.options.some((o) => o.text.replace(/[?？\s]/g, '').length < 2)
              ? '有选项是空的'
              : q.stem.trim().length < 12
                ? '题干太短'
                : '';
      if (why) {
        skipped[why] = (skipped[why] ?? 0) + 1;
        continue;
      }
      const tag = tagOf.get(`${year}|${s}|${q.no}`);
      if (!tag?.subject) {
        skipped['没有考频标注'] = (skipped['没有考频标注'] ?? 0) + 1;
        continue;
      }
      const key = tag.law && tag.articles.length ? `${tag.law}:${tag.articles[0]}` : `${tag.subject}:${tag.topic}`;
      const group = groups.get(key) ?? { key, subject: tag.subject, law: tag.law && tag.articles.length ? tag.law : null, articles: new Set(), topic: tag.topic, items: [] };
      for (const no of tag.law ? tag.articles : []) group.articles.add(no);
      group.items.push({ id: `ex-${year}-${s}-${q.no}`, year, stem: cleanStem(q.stem), options: q.options.map((o) => ({ id: o.id, text: o.text.trim() })), recalled: [...q.answer].sort().join('') });
      groups.set(key, group);
    }
  });
}
/* 一个考点的题太多时，模型一次写不完（试过：五六道题会超时）。超过 4 道的拆成几份，每份最多 3 道，各做一张考点卡 */
const MAX_PER_CARD = 4;
const groupList = [...groups.values()].flatMap((g) => {
  if (g.items.length <= MAX_PER_CARD) return [g];
  const parts = [];
  for (let i = 0; i < g.items.length; i += 3) parts.push({ ...g, key: `${g.key}#${parts.length + 1}`, items: g.items.slice(i, i + 3) });
  return parts;
});
console.log(`完整的题 ${groupList.reduce((n, g) => n + g.items.length, 0)} 道，分成 ${groupList.length} 个考点；没收的：${JSON.stringify(skipped)}`);

/* ---------- 调模型 ---------- */
const usage = { prompt: 0, completion: 0 };
/** count = 这个考点有几道题：题多了解析就长，输出额度跟着放大，不然返回会被截断 */
async function chat(messages, thinking, count) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages,
          stream: false,
          thinking: { type: thinking ? 'enabled' : 'disabled' },
          response_format: { type: 'json_object' },
          max_tokens: thinking ? 12000 + 1500 * count : 1800 + 900 * count,
          ...(thinking ? {} : { temperature: 0.2 }),
        }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!res.ok) throw new Error(`模型接口返回 ${res.status}`);
      const body = await res.json();
      usage.prompt += body.usage?.prompt_tokens ?? 0;
      usage.completion += body.usage?.completion_tokens ?? 0;
      return JSON.parse(body.choices[0].message.content);
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

const RULES = `你是法考命题组的老师，熟悉现行法律。下面是同一个考点的几道法考客观题（考生回忆版，没有答案），以及相关的法条原文（有的话）。做两件事，只输出 JSON。

一、给这个考点做一张卡片：
- title：考点名，不超过 14 个字。
- summary：一句话结论，不超过 80 个字，说人话，让考生读完就知道这类题怎么判断。
- mindmap：导图。根节点的 text 是考点名；下面 3 到 5 个子节点，每个子节点用一句话讲一个要点（不超过 40 个字）。

二、逐题作答并写解析：
- answer：按题意应该选的选项字母数组。单选题只有一个，多选题有两个以上。题干问「错误的是」「不正确的是」时，answer 是那些说法错误、按题意应该选的选项。
- options：四个选项每个都给 id、why（这个选项的说法对在哪、错在哪，不超过 80 个字；有法条依据时写明第几条）、node（这个选项考的是导图上的哪个要点，照抄那个子节点的 text）。
- sure：对答案有把握就写 true。题干残缺、条件不够、有争议，或者拿不准，就写 false，不要猜。

依据：给了法条原文的，以原文为准；没给的，按现行法律和法考的通说判断。不要编造条文号。

输出格式（只输出这个 JSON 对象）：
{"title":"……","summary":"……","mindmap":{"text":"……","children":[{"text":"……"}]},"questions":[{"no":1,"answer":["B"],"sure":true,"options":[{"id":"A","why":"……","node":"……"},{"id":"B","why":"……","node":"……"},{"id":"C","why":"……","node":"……"},{"id":"D","why":"……","node":"……"}]}]}`;

function articlesOf(group) {
  const law = group.law ? laws.get(group.law) : null;
  if (!law) return [];
  return [...group.articles]
    .sort((a, b) => a - b)
    .slice(0, 6)
    .flatMap((no) => (law.byNo.has(no) ? [{ law: law.short || law.title, ...law.byNo.get(no) }] : []));
}

function promptFor(group) {
  const arts = articlesOf(group);
  const lawBlock = arts.length ? `【法条原文】\n${arts.map((a) => `${a.law}${a.label}：${a.text}`).join('\n')}` : '【法条原文】（法条库里没有这个考点对应的条文，按现行法律和通说判断）';
  const body = group.items.map((q, i) => `第 ${i + 1} 题（${q.recalled.length > 1 ? '多选题，有两个以上该选' : '单选题'}）：${q.stem}\n${q.options.map((o) => `${o.id}. ${o.text}`).join('\n')}`).join('\n\n');
  return [
    { role: 'system', content: RULES },
    { role: 'user', content: `【科目】${group.subject}\n【考点（暂定名）】${group.topic}\n${lawBlock}\n\n${body}` },
  ];
}

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const squeeze = (s) => s.replace(/\s+/g, '');

/** 检查模型给的卡片和解析。返回整理好的考点（可能一道题都没留下）和每道题的去留 */
function parse(raw, group) {
  const title = clip(raw?.title, 20) || group.topic;
  const summary = clip(raw?.summary, 160);
  /* 导图的要点有时写成 {"text":"…"}，有时直接写成一句话；导图有时直接是一个数组：都认 */
  const rawChildren = Array.isArray(raw?.mindmap) ? raw.mindmap : Array.isArray(raw?.mindmap?.children) ? raw.mindmap.children : [];
  const children = rawChildren.map((c) => clip(typeof c === 'string' ? c : (c?.text ?? c?.title ?? c?.name), 60)).filter(Boolean).slice(0, 6);
  if (process.env.EXAM_DECK_DEBUG && (!summary || children.length < 2)) console.log(`  考点卡读不出来：${JSON.stringify(raw).slice(0, 300)}`);
  if (!summary || children.length < 2) return null;
  const mindmap = { id: 'root', text: clip(raw?.mindmap?.text, 30) || title, children: children.map((text, i) => ({ id: `n${i + 1}`, text })) };
  const nodeOf = (label) => {
    const want = squeeze(clip(label, 80));
    const hit = mindmap.children.find((n) => squeeze(n.text) === want) ?? mindmap.children.find((n) => want && (squeeze(n.text).includes(want) || want.includes(squeeze(n.text))));
    return hit ? hit.id : 'root';
  };
  const verdicts = group.items.map((q, i) => {
    const got = (Array.isArray(raw?.questions) ? raw.questions : []).find((x) => Number(x?.no) === i + 1);
    if (!got) return { q, keep: false, why: '模型没有答这道题' };
    /* 答案有时写成数组 ["A","C"]，有时写成字母串 "AC"：都认 */
    const letters = Array.isArray(got.answer) ? got.answer.join('') : String(got.answer ?? '');
    const answer = [...new Set([...letters.toUpperCase()].filter((x) => 'ABCD'.includes(x)))].sort().join('');
    const options = q.options.map((o) => {
      const mine = (Array.isArray(got.options) ? got.options : []).find((x) => String(x?.id).trim().toUpperCase() === o.id);
      return { id: o.id, text: o.text, correct: q.recalled.includes(o.id), nodeId: nodeOf(mine?.node), why: clip(mine?.why, 200) };
    });
    if (options.some((o) => !o.why)) return { q, keep: false, answer, why: '解析不全' };
    if (got.sure === false || got.sure === 'false') return { q, keep: false, answer, why: '模型说拿不准' };
    if (answer !== q.recalled) return { q, keep: false, answer, why: `答案不一致：回忆版 ${q.recalled}，模型 ${answer || '没给'}` };
    return { q, keep: true, answer, options };
  });
  return { title, summary, mindmap, verdicts };
}

const fresh = process.argv.includes('--fresh');
const cache = !fresh && fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const cacheKey = (g) => `${g.key}|${g.items.map((q) => q.id).join(',')}`;
let done = 0;
let cursor = 0;
let failed = 0;
async function worker() {
  for (;;) {
    const group = groupList[cursor++];
    if (!group) return;
    const key = cacheKey(group);
    if (!cache[key]) {
      try {
        let raw = await chat(promptFor(group), false, group.items.length);
        let parsed = parse(raw, group);
        let pass = 1;
        if (process.env.EXAM_DECK_DEBUG && (!parsed || parsed.verdicts.some((v) => !v.keep))) console.log(`  第一遍没全留下：${group.subject} ${group.topic} → ${parsed ? parsed.verdicts.map((v) => v.why ?? '留').join('；') : '考点卡不合格'}`);
        /* 第一遍有题没留下（答案不一致、拿不准）：打开思考模式再做一遍，还不一致就不收 */
        if (!parsed || parsed.verdicts.some((v) => !v.keep)) {
          const again = await chat(promptFor(group), true, group.items.length);
          const reparsed = parse(again, group);
          const kept = (p) => (p ? p.verdicts.filter((v) => v.keep).length : -1);
          if (kept(reparsed) >= kept(parsed)) {
            raw = again;
            parsed = reparsed;
            pass = 2;
          }
        }
        cache[key] = { raw, pass };
      } catch (e) {
        failed++;
        console.error(`  没做成：${group.subject} ${group.topic}（${e instanceof Error ? e.message : e}）`);
      }
    }
    done++;
    if (done % 5 === 0 || done === groupList.length) {
      fs.mkdirSync(path.dirname(CACHE), { recursive: true });
      fs.writeFileSync(CACHE, JSON.stringify(cache));
      console.log(`  ${done} / ${groupList.length}`);
    }
  }
}
/* --assemble：不调模型，只用缓存里已经做好的考点组装（没做的先不收） */
if (!process.argv.includes('--assemble')) await Promise.all(Array.from({ length: CONCURRENCY }, worker));

/* ---------- 组装题库 ---------- */
const review = () => ({ status: 'pending', aiGenerated: true });
const kps = [];
const questions = [];
const seenQuestions = new Set();
/* 拆开做的考点可能重名：第二个起加序号 */
const titleCount = new Map();
const uniqueTitle = (title) => {
  const n = (titleCount.get(title) ?? 0) + 1;
  titleCount.set(title, n);
  return n === 1 ? title : `${title}（${'一二三四五六七八九'[n - 1] ?? n}）`;
};
const report = { generatedAt: new Date().toISOString(), model: MODEL, kept: [], dropped: [] };
const ordered = groupList
  .map((group) => ({ group, parsed: cache[cacheKey(group)] ? parse(cache[cacheKey(group)].raw, group) : null }))
  .sort((a, b) => subjects.indexOf(a.group.subject) - subjects.indexOf(b.group.subject) || b.group.items.length - a.group.items.length);
for (const { group, parsed } of ordered) {
  if (!parsed) {
    for (const q of group.items) report.dropped.push({ id: q.id, subject: group.subject, why: '考点卡没做成' });
    continue;
  }
  for (const v of parsed.verdicts.filter((x) => !x.keep)) report.dropped.push({ id: v.q.id, subject: group.subject, why: v.why });
  /* 同一道题在两个来源里各出现了一次（年份、题干、选项都一样）：只留先遇到的那一道 */
  const keep = parsed.verdicts.filter((v) => {
    if (!v.keep) return false;
    const same = `${v.q.year}|${squeeze(v.q.stem)}|${v.q.options.map((o) => squeeze(o.text)).join('|')}`;
    if (seenQuestions.has(same)) {
      report.dropped.push({ id: v.q.id, subject: group.subject, why: '和已经收的题重复' });
      return false;
    }
    seenQuestions.add(same);
    return true;
  });
  if (!keep.length) continue;
  const id = `ex-k${kps.length + 1}`;
  const title = uniqueTitle(parsed.title);
  const arts = articlesOf(group);
  /* 档位：这个考点在三年样本里考了几道（连不完整的题也算）。三道以上必拿，两道常考，一道选学。样本小，只是暂定 */
  const seen = group.law ? Math.max(group.items.length, ...[...group.articles].map((no) => freq.byArticle[group.law]?.[no]?.count ?? 0)) : group.items.length;
  kps.push({
    id,
    tier: seen >= 3 ? 'must' : seen === 2 ? 'core' : 'opt',
    group: group.subject,
    title,
    summary: parsed.summary,
    mindmap: parsed.mindmap,
    lawRefs: arts.map((a) => ({ law: a.law, article: a.label, text: a.text })),
    source: { kind: arts.length ? 'statute' : 'exam' },
    review: review(),
  });
  for (const v of keep) {
    questions.push({
      id: v.q.id,
      type: v.q.recalled.length > 1 ? 'multi' : 'single',
      primaryKpId: id,
      stem: v.q.stem,
      options: v.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct, kpId: id, nodeId: o.nodeId, why: o.why })),
      origin: { kind: 'recall', year: v.q.year },
      review: { ...review(), note: '题干和选项来自考生回忆版，可能和原卷有出入；答案和回忆版给的一致；解析是 AI 写的，没有经过人工审核' },
    });
    report.kept.push({ id: v.q.id, subject: group.subject, kp: title, answer: v.q.recalled });
  }
}

const deck = {
  id: 'exam-recall',
  title: '近三年真题（回忆版）',
  visibility: 'public',
  lawVersion: '2024 到 2026 年考生回忆版；法条以资料库 data/law 的版本为准',
  notes: '法考真题官方不公布，这里的题干和选项来自公开流传的考生回忆版，可能和原卷有出入。只收了完整、而且模型独立作答和回忆版答案一致的题。考点卡和解析由 AI 写，没有经过人工审核。档位按样本里考到的次数暂定。',
  lawSources: lawIndex.map((l) => ({ law: l.short || l.title, version: l.version, url: l.source, fetchedAt: l.fetchedAt })),
  tiers: DEFAULT_TIERS,
  kps,
  questions,
};
const problems = validateContent(deck);
const errors = problems.filter((p) => p.level === 'error');
if (errors.length) {
  console.error('题库没过校验，没有写文件：');
  for (const p of errors.slice(0, 20)) console.error(`  ${p.where}：${p.message}`);
  process.exit(1);
}
fs.writeFileSync(OUT, JSON.stringify(deck, null, 1) + '\n');
fs.writeFileSync(REPORT, JSON.stringify(report, null, 1));
const bySubject = {};
for (const k of kps) bySubject[k.group] = (bySubject[k.group] ?? 0) + questions.filter((q) => q.primaryKpId === k.id).length;
const cost = (usage.prompt * 4.5 + usage.completion * 13.5) / 1_000_000;
console.log(`写到 packages/content/decks/exam-recall.json：${kps.length} 个考点，${questions.length} 道题（没做成的考点 ${failed} 个）`);
console.log(`没收的 ${report.dropped.length} 道：${JSON.stringify(report.dropped.reduce((m, d) => ((m[d.why.split('：')[0]] = (m[d.why.split('：')[0]] ?? 0) + 1), m), {}))}`);
console.log('各科题数：' + Object.entries(bySubject).map(([s, n]) => `${s} ${n}`).join('，'));
console.log(`校验：错误 0，提醒 ${problems.length} 条（多数是「这一档要求的题数不够」，引擎会按实际题数放行）`);
console.log(`这次用量：输入 ${usage.prompt} 输出 ${usage.completion} token，按空闲时段价约 ${cost.toFixed(2)} 元（高峰时段翻倍）`);
