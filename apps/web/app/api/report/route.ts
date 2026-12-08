/*
 * 题目报错：考生点「这题有问题」时记一行，用来改题和算报错率。写在 apps/web/var/reports.jsonl（不进版本库）。
 * 考生自己题库里的题只记编号和原因，不收题目内容。
 */
import { userOf } from '@/lib/auth';
import { createDailyLimiter, fail, needLogin, record, whoOf } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const limiter = createDailyLimiter(100);
const REASONS = ['answer', 'explanation', 'wording', 'outdated', 'other'];
const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export async function POST(request: Request): Promise<Response> {
  if (!userOf(request)) return needLogin();
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, 'bad_request', '请求格式不对。');
  }
  const questionId = clip(body.questionId, 80);
  const reason = clip(body.reason, 20);
  if (!questionId || !REASONS.includes(reason)) return fail(400, 'bad_request', '报错内容不完整。');

  const who = whoOf(request);
  if (limiter.take(who) === null) return fail(429, 'daily_limit', '今天报错的次数太多了，明天再来。');

  await record('reports.jsonl', {
    at: new Date().toISOString(),
    who,
    deckId: clip(body.deckId, 80),
    private: body.private === true,
    questionId,
    kpId: clip(body.kpId, 80),
    reason,
    note: clip(body.note, 300),
  });
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
