/*
 * 我的订单（要登录）：
 *   GET    /api/orders          我最近的订单
 *   POST   /api/orders          下单 { planId }，状态是「待确认」
 *   DELETE /api/orders?id=xxx   取消自己一个还没确认的单
 * 现在没有在线支付：下单后按收款说明付款，管理员在管理端确认收到以后问答点才到账（lib/billing.ts 的 confirmOrder）。
 */
import { sameOrigin, userOf } from '@/lib/auth';
import { cancelOrder, createOrder, LIMITS, listOrders } from '@/lib/billing';
import type { Order } from '@/lib/billing';
import { fail, needLogin, readBody } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };
/* 发给用户自己看的订单：不带账号原文和内部编号 */
const mine = (o: Order) => ({ id: o.id, planId: o.planId, planName: o.planName, price: o.price, points: o.points, status: o.status, createdAt: o.createdAt, handledAt: o.handledAt });

export function GET(request: Request): Response {
  const me = userOf(request);
  if (!me) return needLogin();
  return Response.json({ orders: listOrders({ userId: me.user.id }, 20, 0).orders.map(mine) }, { headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return needLogin();
  const body = await readBody(request);
  const order = createOrder(me.user, body?.planId, now);
  if (order === 'no_plan') return fail(404, 'no_plan', '这个套餐不存在，或者已经下架了。');
  if (order === 'too_many') return fail(409, 'too_many', `还有 ${LIMITS.pendingOrders} 个订单没处理，先付款或取消一个再下单。`);
  return Response.json({ order: mine(order) }, { status: 201, headers: NO_STORE });
}

export function DELETE(request: Request): Response {
  if (!sameOrigin(request)) return fail(403, 'forbidden', '请求来源不对。');
  const now = Date.now();
  const me = userOf(request, now);
  if (!me) return needLogin();
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!cancelOrder(id, me.user.id, now, me.user.id)) return fail(404, 'not_found', '这个订单不能取消（可能已经确认到账，或者已经取消过了）。');
  return Response.json({ ok: true }, { headers: NO_STORE });
}
