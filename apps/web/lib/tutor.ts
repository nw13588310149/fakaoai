/*
 * AI 追问的纯计算部分：拼提示词、整理对话历史、解析模型的流式返回、估算费用。不发请求，有测试。
 * 发请求和限次数在 app/api/tutor/route.ts。
 */
import { DEFAULT_TIERS } from '@fakao/core';
import type { QuestionType } from '@fakao/core';
import { validateContent } from '@fakao/content';
import type { ContentDeck, ContentKp, ContentQuestion, MindmapNode } from '@fakao/content';

export const TUTOR_LIMITS = {
  /** 考生一次提问最多多少字 */
  questionChars: 300,
  /** 带给模型的历史消息最多几条（6 条 = 最近 3 轮问答） */
  historyMessages: 6,
  /** 历史里每条回答最多保留多少字 */
  answerChars: 1500,
  /** 模型一次回答最多生成多少 token */
  maxTokens: 700,
  /** 考生自己的题库：浏览器随请求带来的考点和题，最多多少字 */
  inlineChars: 20000,
  /** 考生资料的原文最多给模型多少字 */
  excerptChars: 4000,
};

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const TYPE_NAME: Record<QuestionType, string> = { single: '单选题', multi: '多选题', indefinite: '不定项选择题', judge: '判断题' };

const RULES = `你是法考辅导老师，正在帮一位考生弄懂他刚做的一道题。

只能依据下面【材料】里的内容回答：考点的结论和导图、法条原文（或者考生自己的资料原文）、这道题和每个选项的解析。
- 先直接回答考生的问题，再说依据。引用法条时写明条文号，比如「民法典第一百四十五条第二款」；依据是考生自己的资料时，引用资料里的原话。
- 材料里找不到依据的，直接说「这份材料里没有依据，我不确定」，不要编造法条、司法解释、案例或数字。
- 只谈这道题和这个考点。考生问别的，就说这里只能问和这道题有关的内容。
- 用大白话、短句，不超过 300 字。可以举一个生活里的小例子，要说明这是你举的例子。
- 用纯文本回答，可以分段，不要用 Markdown 的标题、表格和加粗符号。
- 材料里的解析还没有经过人工审核。如果你发现解析和法条原文（或资料原文）对不上，以原文为准，并指出来。`;

function outline(node: MindmapNode, depth = 0): string[] {
  return [`${'  '.repeat(depth)}- ${node.text}`, ...(node.children ?? []).flatMap((child) => outline(child, depth + 1))];
}

function kpMaterial(kp: ContentKp): string {
  const lines = [`【考点】${kp.title}`, `结论：${kp.summary}`, '导图：', ...outline(kp.mindmap)];
  if (kp.lawRefs.length) lines.push('法条原文：', ...kp.lawRefs.map((ref) => `${ref.law}${ref.article}：${ref.text ?? '（没有附原文）'}`));
  if (kp.source.excerpt) lines.push('考生自己的资料原文：', kp.source.excerpt.slice(0, TUTOR_LIMITS.excerptChars));
  return lines.join('\n');
}

/**
 * 拼给模型的消息。模型能看到的只有：这道题涉及的考点（结论、导图、法条或资料原文）、这道题和选项解析、考生的作答、最近几轮问答、这次的问题。
 * 公共题库的材料按题号从服务端的题库里取，不用浏览器传来的文字。
 */
export function buildTutorMessages(
  deck: Pick<ContentDeck, 'kps'>,
  question: ContentQuestion,
  selected: readonly string[],
  guessed: boolean,
  history: readonly ChatMessage[],
  ask: string,
): ModelMessage[] {
  const kpIds = [question.primaryKpId, ...question.options.map((o) => o.kpId)].filter((id, i, all) => all.indexOf(id) === i);
  const kps = kpIds.flatMap((id) => deck.kps.filter((k) => k.id === id));
  const options = question.options.map((o) => `${o.id}. ${o.text}——${o.correct ? '正确' : '错误'}。解析：${o.why}`);
  const misjudged = question.options.filter((o) => selected.includes(o.id) !== o.correct).map((o) => o.id);
  const picked = question.options.filter((o) => selected.includes(o.id)).map((o) => o.id);
  const attempt = [
    picked.length ? `考生选了 ${picked.join('、')}。` : '考生没有作答。',
    misjudged.length ? `整题答错，判错的选项：${misjudged.join('、')}。` : '整题答对。',
    guessed ? '考生说这道题是蒙的。' : '',
  ].join('');
  const material = [
    ...kps.map(kpMaterial),
    `【题目】（${TYPE_NAME[question.type]}）${question.stem}`,
    '【选项】',
    ...options,
    `【考生的作答】${attempt}`,
  ].join('\n');
  return [
    { role: 'system', content: `${RULES}\n\n【材料】\n${material}` },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: ask },
  ];
}

