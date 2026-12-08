/*
 * 同步（要登录）：
 *   GET /api/sync   取回这个账号存在服务器上的全部数据 { user, items: [{ key, value, at }] }（user = 账号编号，浏览器用它看出「换了账号」）
 *   PUT /api/sync   存一批 { items }。每项只在不比服务器上的旧时才写入；服务器上更新的那几项在 newer 里返回
 * 存的是浏览器本地那份数据（设置、学习档案、各题库的进度、错题本、收藏、自己导入的题库……），规则见 lib/sync-shared.ts。
 * 服务端不解析这些数据的内容，只管按账号存取。
 */
import { sameOrigin, userOf } from '@/lib/auth';
import { readSync, writeSync } from '@/lib/db';
import { fail, readBody } from '@/lib/server';
import { parseSyncItems } from '@/lib/sync-shared';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

export function GET(request: Request): Response {
  const me = userOf(request);
  if (!me) return fail(401, 'login', '请先登录。');
  return Response.json({ user: me.user.id, items: readSync(me.user.id), now: Date.now() }, { headers: NO_STORE });
}

export async function PUT(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return fail(401, 'login', '请先登录。');
  const body = await readBody(request);
  const items = parseSyncItems(body?.items, now);
  if (!items) return fail(400, 'bad_request', '同步的内容格式不对。');
  const result = writeSync(me.user.id, items);
  return Response.json({ ...result, now }, { headers: NO_STORE });
}
