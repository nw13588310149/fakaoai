/*
 * 账号：
 *   POST   /api/auth/account   注册 { account, password, name? }，注册完就算登录了
 *   PATCH  /api/auth/account   改昵称 { name }，或者改密码 { oldPassword, newPassword }（改完其他设备都下线）
 *   DELETE /api/auth/account   注销 { password }：账号和同步到服务器的数据一起删掉，浏览器本地的数据不动
 * 现在没有短信和邮件验证：不验证号码的归属，也还不能找回密码。
 */
import { changePassword, cleanName, clearCookie, createAttemptLimiter, createSession, createUser, deleteUser, listSessions, maskAccount, normalizeAccount, passwordMatches, passwordProblem, publicUser, renameUser, sameOrigin, sessionCookie, userOf } from '@/lib/auth';
import { changePoints, getConfig } from '@/lib/billing';
import { fail, readBody, whoOf } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };
/* 同一个地址一小时最多注册 10 个号；改密码、注销时输错原密码，10 分钟最多 8 次 */
const signups = createAttemptLimiter(10, 60 * 60 * 1000);
const confirms = createAttemptLimiter(8, 10 * 60 * 1000);

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const body = await readBody(request);
  const account = normalizeAccount(body?.account);
  if (!account) return fail(400, 'bad_account', '账号要填 11 位手机号，或者邮箱。');
  const problem = passwordProblem(body?.password);
  if (problem) return fail(400, 'bad_password', problem);

  const now = Date.now();
  const who = whoOf(request);
  if (!signups.allowed(who, now)) return fail(429, 'too_many', '注册得太频繁了，过一小时再试。');

  const name = cleanName(body?.name) ?? `考生${maskAccount(account).slice(-4)}`;
  const user = createUser(account, body?.password as string, name, now);
  if (!user) return fail(409, 'taken', '这个账号已经注册过了，直接登录就行。');
  signups.fail(who, now);
  /* 新注册赠送问答点（送多少在管理端配） */
  const gift = getConfig().signupPoints;
  if (gift > 0) user.points = changePoints(user.id, gift, 'signup', '', user.id, now) ?? 0;
  const session = createSession(user.id, request.headers.get('user-agent') ?? '', now);
  return Response.json({ user: publicUser(user), sessions: listSessions(user.id, session.id, now) }, { status: 201, headers: { ...NO_STORE, 'Set-Cookie': sessionCookie(request, session.token, session.expiresAt, now) } });
}

export async function PATCH(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return fail(401, 'login', '请先登录。');
  const body = await readBody(request);
  if (!body) return fail(400, 'bad_request', '请求格式不对。');

  if (body.newPassword !== undefined) {
    if (!confirms.allowed(me.user.id, now)) return fail(429, 'too_many', '试得太频繁了，过 10 分钟再试。');
    if (typeof body.oldPassword !== 'string' || !passwordMatches(me.user.id, body.oldPassword)) {
      confirms.fail(me.user.id, now);
      return fail(403, 'wrong', '原来的密码不对。');
    }
    const problem = passwordProblem(body.newPassword);
    if (problem) return fail(400, 'bad_password', problem);
    changePassword(me.user.id, body.newPassword as string, me.sessionId);
    return Response.json({ ok: true, user: publicUser(me.user), sessions: listSessions(me.user.id, me.sessionId, now) }, { headers: NO_STORE });
  }

  const name = cleanName(body.name);
  if (!name) return fail(400, 'bad_name', '昵称不能是空的。');
  renameUser(me.user.id, name);
  return Response.json({ ok: true, user: publicUser({ ...me.user, name }), sessions: listSessions(me.user.id, me.sessionId, now) }, { headers: NO_STORE });
}

export async function DELETE(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return fail(401, 'login', '请先登录。');
  const body = await readBody(request);
  if (!confirms.allowed(me.user.id, now)) return fail(429, 'too_many', '试得太频繁了，过 10 分钟再试。');
  if (typeof body?.password !== 'string' || !passwordMatches(me.user.id, body.password)) {
    confirms.fail(me.user.id, now);
    return fail(403, 'wrong', '密码不对，没有注销。');
  }
  deleteUser(me.user.id);
  return Response.json({ ok: true }, { headers: { ...NO_STORE, 'Set-Cookie': clearCookie(request) } });
}
