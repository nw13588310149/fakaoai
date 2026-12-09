/*
 * 自带资料的服务端部分：给模型的提示词，和对模型输出的检查。不发请求，有测试。
 * 三道闸门：
 *   1. 考点对应的原文是服务端按模型给的起止句从资料里切出来的，不用模型复述的文字；
 *   2. 每个选项要给出原文里的一句话做依据，在原文里找不到的，整道题丢掉；
 *   3. 换一个模型只看原文把题重做一遍，答案和出题时不一样的，丢掉；
 *   4. 审稿：带着答案和解析，让模型按资料原文和现行法律挑错（答案不对、解析不成立、题干有歧义），挑出来的丢掉。
 * 第 4 道是真实试验以后加的：只靠前三道，资料很短时模型会自己发挥，出过「受胁迫的合同无效」这样的错题。
 */
import type { QuestionType } from '@fakao/core';
import type { ContentQuestion, Difficulty, MindmapNode } from '@fakao/content';
import { INGEST_LIMITS } from './ingest-shared.ts';
import type { GeneratedKp, GeneratedOption, GeneratedQuestion, OutlineItem } from './ingest-shared.ts';
import type { ModelMessage } from './tutor.ts';

/* ---------- 在原文里找一句话 ---------- */

interface Source {
  text: string;
  /** 去掉空白、统一了引号写法的原文 */
  squeezed: string;
  /** squeezed 的第 i 个字在原文里的位置 */
  map: number[];
}

const QUOTES: Record<string, string> = { '“': '"', '”': '"', '‘': "'", '’': "'", '＂': '"' };
/* 模型照抄原文时常丢掉换行和空格，也常把弯引号换成直引号：比对时忽略这两样，其余一个字不能差 */
const squeeze = (text: string): string => [...text].filter((ch) => !/\s/.test(ch)).map((ch) => QUOTES[ch] ?? ch).join('');

export function indexSource(text: string): Source {
  const map: number[] = [];
  let squeezed = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) continue;
    squeezed += QUOTES[ch] ?? ch;
    map.push(i);
  }
  return { text, squeezed, map };
}

/** 在原文里找一句话。from = 从原文的哪个位置往后找。返回它在原文里的起止位置，找不到返回 null */
export function locate(src: Source, piece: string, from = 0): { start: number; end: number } | null {
  const target = squeeze(piece);
  if (!target) return null;
  let lo = 0;
  while (lo < src.map.length && src.map[lo] < from) lo++;
  const at = src.squeezed.indexOf(target, lo);
  if (at < 0) return null;
  return { start: src.map[at], end: src.map[at + target.length - 1] + 1 };
}

/* ---------- 第一步：把资料切成考点 ---------- */

export function outlineMessages(text: string): ModelMessage[] {
  const rules = `你是法考教研编辑。任务：把考生给的一份学习资料切成若干个「考点」。输出 JSON。

规则：
- 一个考点是资料里连续的一段，讲清楚一个可以单独出题的规则或制度。目录、前言、广告、作者介绍不算考点。
- 相邻的几条如果讲的是同一个制度（比如几种可以撤销的情形、同一个期限的起算和例外），合成一个考点，不要一条一个。一个考点对应的原文一般在 150 到 1500 字之间。
- 每个考点给三样：title（考点名，不超过 20 个字）；start（这一段开头的一句话）；end（这一段结尾的一句话）。
- start 和 end 必须从资料里逐字照抄，各 12 到 40 个字，不要改动任何一个字和标点，不要加省略号。
- 考点之间不要重叠，按资料里出现的顺序排列。最多 ${INGEST_LIMITS.maxKps} 个；资料很短时可以只有 1 个。
- 只用资料里的内容，不要补充资料以外的知识。

输出格式（只输出这个 JSON 对象）：
{"kps":[{"title":"……","start":"……","end":"……"}]}`;
  return [
    { role: 'system', content: rules },
    { role: 'user', content: `资料：\n<<<\n${text}\n>>>` },
  ];
}

