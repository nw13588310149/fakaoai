/*
 * 法条库的接口（只读项目里的资料库 data/，不调用模型）：
 *   GET /api/law                          → 有哪几部法，加上官方公布的考试信息和考频样本的概况
 *   GET /api/law?id=minfadian&q=188-199   → 某一部法里按条号范围或关键词找到的条文（一页 30 条，offset 翻页）
 *        &tested=1  只看考频样本里考过的；&all=1  一次拿全（用来整批拿去出题，最多 300 条）
 * 每条条文附带「考频样本里考过几次、哪几年」，没考到的是 null。不返回任何真题的题目文字。
 */
import { userOf } from '@/lib/auth';
import { parseArticleQuery, searchArticles } from '@/lib/law-search';
import { articleFreq, examInfo, listLaws, loadLaw } from '@/lib/library';
import { fail, needLogin } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PAGE = 30;
const ALL = 300;
const headers = { 'Cache-Control': 'no-store' };

export function GET(request: Request): Response {
  if (!userOf(request)) return needLogin();
  const params = new URL(request.url).searchParams;
  const id = params.get('id');
  if (!id) return Response.json({ laws: listLaws(), exam: examInfo() }, { headers });

  const law = loadLaw(id);
  if (!law) return fail(404, 'no_law', '法条库里没有这部法律。');
  const query = parseArticleQuery((params.get('q') ?? '').slice(0, 60));
  const freq = articleFreq(law.meta.id);
  const only = params.get('tested') === '1' ? new Set(Object.keys(freq).map(Number)) : undefined;
  const all = params.get('all') === '1';
  const found = searchArticles(law.articles, query, { offset: all ? 0 : Number(params.get('offset')) || 0, limit: all ? ALL : PAGE }, only);
  return Response.json(
    {
      law: law.meta,
      query,
      total: found.total,
      chars: found.chars,
      articles: found.articles.map((a) => ({ ...a, tested: freq[String(a.no)] ?? null })),
    },
    { headers },
  );
}
