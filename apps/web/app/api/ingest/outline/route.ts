/*
 * 自带资料第 1 步：把资料切成考点。模型只给每个考点的名字和起止句，原文由服务端从资料里切。
 * 资料只发给模型处理，服务端不保存；日志里只记字数和用量。
 */
import { userOf } from '@/lib/auth';
import { outlineMessages, parseOutline } from '@/lib/ingest';
import { INGEST_LIMITS } from '@/lib/ingest-shared';
import { chatJson, createDailyLimiter, fail, INGEST_MODEL, needLogin, record, whoOf } from '@/lib/server';
import { estimateCostYuan } from '@/lib/tutor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const limiter = createDailyLimiter(Math.max(1, Number(process.env.INGEST_DAILY_OUTLINES) || 20));

export async function POST(request: Request): Promise<Response> {
  if (!userOf(request)) return needLogin();
  let text = '';
  try {
    const body = (await request.json()) as { text?: unknown };
    if (typeof body.text === 'string') text = body.text.trim();
  } catch {
    return fail(400, 'bad_request', '请求格式不对。');
  }
  if (text.length < INGEST_LIMITS.minTextChars) return fail(400, 'too_short', `资料太短了，至少要 ${INGEST_LIMITS.minTextChars} 个字。`);
  if (text.length > INGEST_LIMITS.textChars) return fail(413, 'too_long', `资料太长了，一次最多 ${INGEST_LIMITS.textChars} 个字。可以分几次导入。`);

  const who = whoOf(request);
  if (limiter.take(who) === null) return fail(429, 'daily_limit', `今天导入的次数用完了（每天 ${limiter.max} 次），明天再来。`);

  const started = Date.now();
  const result = await chatJson({ model: INGEST_MODEL, messages: outlineMessages(text), maxTokens: 2000, signal: request.signal });
  if (!result.ok) {
    limiter.giveBack(who);
    return fail(result.status, 'model', result.message);
  }
  const items = parseOutline(result.data, text);
  const now = new Date();
  await record('ingest-log.jsonl', {
    at: now.toISOString(),
    who,
    step: 'outline',
    model: INGEST_MODEL,
    ms: Date.now() - started,
    chars: text.length,
    kps: items.length,
    usage: result.usage,
    costYuan: result.usage ? estimateCostYuan(INGEST_MODEL, result.usage, now) : null,
  });
  if (!items.length) return fail(422, 'no_kps', '没能从这份资料里切出考点。可能资料太短，或者不是讲知识点的内容。');
  return Response.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
}
