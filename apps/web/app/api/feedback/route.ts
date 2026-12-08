/*
 * 帮助反馈：POST /api/feedback { kind, text, contact?, page? }。不登录也能提，登录了会记上是哪个账号。
 * 存在数据库的 feedback 表里。每个访问地址每天最多 20 条。
 */
import { sameOrigin, userOf } from '@/lib/auth';
import { addFeedback } from '@/lib/db';
import { createDailyLimiter, fail, needLogin, readBody, whoOf } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const limiter = createDailyLimiter(20);
const KINDS = ['idea', 'content', 'bug', 'other'];
const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export async function POST(request: Request): Promise<Response> {
  if (!userOf(request)) return needLogin();
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const body = await readBody(request);
  const kind = clip(body?.kind, 20);
  const text = clip(body?.text, 1000);
  if (!KINDS.includes(kind) || text.length < 5) return fail(400, 'bad_request', '请选一个类型，并至少写 5 个字。');
  if (limiter.take(whoOf(request)) === null) return fail(429, 'daily_limit', '今天提交得太多了，明天再来。');
  const now = Date.now();
  addFeedback({ userId: userOf(request, now)?.user.id ?? null, at: now, kind, text, contact: clip(body?.contact, 80), page: clip(body?.page, 80) });
  return Response.json({ ok: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
