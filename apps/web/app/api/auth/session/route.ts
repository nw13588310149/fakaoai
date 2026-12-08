/*
 * 会话：
 *   GET    /api/auth/session            我是谁（没登录 user 是 null），和这个账号登录着的设备
 *   POST   /api/auth/session            登录 { account, password }
 *   DELETE /api/auth/session            退出这台设备；带 ?id= 是让另一台设备下线
 * 密码错太多次会被暂时拦住（按访问地址加账号计）。日志里不记密码和令牌。
 */
import { clearCookie, createAttemptLimiter, createSession, dropSession, listSessions, normalizeAccount, publicUser, sameOrigin, sessionCookie, userOf, verifyLogin } from '@/lib/auth';
import { fail, readBody, whoOf } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };
/* 同一个地址对同一个账号：10 分钟里错 8 次就先停；同一个地址不管试哪个账号：10 分钟里错 40 次就先停 */
const perAccount = createAttemptLimiter(8, 10 * 60 * 1000);
const perAddress = createAttemptLimiter(40, 10 * 60 * 1000);

export function GET(request: Request): Response {
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return Response.json({ user: null, sessions: [] }, { headers: NO_STORE });
  return Response.json({ user: publicUser(me.user), sessions: listSessions(me.user.id, me.sessionId, now) }, { headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const body = await readBody(request);
  const account = normalizeAccount(body?.account);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!account || !password) return fail(400, 'bad_request', '请填手机号或邮箱，和密码。');

  const now = Date.now();
  const who = whoOf(request);
  const key = `${who}|${account}`;
  if (!perAccount.allowed(key, now) || !perAddress.allowed(who, now)) return fail(429, 'too_many', '试得太频繁了，过 10 分钟再试。');

  const user = verifyLogin(account, password);
  if (!user) {
    perAccount.fail(key, now);
    perAddress.fail(who, now);
    /* 不说是账号不存在还是密码不对，免得被拿来探测哪些号码注册过 */
    return fail(401, 'wrong', '账号或密码不对。');
  }
  perAccount.reset(key);
  if (user.disabled) return fail(403, 'disabled', '这个账号被停用了，有疑问请联系管理员。');
  const session = createSession(user.id, request.headers.get('user-agent') ?? '', now);
  return Response.json({ user: publicUser(user), sessions: listSessions(user.id, session.id, now) }, { headers: { ...NO_STORE, 'Set-Cookie': sessionCookie(request, session.token, session.expiresAt, now) } });
}

export function DELETE(request: Request): Response {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  const target = new URL(request.url).searchParams.get('id');
  if (target && me && target !== me.sessionId) {
    if (!dropSession(me.user.id, target)) return fail(404, 'no_session', '这台设备已经不在登录状态了。');
    return Response.json({ ok: true, sessions: listSessions(me.user.id, me.sessionId, now) }, { headers: NO_STORE });
  }
  /* 退出这台设备：没登录也照样清掉 Cookie */
  if (me) dropSession(me.user.id, me.sessionId);
  return Response.json({ ok: true }, { headers: { ...NO_STORE, 'Set-Cookie': clearCookie(request) } });
}
