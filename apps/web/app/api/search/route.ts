/*
 * 全局搜索里的「法条」部分：GET /api/search?q=关键词 → 在所有法律里找同时含这几个词的条文（词用空格隔开，最多 5 个）。
 * 每部法最多返回 3 条、一共最多 15 条，每条只给命中处前后的一小段；全文到法条库里看。
 * 考点和题目在浏览器里搜（题库已经按审核状态筛过才发给浏览器），不经过这个接口。
 */
import { userOf } from '@/lib/auth';
import { listLaws, loadLaw } from '@/lib/library';
import { fail, needLogin } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PER_LAW = 3;
const TOTAL = 15;

function snippet(text: string, word: string): string {
  const at = Math.max(0, text.indexOf(word));
  const from = Math.max(0, at - 24);
  const piece = text.slice(from, from + 90);
  return `${from > 0 ? '…' : ''}${piece}${from + 90 < text.length ? '…' : ''}`;
}

export function GET(request: Request): Response {
  if (!userOf(request)) return needLogin();
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length || words.join('').length < 2) return fail(400, 'too_short', '至少输入两个字。');

  const results: { lawId: string; law: string; no: number; label: string; text: string }[] = [];
  let total = 0;
  for (const meta of listLaws()) {
    const law = loadLaw(meta.id);
    if (!law) continue;
    const hits = law.articles.filter((a) => words.every((w) => a.text.includes(w)));
    total += hits.length;
    for (const a of hits.slice(0, PER_LAW)) {
      if (results.length < TOTAL) results.push({ lawId: meta.id, law: meta.short, no: a.no, label: a.label, text: snippet(a.text, words[0]) });
    }
  }
  return Response.json({ q, words, total, results }, { headers: { 'Cache-Control': 'no-store' } });
}
