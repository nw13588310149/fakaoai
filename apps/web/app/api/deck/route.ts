/*
 * 取一份公共题库的内容：GET /api/deck?id=题库编号 → { deck, freq }。
 * 题库在服务端按审核状态筛过（见 lib/decks.ts）：不开内部试用时，没审过的考点和题不会出现在返回里。
 * freq 是每个考点在考频样本里考过几题、哪几年（没有考频统计时是 null）。
 */
import { userOf } from '@/lib/auth';
import { publicDeck } from '@/lib/decks';
import { fail, needLogin } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export function GET(request: Request): Response {
  if (!userOf(request)) return needLogin();
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const found = publicDeck(id);
  if (!found) return fail(404, 'no_deck', '没有这份题库，或者它还在审核。');
  return Response.json(found, { headers: { 'Cache-Control': 'no-store' } });
}