/** 按模型给的起止句，从资料里把每个考点对应的原文切出来。起始句在资料里找不到的考点丢掉 */
export function parseOutline(raw: unknown, text: string): OutlineItem[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { kps?: unknown }).kps) ? (raw as { kps: unknown[] }).kps : [];
  const src = indexSource(text);
  const found: { title: string; start: number; endHint: string }[] = [];
  let cursor = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { title, start, end } = item as { title?: unknown; start?: unknown; end?: unknown };
    if (typeof title !== 'string' || !title.trim() || typeof start !== 'string') continue;
    /* 整句找不到时退一步，只按开头 12 个字找：模型偶尔会在句尾改一个标点 */
    const head = locate(src, start, cursor) ?? locate(src, squeeze(start).slice(0, 12), cursor);
    if (!head) continue;
    found.push({ title: title.trim().slice(0, 30), start: head.start, endHint: typeof end === 'string' ? end : '' });
    cursor = head.start + 1;
  }
  const items: OutlineItem[] = [];
  found.forEach((f, i) => {
    const nextStart = i + 1 < found.length ? found[i + 1].start : text.length;
    const tail = f.endHint ? locate(src, f.endHint, f.start) : null;
    const end = Math.min(tail && tail.end <= nextStart ? tail.end : nextStart, f.start + INGEST_LIMITS.sectionChars);
    const section = text.slice(f.start, end).trim();
    if (section.length >= INGEST_LIMITS.minSectionChars) items.push({ title: f.title, section });
  });
  return items.slice(0, INGEST_LIMITS.maxKps);
}

/* ---------- 第二步：给一个考点做卡片和题 ---------- */

/** 给出题的模型看的真题范例：只有题干和选项，不带答案，让它学出题方式，不学内容 */
export interface StyleSample {
  type: QuestionType;
  stem: string;
  options: string[];
}

/** 从真题里挑范例：一道单选、一道多选，都是有当事人、四个选项、长短和真题相当的案例题；按题号排序后取第一道，每次一样 */
export function pickStyleSamples(questions: readonly ContentQuestion[]): StyleSample[] {
  const pool = questions
    .filter((q) => (q.type === 'single' || q.type === 'multi') && q.stem.length >= 70 && q.stem.length <= 220 && /[甲乙丙]/.test(q.stem) && q.options.length === 4)
    .sort((a, b) => a.id.localeCompare(b.id));
  return (['single', 'multi'] as const).flatMap((type) => {
    const q = pool.find((item) => item.type === type);
    return q ? [{ type, stem: q.stem, options: q.options.map((o) => o.text) }] : [];
  });
}