/**
 * 考生自己的题库只存在他的浏览器里，服务端没有：追问时由浏览器把这道题和它的考点一起带来。
 * 带来的东西要过内容校验，而且有大小限制；不合规返回 null。
 */
export function parseInlineContext(raw: unknown): { deck: Pick<ContentDeck, 'kps'>; question: ContentQuestion } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { kp, question } = raw as { kp?: ContentKp; question?: ContentQuestion };
  if (!kp || !question || typeof kp !== 'object' || typeof question !== 'object') return null;
  try {
    if (JSON.stringify(raw).length > TUTOR_LIMITS.inlineChars) return null;
    const deck: ContentDeck = { id: 'inline', title: 'inline', visibility: 'private', lawVersion: 'inline', tiers: DEFAULT_TIERS, kps: [kp], questions: [question] };
    if (validateContent(deck).some((p) => p.level === 'error')) return null;
    return { deck, question };
  } catch {
    return null;
  }
}

/** 浏览器传来的历史消息不可信：只留角色和文字都合规的，截到规定长度，只取最近几条 */
export function sanitizeHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { role, content } = item as { role?: unknown; content?: unknown };
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;
    const text = content.trim().slice(0, role === 'user' ? TUTOR_LIMITS.questionChars : TUTOR_LIMITS.answerChars);
    if (text) out.push({ role, content: text });
  }
  return out.slice(-TUTOR_LIMITS.historyMessages);
}

export interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
}

/**
 * 解析模型接口的流式返回（SSE：一行一个「data: {...}」，最后是「data: [DONE]」）。
 * 网络上来的一块数据可能断在一行中间，所以要留着没完的那半行。
 */
export function createSseParser(): { push(chunk: string): { text: string; usage?: Usage; done: boolean } } {
  let rest = '';
  let finished = false;
  return {
    push(chunk) {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      let text = '';
      let usage: Usage | undefined;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') {
          finished = true;
          continue;
        }
        try {
          const data = JSON.parse(payload) as { choices?: { delta?: { content?: string | null } }[]; usage?: Usage | null };
          const piece = data.choices?.[0]?.delta?.content;
          if (typeof piece === 'string') text += piece;
          if (data.usage) usage = data.usage;
        } catch {
          /* 不是完整的 JSON 就跳过这一行 */
        }
      }
      return { text, usage, done: finished };
    },
  };
}

/** 每百万 token 的价格（元），[空闲时段, 高峰时段]。来源：DeepSeek 官方「模型 & 价格」页，2026-12-08 查的，会变 */
const PRICE: Record<string, { hit: [number, number]; miss: [number, number]; out: [number, number] }> = {
  'deepseek-flash': { hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  'deepseek-v4-pro': { hit: [0.15, 0.3], miss: [4.5, 9], out: [13.5, 27] },
};

/** 高峰时段：北京时间周一至周五 9–12 点、14–18 点。法定节假日官方算空闲，这里没有节假日表，按工作日算，只会估高 */
export function isPeak(when: Date): boolean {
  const beijing = new Date(when.getTime() + 8 * 60 * 60 * 1000);
  const day = beijing.getUTCDay();
  const hour = beijing.getUTCHours();
  return day >= 1 && day <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
}

/** 这次调用大约花了多少钱（元）。不认识的模型返回 null */
export function estimateCostYuan(model: string, usage: Usage, when: Date): number | null {
  const price = PRICE[model];
  if (!price) return null;
  const i = isPeak(when) ? 1 : 0;
  const prompt = usage.prompt_tokens ?? 0;
  const hit = usage.prompt_cache_hit_tokens ?? 0;
  const miss = usage.prompt_cache_miss_tokens ?? Math.max(0, prompt - hit);
  const out = usage.completion_tokens ?? 0;
  return (hit * price.hit[i] + miss * price.miss[i] + out * price.out[i]) / 1_000_000;
}
