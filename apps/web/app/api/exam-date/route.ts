/*
 * GET /api/exam-date：返回服务端统一维护的全国法考日期与按服务器当前时间算出的倒计时天数。
 * 不含任何用户或题库数据，登录页与主应用均可直接读取。
 */
import { getConfig } from '@/lib/billing';
import { daysToExam } from '@/lib/profile';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export function GET(): Response {
  const serverNow = Date.now();
  const raw = getConfig().examDate;
  const examDate = raw || null;
  const daysLeft = daysToExam(examDate, serverNow);
  return Response.json(
    { examDate, serverNow, daysLeft },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