export function kpMessages(title: string, section: string, samples: readonly StyleSample[] = []): ModelMessage[] {
  const examples = samples.length
    ? `\n\n下面是几道法考客观题真题（考生回忆版），只学它们的出题方式：案情怎么写、信息有多密、选项有多迷惑。不要用它们的内容、法律和结论，不要出同样案情的题：\n${samples
        .map((s, i) => `范例 ${i + 1}（${s.type === 'multi' ? '多选' : '单选'}）：${s.stem}\n${s.options.map((o, n) => `${LETTERS[n]}. ${o}`).join('\n')}`)
        .join('\n\n')}`
    : '';
  const rules = `你是法考命题老师。根据考生给的一段资料，做一张考点卡和几道选择题。只能用这段资料里的内容，不能补充资料以外的法条、案例和结论。输出 JSON。

考点卡：
- summary：一句话结论，不超过 80 个字，说人话。
- mindmap：导图，是一棵树。根节点的 text 是考点名；下面 3 到 6 个子节点，每个子节点用一句话讲一个要点（不超过 40 个字），必要时可以再分一层。每个节点只有 text 和 children 两个字段。

选择题（3 道：至少 1 道 single 单选、至少 1 道 multi 多选，第 3 道单选多选都行；资料不到 150 字时只出 single 和 multi 各一道。法考客观题没有判断题，不要出判断题）：
- 难度对标法考客观题真题，不要出看一眼题干就能答的题：
  · 题干写成一个具体的案情：有当事人（甲、乙、丙或某公司），按时间顺序交代两到四个在法律上有意义的事实，60 到 220 个字。可以有一两个看着相关、其实不影响结论的细节。
  · 考生要先从案情里认定事实，再套用资料里的规则才答得出来。不要直接问「下列关于……的说法正确的是」然后在选项里复述规则原话，题干里也不要把规则说出来。
  · 至少有一道题要把资料里的两处规定合起来才能判断（比如一般规则加例外，或者构成要件加法律后果）。
  · 选项写成对这个案情的判断（「乙可以请求……」「该合同有效」「甲应当承担……」），短而明确。
  · 正确选项不要明显比别的长；不要用「一律」「绝对」「任何情况下」这类一看就错的说法暴露答案。
- 一道题只考这一个考点。
- single：4 个选项，恰好 1 个正确。multi：4 个选项，2 到 4 个正确。
- 每个选项都要有：text；correct（true 或 false）；node（这个选项考的是导图上的哪个节点，照抄那个节点的 text）；why（为什么对或为什么错，先说案情里的哪个事实，再说适用资料里的哪条规则，不超过 100 个字）；quote（资料里支持这个判断的原话，逐字照抄 10 到 60 个字，不要改动任何一个字）。
- 错误选项要像真的，而且必须和资料里的某句原话直接矛盾：把规则里的一个关键要素（主体、期限、条件、效力、后果）改掉，放到案情里看也说得通，不要一眼就能排除。
- 资料里没有写到的内容，不管它在法律上对不对，都不要写成选项，也不要拿来出题。why 里不要出现「资料没有提到」「不能推断」这样的理由。
- 题干和解析里不要用资料以外的规则（资料没写的年龄界限、期限、例外）。涉及期限的题，日期要让结论没有争议：明显超过，或者明显没超过。
- quote 必须是能直接支持这个选项判断的那句原话：正确选项引它的依据，错误选项引被它改掉的那句。

输出格式（只输出这个 JSON 对象）：
{"summary":"……","mindmap":{"text":"……","children":[{"text":"……"},{"text":"……","children":[{"text":"……"}]}]},"questions":[{"type":"single","stem":"……","options":[{"text":"……","correct":true,"node":"……","why":"……","quote":"……"}]}]}`;
  return [
    { role: 'system', content: rules + examples },
    { role: 'user', content: `考点名：${title}\n资料：\n<<<\n${section}\n>>>` },
  ];
}

const TYPES: QuestionType[] = ['single', 'multi', 'indefinite', 'judge'];
/* 解析里写「资料没提到所以错」：这种选项在法律上可能恰恰是对的（真实试验里出现过），整道题不要 */
const NOT_IN_SOURCE = /(?:资料|法条|条文|原文)[里中]?[并也]?(?:未|没有?)(?:明确)?(?:提及|提到|规定|要求|涉及|说明|写)|(?:不能|无法)(?:据此)?(?:推断|判断|得出)/;
const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function buildMindmap(raw: unknown, title: string): MindmapNode | null {
  let counter = 0;
  const walk = (node: unknown, depth: number): MindmapNode | null => {
    if (!node || typeof node !== 'object') return null;
    const { text, children } = node as { text?: unknown; children?: unknown };
    const label = depth === 0 ? clip(text, 60) || title : clip(text, 80);
    if (!label) return null;
    const id = depth === 0 ? 'root' : `n${++counter}`;
    const kids = depth < 3 && Array.isArray(children) ? children.slice(0, 8).flatMap((child) => walk(child, depth + 1) ?? []) : [];
    return kids.length ? { id, text: label, children: kids } : { id, text: label };
  };
  const root = walk(raw, 0);
  return root && (root.children?.length ?? 0) >= 2 ? root : null;
}

function flat(node: MindmapNode, out: MindmapNode[] = []): MindmapNode[] {
  out.push(node);
  for (const child of node.children ?? []) flat(child, out);
  return out;
}

/** 选项说它考的是哪个节点（写的是节点的文字）：先找文字完全一样的，再找互相包含的，都没有就挂在根节点上 */
function matchNode(nodes: MindmapNode[], label: string): string {
  const want = squeeze(label);
  if (want) {
    const exact = nodes.find((n) => n.id !== 'root' && squeeze(n.text) === want);
    if (exact) return exact.id;
    const near = nodes.find((n) => n.id !== 'root' && (squeeze(n.text).includes(want) || want.includes(squeeze(n.text))));
    if (near) return near.id;
  }
  return 'root';
}

