/*
 * 套餐和我的问答点（要登录）：
 *   GET /api/plans   上架着的套餐、收款说明、问一次扣几点、我的余额和档位、最近的问答点流水
 * 套餐的内容由管理员在管理端配（/api/admin/plans）。
 */
import { userById, userOf } from '@/lib/auth';
import { getConfig, listPlans, pointLog } from '@/lib/billing';
import { needLogin } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export function GET(request: Request): Response {
  const me = userOf(request);
  if (!me) return needLogin();
  const config = getConfig();
  const user = userById(me.user.id) ?? me.user;
  return Response.json({ plans: listPlans(), payNote: config.payNote, askCost: config.askCost, points: user.points, plan: user.plan, log: pointLog(user.id, 20) }, { headers: { 'Cache-Control': 'no-store' } });
}
