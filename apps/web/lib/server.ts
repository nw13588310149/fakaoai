/*
 * 只在服务端用：调用模型（要 JSON 的那种）、每人每天的次数限制、往 var/ 记一行日志。
 * 密钥从环境变量读，不要在带 'use client' 的文件里引入这个文件。
 */
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { ModelMessage, Usage } from './tutor.ts';

export const TUTOR_MODEL = process.env.TUTOR_MODEL || 'deepseek-flash';
/** 出题用强一点的模型；审题（把题重做一遍）用另一个模型，尽量不让两步犯同样的错 */
export const INGEST_MODEL = process.env.INGEST_MODEL || 'deepseek-v4-pro';
export const VERIFY_MODEL = process.env.VERIFY_MODEL || TUTOR_MODEL;
/** 审稿（带着答案和解析，按现行法律挑错）用强的那个模型 */
export const AUDIT_MODEL = process.env.AUDIT_MODEL || INGEST_MODEL;
/* 审稿默认打开模型的思考模式：拿 5 道已知的错题试过，开着挑出 4 道，关着挑出 3 道；代价是每个考点多等半分钟左右、多花几分钱。设 AUDIT_THINKING=0 关掉 */
export const AUDIT_THINKING = process.env.AUDIT_THINKING !== '0';
export const MODEL_BASE = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');

export const fail = (status: number, code: string, message: string): Response =>
  Response.json({ error: code, message }, { status, headers: { 'Cache-Control': 'no-store' } });

/** 没登录：整个应用都要登录后才能用，题库、法条、搜索、追问、导入这些接口没登录一律返回这个 */
export const needLogin = (): Response => fail(401, 'login', '请先登录。');
/** 不是管理员 */
export const needAdmin = (): Response => fail(403, 'forbidden', '只有管理员能用。');

/** 模型服务出错时给用户看的话。密钥无效、余额不足是运维要处理的：用户看到的是「暂时用不了」，真实原因写进服务器日志 */
export function upstreamMessage(status: number): string {
  if (status === 401 || status === 402) {
    console.error(`[model] upstream ${status}: ${status === 401 ? '模型密钥无效' : '模型账户余额不足'}`);
    return 'AI 暂时用不了，过一会儿再来试。';
  }
  if (status === 429) return '模型服务繁忙，稍后再试。';
  return '模型服务出错了，稍后再试。';
}

/** 读请求正文里的 JSON 对象；不是 JSON 对象返回 null */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 这次请求是谁发的（按访问地址算）。没登录也能用的功能（追问、导入、报错）按它限次数 */
export const whoOf = (request: Request): string => (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';

/** 每人每天的次数限制：记在内存里，服务重启就清零。有账号以后改成按账号记到数据库 */
export function createDailyLimiter(max: number) {
  const counts = new Map<string, number>();
  const today = (): string => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    max,
    /** 用掉一次，返回还剩几次；已经用完返回 null */
    take(who: string): number | null {
      const day = today();
      for (const key of counts.keys()) if (!key.startsWith(day)) counts.delete(key);
      const key = `${day}|${who}`;
      const used = counts.get(key) ?? 0;
      if (used >= max) return null;
      counts.set(key, used + 1);
      return max - used - 1;
    },
    /** 没做成（模型出错）的这一次不算 */
    giveBack(who: string): void {
      const key = `${today()}|${who}`;
      const used = counts.get(key) ?? 0;
      if (used > 0) counts.set(key, used - 1);
    },
  };
}

/** 往 apps/web/var/ 下的文件追加一行（不进版本库）。记不进去不影响正常返回 */
export async function record(file: string, entry: Record<string, unknown>): Promise<void> {
  try {
    const dir = path.join(process.cwd(), 'var');
    await mkdir(dir, { recursive: true });
    await appendFile(path.join(dir, file), JSON.stringify(entry) + '\n', 'utf8');
  } catch (e) {
    console.error('[log] 记录失败', file, e);
  }
}

export type ChatJsonResult = { ok: true; data: unknown; usage: Usage | null } | { ok: false; status: number; message: string };

/** 调一次模型，要它返回一个 JSON 对象（不是流式）。默认关掉思考模式（thinking 传 true 才开，开着时 maxTokens 要把思考用掉的也算上），最多等 150 秒 */
export async function chatJson(opts: { model: string; messages: ModelMessage[]; maxTokens: number; temperature?: number; thinking?: boolean; signal?: AbortSignal }): Promise<ChatJsonResult> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return { ok: false, status: 503, message: 'AI 暂时用不了，过一会儿再来试。' };
  const signals = [AbortSignal.timeout(150_000)];
  if (opts.signal) signals.push(opts.signal);
  let res: Response;
  try {
    res = await fetch(`${MODEL_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.model,
        messages: opts.messages,
        stream: false,
        thinking: { type: opts.thinking ? 'enabled' : 'disabled' },
        response_format: { type: 'json_object' },
        max_tokens: opts.maxTokens,
        ...(opts.thinking ? {} : { temperature: opts.temperature ?? 0.3 }),
      }),
      signal: AbortSignal.any(signals),
    });
  } catch {
    return { ok: false, status: 502, message: '连不上模型服务，或者等得太久了，稍后再试。' };
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('[model] 接口返回', res.status, detail.slice(0, 300));
    return { ok: false, status: 502, message: upstreamMessage(res.status) };
  }
  try {
    const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[]; usage?: Usage | null };
    const content = (body.choices?.[0]?.message?.content ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return { ok: true, data: JSON.parse(content) as unknown, usage: body.usage ?? null };
  } catch {
    return { ok: false, status: 502, message: '模型返回的内容格式不对，再试一次。' };
  }
}