/**
 * 检查模型给的考点卡和题。卡片不合格（没有结论、导图不成树）整个考点不要；
 * 题目逐道查：格式不合规的计入 invalid，有选项在原文里找不到依据的计入 unsupported，都丢掉。
 */
export function parseKp(raw: unknown, title: string, section: string): { kp: GeneratedKp | null; invalid: number; unsupported: number } {
  const data = (raw && typeof raw === 'object' ? raw : {}) as { summary?: unknown; mindmap?: unknown; questions?: unknown };
  const summary = clip(data.summary, 200);
  const mindmap = buildMindmap(data.mindmap, title);
  if (!summary || !mindmap) return { kp: null, invalid: 0, unsupported: 0 };

  const nodes = flat(mindmap);
  const src = indexSource(section);
  const questions: GeneratedQuestion[] = [];
  let invalid = 0;
  let unsupported = 0;

  for (const item of Array.isArray(data.questions) ? data.questions : []) {
    const q = (item && typeof item === 'object' ? item : {}) as { type?: unknown; stem?: unknown; options?: unknown };
    const type = TYPES.find((t) => t === q.type);
    const stem = clip(q.stem, 400);
    const rawOptions = Array.isArray(q.options) ? q.options : [];
    if (!type || !stem) {
      invalid++;
      continue;
    }
    let broken = false;
    let noSupport = false;
    const options: GeneratedOption[] = [];
    for (const entry of rawOptions) {
      const o = (entry && typeof entry === 'object' ? entry : {}) as { text?: unknown; correct?: unknown; node?: unknown; why?: unknown; quote?: unknown };
      const text = clip(o.text, 200);
      const why = clip(o.why, 300);
      if (!text || !why || typeof o.correct !== 'boolean') {
        broken = true;
        break;
      }
      const quote = clip(o.quote, 200);
      if (squeeze(quote).length < 6 || !locate(src, quote) || NOT_IN_SOURCE.test(why)) noSupport = true;
      options.push({ text, correct: o.correct, nodeId: matchNode(nodes, clip(o.node, 100)), why });
    }
    const right = options.filter((o) => o.correct).length;
    const texts = new Set(options.map((o) => o.text));
    if (broken || texts.size !== options.length) {
      invalid++;
      continue;
    }
    const shapeOk =
      type === 'judge'
        ? options.length === 2 && right === 1 && texts.has('正确') && texts.has('错误')
        : options.length >= 3 && options.length <= 5 && (type === 'single' ? right === 1 : type === 'multi' ? right >= 2 : right >= 1);
    if (!shapeOk) {
      invalid++;
      continue;
    }
    if (noSupport) {
      unsupported++;
      continue;
    }
    questions.push({ type, stem, options });
  }
  return { kp: { title, summary, mindmap, excerpt: section, questions }, invalid, unsupported };
}

/* ---------- 第三步：换一个模型只看原文把题重做一遍 ---------- */

const LETTERS = 'ABCDEFGH';

export function verifyMessages(section: string, questions: readonly GeneratedQuestion[]): ModelMessage[] {
  const rules = `你是法考考生。只根据给你的资料做题，不要用资料以外的知识。每道题选出所有正确的选项。
如果某道题里有选项的对错在资料里找不到依据（只凭资料判断不了），或者题干有歧义、答案有争议，把这道题的题号写进 unsure。输出 JSON。

输出格式（只输出这个 JSON 对象；answers 按题目顺序，每道题是一个字母数组；unsure 是题号数组，没有就给空数组）：
{"answers":[["A"],["A","C"],["B"]],"unsure":[2]}`;
  const body = questions
    .map((q, i) => `第 ${i + 1} 题（${q.type === 'single' ? '单选' : q.type === 'judge' ? '判断' : '可能有多个正确选项'}）：${q.stem}\n${q.options.map((o, n) => `${LETTERS[n]}. ${o.text}`).join('\n')}`)
    .join('\n\n');
  return [
    { role: 'system', content: rules },
    { role: 'user', content: `资料：\n<<<\n${section}\n>>>\n\n${body}` },
  ];
}

