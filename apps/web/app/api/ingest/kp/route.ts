/*
 * 自带资料第 2 步：给一个考点做卡片和题，然后审题。一次请求处理一个考点。
 *   出题：强模型，只给它这个考点对应的原文；
 *   检查：格式不合规的、选项在原文里找不到依据的，丢掉；
 *   重做：换一个模型只看原文把题重做一遍，答案不一样的丢掉；
 *   审稿：带着答案和解析，让强模型按资料原文和现行法律挑错，挑出来的丢掉。
 * 资料只发给模型处理，服务端不保存；日志里只记字数、用量和丢了几道题。
 */
import { userOf } from '@/lib/auth';
import { styleSamples } from '@/lib/decks';
import { applyAudit, applyVerification, auditMessages, kpMessages, parseKp, verifyMessages } from '@/lib/ingest';
import { INGEST_LIMITS } from '@/lib/ingest-shared';
import type { Dropped, GeneratedKp } from '@/lib/ingest-shared';
import { AUDIT_MODEL, AUDIT_THINKING, chatJson, createDailyLimiter, fail, INGEST_MODEL, needLogin, record, VERIFY_MODEL, whoOf } from '@/lib/server';
import { estimateCostYuan } from '@/lib/tutor';
import type { Usage } from '@/lib/tutor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const limiter = createDailyLimiter(Math.max(1, Number(process.env.INGEST_DAILY_KPS) || 80));

export async function POST(request: Request): Promise<Response> {
  if (!userOf(request)) return needLogin();
  let title = '';
  let section = '';
  try {
    const body = (await request.json()) as { title?: unknown; section?: unknown };
    if (typeof body.title === 'string') title = body.title.trim().slice(0, 30);
    if (typeof body.section === 'string') section = body.section.trim();
  } catch {
    return fail(400, 'bad_request', '请求格式不对。');
  }
  if (!title || section.length < INGEST_LIMITS.minSectionChars) return fail(400, 'too_short', '这个考点的原文太短了，出不了题。');
  if (section.length > INGEST_LIMITS.sectionChars) section = section.slice(0, INGEST_LIMITS.sectionChars);

  const who = whoOf(request);
  if (limiter.take(who) === null) return fail(429, 'daily_limit', `今天生成的考点数用完了（每天 ${limiter.max} 个），明天再来。`);

  const started = Date.now();
  /* 题干按真题的案例写法变长了，输出上限跟着放宽 */
  const made = await chatJson({ model: INGEST_MODEL, messages: kpMessages(title, section, styleSamples()), maxTokens: 4500, temperature: 0.4, signal: request.signal });
  if (!made.ok) {
    limiter.giveBack(who);
    return fail(made.status, 'model', made.message);
  }
  const parsed = parseKp(made.data, title, section);
  const dropped: Dropped = { invalid: parsed.invalid, unsupported: parsed.unsupported, disagreed: 0, rejected: 0 };
  let kp: GeneratedKp | null = parsed.kp;
  let verifyUsage: Usage | null = null;

  if (kp && kp.questions.length) {
    const checked = await chatJson({ model: VERIFY_MODEL, messages: verifyMessages(section, kp.questions), maxTokens: 300, temperature: 0, signal: request.signal });
    if (!checked.ok) {
      limiter.giveBack(who);
      return fail(checked.status, 'model', '审题这一步没完成：' + checked.message);
    }
    verifyUsage = checked.usage;
    const verified = applyVerification(kp.questions, checked.data);
    dropped.disagreed = verified.disagreed;
    kp = { ...kp, questions: verified.kept };
  }

  let auditUsage: Usage | null = null;
  if (kp && kp.questions.length) {
    const auditPrompt = auditMessages(section, kp.questions);
    let audited = await chatJson({ model: AUDIT_MODEL, messages: auditPrompt, maxTokens: AUDIT_THINKING ? 10000 : 800, temperature: 0, thinking: AUDIT_THINKING, signal: request.signal });
    /* 开着思考模式时，模型偶尔把字数都用在思考上、交不出完整的结果（真实试验里 9 个考点出过 3 次）：不带思考再审一次 */
    if (!audited.ok && AUDIT_THINKING && !request.signal.aborted) {
      audited = await chatJson({ model: AUDIT_MODEL, messages: auditPrompt, maxTokens: 800, temperature: 0, signal: request.signal });
    }
    if (!audited.ok) {
      limiter.giveBack(who);
      return fail(audited.status, 'model', '审稿这一步没完成：' + audited.message);
    }
    auditUsage = audited.usage;
    const result = applyAudit(kp.questions, audited.data);
    dropped.rejected = result.rejected;
    kp = { ...kp, questions: result.kept };
  }
  /* 一道能用的题都没剩：这个考点不进题库 */
  if (kp && !kp.questions.length) kp = null;

  const now = new Date();
  await record('ingest-log.jsonl', {
    at: now.toISOString(),
    who,
    step: 'kp',
    model: INGEST_MODEL,
    verifyModel: VERIFY_MODEL,
    ms: Date.now() - started,
    chars: section.length,
    questions: kp?.questions.length ?? 0,
    dropped,
    usage: made.usage,
    verifyUsage,
    auditModel: AUDIT_MODEL,
    auditThinking: AUDIT_THINKING,
    auditUsage,
    costYuan:
      (made.usage ? (estimateCostYuan(INGEST_MODEL, made.usage, now) ?? 0) : 0) +
      (verifyUsage ? (estimateCostYuan(VERIFY_MODEL, verifyUsage, now) ?? 0) : 0) +
      (auditUsage ? (estimateCostYuan(AUDIT_MODEL, auditUsage, now) ?? 0) : 0),
  });
  return Response.json({ kp, dropped }, { headers: { 'Cache-Control': 'no-store' } });
}
