/*
 * 管理端的接口，全部要管理员身份（users.role = 'admin'）。第一个管理员用 apps/web/scripts/admin.mjs 授权。
 *   GET  /api/admin/overview                 概览的几个数
 *   GET  /api/admin/users?q=&page=           用户列表（能按账号、昵称搜）
 *   POST /api/admin/users                    { id, action: 'role' | 'disable' | 'points', ... } 改身份、停用或恢复、加减问答点
 *   GET  /api/admin/points?user=             某个用户最近的问答点流水
 *   GET  /api/admin/orders?status=&q=&page=  订单列表
 *   POST /api/admin/orders                   { id, action: 'confirm' | 'cancel' } 确认到账（这时才给问答点）或取消
 *   GET  /api/admin/plans                    全部套餐（含下架的）
 *   POST /api/admin/plans                    改一档套餐或新加一档 { id, name, price, points, blurb, features, enabled, sort }
 *   GET  /api/admin/config                   可配置的参数
 *   POST /api/admin/config                   { signupPoints, askCost, payNote }
 *   GET  /api/admin/feedback?page=           用户提的意见
 * 价格的单位是分。规则都在 lib/billing.ts。
 */
import { sameOrigin, userOf } from '@/lib/auth';
import { cancelOrder, changePoints, confirmOrder, getConfig, LIMITS, listFeedback, listOrders, listPlans, listUsers, overview, pointLog, savePlan, setConfig, setDisabled, setRole } from '@/lib/billing';
import { fail, needAdmin, needLogin, readBody } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };
const PAGE = 20;
const json = (data: unknown): Response => Response.json(data, { headers: NO_STORE });
type Ctx = { params: Promise<{ resource: string }> };

/* 是管理员就返回他的编号，不是就返回该发的响应 */
function adminOf(request: Request, now: number): string | Response {
  const me = userOf(request, now);
  if (!me) return needLogin();
  return me.user.role === 'admin' ? me.user.id : needAdmin();
}

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const now = Date.now();
  const admin = adminOf(request, now);
  if (typeof admin !== 'string') return admin;
  const { resource } = await ctx.params;
  const query = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(10_000, Number(query.get('page')) || 1));
  const offset = (page - 1) * PAGE;
  const q = (query.get('q') ?? '').trim().slice(0, 40);

  switch (resource) {
    case 'overview':
      return json(overview(now));
    case 'users':
      return json({ ...listUsers(q, PAGE, offset), page, pageSize: PAGE });
    case 'points':
      return json({ log: pointLog(query.get('user') ?? '', 50) });
    case 'orders':
      return json({ ...listOrders({ status: query.get('status') ?? '', q }, PAGE, offset), page, pageSize: PAGE });
    case 'plans':
      return json({ plans: listPlans(true, now) });
    case 'config':
      return json(getConfig());
    case 'feedback':
      return json({ ...listFeedback(PAGE, offset), page, pageSize: PAGE });
    default:
      return fail(404, 'not_found', '没有这个接口。');
  }
}

export async function POST(request: Request, ctx: Ctx): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const admin = adminOf(request, now);
  if (typeof admin !== 'string') return admin;
  const { resource } = await ctx.params;
  const body = await readBody(request);
  if (!body) return fail(400, 'bad_request', '请求格式不对。');
  const id = typeof body.id === 'string' ? body.id : '';

  switch (resource) {
    case 'users': {
      if (!id) return fail(400, 'bad_request', '没说是哪个用户。');
      if (body.action === 'role') {
        if (body.role !== 'admin' && body.role !== 'user') return fail(400, 'bad_request', '身份只能是管理员或普通用户。');
        if (!setRole(id, body.role)) return fail(409, 'last_admin', '改不了：找不到这个用户，或者他是最后一个管理员（至少要留一个）。');
        return json({ ok: true });
      }
      if (body.action === 'disable') {
        if (id === admin && body.disabled === true) return fail(409, 'self', '不能停用自己。');
        if (!setDisabled(id, body.disabled === true)) return fail(404, 'not_found', '找不到这个用户。');
        return json({ ok: true });
      }
      if (body.action === 'points') {
        const delta = typeof body.delta === 'number' && Number.isInteger(body.delta) && Math.abs(body.delta) <= LIMITS.points ? body.delta : 0;
        if (!delta) return fail(400, 'bad_request', '要加或减的问答点要是不为 0 的整数。');
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, LIMITS.note) : '';
        const balance = changePoints(id, delta, 'admin', note, admin, now);
        if (balance === null) return fail(409, 'not_enough', '改不了：找不到这个用户，或者他的问答点不够扣。');
        return json({ ok: true, points: balance });
      }
      return fail(400, 'bad_request', '不认识这个操作。');
    }
    case 'orders': {
      if (!id) return fail(400, 'bad_request', '没说是哪个订单。');
      if (body.action === 'confirm') {
        const order = confirmOrder(id, admin, now);
        if (order === 'not_found') return fail(404, 'not_found', '找不到这个订单。');
        if (order === 'not_pending') return fail(409, 'not_pending', '这个订单已经处理过了，没有再加一次问答点。');
        if (order === 'no_user') return fail(409, 'no_user', '下单的账号已经注销了，没法给它加问答点。');
        return json({ ok: true, order });
      }
      if (body.action === 'cancel') {
        if (!cancelOrder(id, admin, now)) return fail(409, 'not_pending', '这个订单不是待确认的，不能取消。');
        return json({ ok: true });
      }
      return fail(400, 'bad_request', '不认识这个操作。');
    }
    case 'plans': {
      const plan = savePlan(body, now);
      if (typeof plan === 'string') return fail(400, 'bad_plan', plan);
      return json({ ok: true, plan });
    }
    case 'config': {
      const problem = setConfig(body);
      if (problem) return fail(400, 'bad_config', problem);
      return json(getConfig());
    }
    default:
      return fail(404, 'not_found', '没有这个接口。');
  }
}