/** 只留下「另一个模型做出来的答案和出题时的答案完全一样，而且它不觉得这道题判断不了或有争议」的题 */
export function applyVerification(questions: readonly GeneratedQuestion[], raw: unknown): { kept: GeneratedQuestion[]; disagreed: number } {
  const answers = raw && typeof raw === 'object' && Array.isArray((raw as { answers?: unknown }).answers) ? (raw as { answers: unknown[] }).answers : [];
  const unsure = new Set(raw && typeof raw === 'object' && Array.isArray((raw as { unsure?: unknown }).unsure) ? (raw as { unsure: unknown[] }).unsure.map(Number) : []);
  const kept: GeneratedQuestion[] = [];
  questions.forEach((q, i) => {
    const expected = q.options.flatMap((o, n) => (o.correct ? [LETTERS[n]] : [])).join('');
    const given = Array.isArray(answers[i]) ? (answers[i] as unknown[]).filter((x): x is string => typeof x === 'string').map((x) => x.trim().toUpperCase().slice(0, 1)) : [];
    const got = [...new Set(given)].sort().join('');
    if (got && got === expected && !unsure.has(i + 1)) kept.push(q);
  });
  return { kept, disagreed: questions.length - kept.length };
}

/* ---------- 第四步：审稿，带着答案和解析挑错 ---------- */

export function auditMessages(section: string, questions: readonly GeneratedQuestion[]): ModelMessage[] {
  const rules = `你是法考命题组的审稿人，熟悉现行法律。下面是根据一段资料出的选择题，带着答案和解析。逐题审核，只要有下面任何一个问题，就把这道题写进 reject：
- 答案不对：按资料原文，或者按现行法律，标为正确的选项其实不对，或者标为错误的选项其实是对的；
- 解析不成立：理由和资料原文对不上，或者靠资料里没有的规则才能得出结论，或者把「资料没提到」当成选项错误的理由；
- 题干有歧义、条件不够，或者日期、数字让结论有争议；
- 判断题的题干不是一个可以判断对错的陈述句。
宁可错杀：拿不准就写进 reject。

另外，对照法考客观题真题给每道题打难度，按题目顺序写进 levels（每道题都要打，包括写进 reject 的）：
- 1：比真题简单，看一眼题干或者只要记得一条规则的原话就能答；
- 2：和真题相当，要从案情里认定事实，再套用规则才能答；
- 3：比一般真题难，要把几处规定合起来判断，或者案情里有容易认错的事实。

只输出 JSON。no 是题号，reason 用一句话说问题在哪；都没问题就给空数组：
{"reject":[{"no":2,"reason":"……"}],"levels":[2,1,3]}`;
  const body = questions
    .map((q, i) => `第 ${i + 1} 题（${q.type === 'single' ? '单选' : q.type === 'judge' ? '判断' : '多选'}）：${q.stem}\n${q.options.map((o, n) => `${LETTERS[n]}. ${o.text}【${o.correct ? '正确' : '错误'}】解析：${o.why}`).join('\n')}`)
    .join('\n\n');
  return [
    { role: 'system', content: rules },
    { role: 'user', content: `资料：\n<<<\n${section}\n>>>\n\n${body}` },
  ];
}

/**
 * 去掉审稿挑出来的题，并把审稿打的难度（1 到 3，对照真题）记到留下的题上；没打或打得不对的题不记，界面上改用估算。
 * 审稿的返回看不懂（没有 reject 列表）时一道都不留：没审过的不放行。
 */
export function applyAudit(questions: readonly GeneratedQuestion[], raw: unknown): { kept: GeneratedQuestion[]; rejected: number } {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { reject?: unknown }).reject) ? (raw as { reject: unknown[] }).reject : null;
  if (!list) return { kept: [], rejected: questions.length };
  const bad = new Set(list.map((item) => Number(item && typeof item === 'object' ? (item as { no?: unknown }).no : item)));
  const levels = Array.isArray((raw as { levels?: unknown }).levels) ? (raw as { levels: unknown[] }).levels : [];
  const kept = questions.flatMap((q, i) => {
    if (bad.has(i + 1)) return [];
    const level = Number(levels[i]);
    return [level === 1 || level === 2 || level === 3 ? { ...q, difficulty: level as Difficulty } : q];
  });
  return { kept, rejected: questions.length - kept.length };
}
