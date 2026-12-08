/*
 * AI 追问的接口。密钥只在服务端用，不会发到浏览器。
 *   GET  /api/tutor  → 开没开通、用的哪个模型、每天能问几次
 *   POST /api/tutor  → 问一次，回答以纯文本流的形式边生成边返回
 * 模型能看到的材料按题号从服务端的题库里取（见 lib/tutor.ts），没审过的题在不开内部试用时问不到。
 */
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { deck } from '@/lib/deck';
import { buildTutorMessages, createSseParser, estimateCostYuan, sanitizeHistory, TUTOR_LIMITS } from '@/lib/tutor';
import type { Usage } from '@/lib/tutor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MODEL = process.env.TUTOR_MODEL || 'deepseek-flash';
const BASE = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const DAILY_LIMIT = Math.max(1, Number(process.env.TUTOR_DAILY_LIMIT) || 30);

/* 每人每天的次数：雏形期没有账号，按访问地址计，记在内存里，服务重启就清零。有账号以后改成按账号记到数据库 */
const counts = new Map<string, number>();
const today = (): string => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

function take(who: string): number | null {
  const day = today();
  for (const key of counts.keys()) if (!key.startsWith(day)) counts.delete(key);
  const key = `${day}|${who}`;
  const used = counts.get(key) ?? 0;
  if (used >= DAILY_LIMIT) return null;
  counts.set(key, used + 1);
  return DAILY_LIMIT - used - 1;
}
function giveBack(who: string): void {
  const key = `${today()}|${who}`;
  const used = counts.get(key) ?? 0;
  if (used > 0) counts.set(key, used - 1);
}

const fail = (status: number, code: string, message: string): Response =>
  Response.json({ error: code, message }, { status, headers: { 'Cache-Control': 'no-store' } });

/** 每次调用记一行：用量、估算的费用、问答原文（用来抽查回答质量）。写在 apps/web/var/，不进版本库 */
async function record(entry: Record<string, unknown>): Promise<void> {
  try {
    const dir = path.join(process.cwd(), 'var');
    await mkdir(dir, { recursive: true });
    await appendFile(path.join(dir, 'tutor-log.jsonl'), JSON.stringify(entry) + '\n', 'utf8');
  } catch (e) {
    console.error('[tutor] 记录用量失败', e);
  }
}

export function GET(): Response {
  return Response.json(
    {
      enabled: Boolean(process.env.DEEPSEEK_API_KEY) && deck.questions.length > 0,
      provider: 'DeepSeek',
      model: MODEL,
      /* 模型的备案号：核实后填到环境变量里，页面上会公示 */
      filing: process.env.TUTOR_MODEL_FILING || '',
      dailyLimit: DAILY_LIMIT,
      questionChars: TUTOR_LIMITS.questionChars,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return fail(503, 'not_configured', 'AI 追问还没开通：服务器上没有配置模型密钥。');

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, 'bad_request', '请求格式不对。');
  }

  const ask = typeof body.question === 'string' ? body.question.trim() : '';
  if (!ask) return fail(400, 'empty', '先写下你的问题。');
  if (ask.length > TUTOR_LIMITS.questionChars) return fail(400, 'too_long', `问题太长了，最多 ${TUTOR_LIMITS.questionChars} 个字。`);

  const question = deck.questions.find((q) => q.id === body.questionId);
  if (!question) return fail(404, 'no_question', '找不到这道题。');
  const selected = Array.isArray(body.selected)
    ? body.selected.filter((id): id is string => typeof id === 'string' && question.options.some((o) => o.id === id))
    : [];

  const who = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const remaining = take(who);
  if (remaining === null) return fail(429, 'daily_limit', `今天的追问次数用完了（每天 ${DAILY_LIMIT} 次），明天再来。`);

  const messages = buildTutorMessages(deck, question, selected, body.guessed === true, sanitizeHistory(body.history), ask);
  const started = Date.now();

  let upstream: Response;
  try {
    upstream = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      /* 追问关掉思考模式：默认是开的，开着会慢，输出和费用也多出几倍 */
      body: JSON.stringify({ model: MODEL, messages, stream: true, thinking: { type: 'disabled' }, max_tokens: TUTOR_LIMITS.maxTokens, temperature: 0.3 }),
      signal: request.signal,
    });
  } catch {
    giveBack(who);
    return fail(502, 'upstream', '连不上模型服务，稍后再试。');
  }
  if (!upstream.ok || !upstream.body) {
    giveBack(who);
    const detail = await upstream.text().catch(() => '');
    console.error('[tutor] 模型接口返回', upstream.status, detail.slice(0, 300));
    const message =
      upstream.status === 401 ? '模型密钥无效。' : upstream.status === 402 ? '模型账户余额不足。' : upstream.status === 429 ? '模型服务繁忙，稍后再试。' : '模型服务出错了，稍后再试。';
    return fail(502, 'upstream', message);
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const sse = createSseParser();
  let answer = '';
  let usage: Usage | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      void (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const out = sse.push(decoder.decode(value, { stream: true }));
            if (out.usage) usage = out.usage;
            if (out.text) {
              answer += out.text;
              controller.enqueue(encoder.encode(out.text));
            }
          }
          controller.close();
        } catch (e) {
          /* 考生点了停止或者关掉页面：不算出错 */
          try {
            controller.error(e);
          } catch {
            /* 流已经关了 */
          }
        } finally {
          const now = new Date();
          await record({
            at: now.toISOString(),
            who,
            questionId: question.id,
            kpId: question.primaryKpId,
            model: MODEL,
            ms: Date.now() - started,
            usage: usage ?? null,
            costYuan: usage ? estimateCostYuan(MODEL, usage, now) : null,
            question: ask,
            answer,
          });
        }
      })();
    },
    cancel() {
      void reader.cancel().catch(() => undefined);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'X-Tutor-Remaining': String(remaining),
    },
  });
}
