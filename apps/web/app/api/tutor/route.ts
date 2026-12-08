/*
 * AI 追问的接口。密钥只在服务端用，不会发到浏览器。
 *   GET  /api/tutor  → 开没开通、用的哪个模型、问一次扣几个问答点、我还剩多少点
 *   POST /api/tutor  → 问一次（要登录，要有问答点），回答以纯文本流的形式边生成边返回
 * 计费：发给模型之前先扣点，模型没连上或报错就退回；已经开始回答以后不退。点数规则在 lib/billing.ts。
 * 公共题库：模型能看到的材料按题号从服务端的题库里取，没审过的题在不开内部试用时问不到。
 * 考生自己的题库：服务端没有，由浏览器把这道题和它的考点带来（context），过校验后才用。
 */
import { userById, userOf } from '@/lib/auth';
import { changePoints, getConfig } from '@/lib/billing';
import { findQuestion } from '@/lib/decks';
import { createDailyLimiter, fail, MODEL_BASE, needLogin, record, TUTOR_MODEL, upstreamMessage } from '@/lib/server';
import { buildTutorMessages, createSseParser, estimateCostYuan, parseInlineContext, sanitizeHistory, TUTOR_LIMITS } from '@/lib/tutor';
import type { Usage } from '@/lib/tutor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/* 问答点才是正经的限制；这个每天的上限只用来挡脚本乱刷，按账号算 */
const limiter = createDailyLimiter(Math.max(1, Number(process.env.TUTOR_DAILY_LIMIT) || 500));

export function GET(request: Request): Response {
  const me = userOf(request);
  return Response.json(
    {
      enabled: Boolean(process.env.DEEPSEEK_API_KEY),
      provider: 'DeepSeek',
      model: TUTOR_MODEL,
      /* 模型的备案号：核实后填到环境变量里，页面上会公示 */
      filing: process.env.TUTOR_MODEL_FILING || '',
      dailyLimit: limiter.max,
      /* 问一次扣几个问答点，和我还剩多少（没登录是 null） */
      askCost: getConfig().askCost,
      points: me ? (userById(me.user.id)?.points ?? 0) : null,
      questionChars: TUTOR_LIMITS.questionChars,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const me = userOf(request);
  if (!me) return needLogin();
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

  const inline = body.context === undefined ? null : parseInlineContext(body.context);
  if (body.context !== undefined && !inline) return fail(400, 'bad_context', '这道题的内容不完整，没法追问。');
  const material = inline ?? findQuestion(body.deckId, body.questionId);
  if (!material) return fail(404, 'no_question', '找不到这道题。');
  const question = material.question;
  const selected = Array.isArray(body.selected)
    ? body.selected.filter((id): id is string => typeof id === 'string' && question.options.some((o) => o.id === id))
    : [];

  const who = me.user.id;
  if (limiter.take(who) === null) return fail(429, 'daily_limit', `今天问得太多了（每天最多 ${limiter.max} 次），明天再来。`);
  const cost = getConfig().askCost;
  const left = changePoints(who, -cost, 'ask', question.id, who, Date.now());
  if (left === null) {
    limiter.giveBack(who);
    return fail(402, 'no_points', `问答点不够了（问一次要 ${cost} 点）。可以去「套餐与问答点」里购买。`);
  }
  /* 没问成（模型没连上、报错）：把扣的点和当天的次数都退回去 */
  const refund = (): void => {
    limiter.giveBack(who);
    if (cost > 0) changePoints(who, cost, 'refund', question.id, who, Date.now());
  };

  const messages = buildTutorMessages(material.deck, question, selected, body.guessed === true, sanitizeHistory(body.history), ask);
  const started = Date.now();

  let upstream: Response;
  try {
    upstream = await fetch(`${MODEL_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      /* 追问关掉思考模式：默认是开的，开着会慢，输出和费用也多出几倍 */
      body: JSON.stringify({ model: TUTOR_MODEL, messages, stream: true, thinking: { type: 'disabled' }, max_tokens: TUTOR_LIMITS.maxTokens, temperature: 0.3 }),
      signal: request.signal,
    });
  } catch {
    refund();
    return fail(502, 'upstream', '连不上模型服务，稍后再试。');
  }
  if (!upstream.ok || !upstream.body) {
    refund();
    const detail = await upstream.text().catch(() => '');
    console.error('[tutor] 模型接口返回', upstream.status, detail.slice(0, 300));
    return fail(502, 'upstream', upstreamMessage(upstream.status));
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
          await record('tutor-log.jsonl', {
            at: now.toISOString(),
            who,
            deck: inline ? 'private' : 'id' in material.deck ? material.deck.id : '',
            questionId: question.id,
            kpId: question.primaryKpId,
            model: TUTOR_MODEL,
            ms: Date.now() - started,
            usage: usage ?? null,
            costYuan: usage ? estimateCostYuan(TUTOR_MODEL, usage, now) : null,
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
      /* 扣完这次以后还剩多少问答点 */
      'X-Tutor-Points': String(left),
    },
  });
}
