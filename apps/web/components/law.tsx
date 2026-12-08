'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { INGEST_LIMITS } from '@/lib/ingest-shared';
import { articlesToText, describeQuery } from '@/lib/law-search';
import type { Article, ArticleQuery } from '@/lib/law-search';
/* 只引入类型：lib/library.ts 要读服务器上的文件，不能打进浏览器的代码 */
import type { ArticleFreq, ExamInfo, LawMeta } from '@/lib/library';
import { formatRoute } from '@/lib/route';
import { Badge, Button, Card, Chip, cx, Icon, Page, PageTitle } from './ui';

interface Listing {
  laws: LawMeta[];
  exam: ExamInfo | null;
}
interface Found {
  law: LawMeta;
  query: ArticleQuery;
  total: number;
  chars: number;
  articles: (Article & { tested: ArticleFreq | null })[];
}

/* 有哪几部法、考试信息：整个页面只问一次服务端；没问到（断网）下次再问 */
let listingRequest: Promise<Listing | null> | null = null;
function loadListing(): Promise<Listing | null> {
  listingRequest ??= fetch('/api/law')
    .then((r) => (r.ok ? (r.json() as Promise<Listing>) : null))
    .catch(() => null)
    .then((data) => {
      if (!data) listingRequest = null;
      return data;
    });
  return listingRequest;
}
function useListing(): Listing | null | undefined {
  const [listing, setListing] = useState<Listing | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void loadListing().then((data) => {
      if (alive) setListing(data);
    });
    return () => {
      alive = false;
    };
  }, []);
  return listing;
}

const backLink = '-ml-2 mb-1 inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600';
const field =
  'block h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-600/15';
const years = (list: number[]): string => list.join('、');

/** 「资料」页上的法条库入口。资料库不在就不显示 */
export function LawEntry() {
  const listing = useListing();
  if (!listing?.laws.length) return null;
  const total = listing.laws.reduce((n, l) => n + l.articleCount, 0);
  const tested = listing.laws.reduce((n, l) => n + l.tested, 0);
  return (
    <Card>
      <div data-law-entry>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="emerald">法条原文</Badge>
        </div>
        <h2 className="mt-2 text-lg font-bold leading-7 text-slate-900">法条库</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          {listing.laws.length} 部法律和司法解释，{total.toLocaleString('zh-CN')} 条，取自官方网站和政府网站转载的官方文本。可以按条号、关键词查，也可以挑几条直接出题。
          {tested ? `其中 ${tested} 条在近三年的回忆版样本里考到过。` : ''}
        </p>
        <a href={formatRoute({ name: 'law' })} className="mt-4 inline-flex h-9 items-center gap-1 rounded-xl bg-white px-3 text-sm font-medium text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
          打开法条库
          <Icon name="next" className="h-4 w-4" />
        </a>
      </div>
    </Card>
  );
}

/** 「资料」页上的考试信息：官方公告里的考试结构、合格线、时间安排，和考频样本的概况 */
export function ExamCard() {
  const exam = useListing()?.exam;
  if (!exam) return null;
  const latest = exam.schedule[0];
  const top = exam.freq?.subjects[0]?.total ?? 0;
  const sampleTotal = exam.freq ? Object.values(exam.freq.sample).reduce((a, b) => a + b, 0) : 0;
  const row = (label: string, value: ReactNode) => (
    <div className="flex gap-3 py-2.5">
      <dt className="w-16 shrink-0 text-sm text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm leading-6 text-slate-800">{value}</dd>
    </div>
  );
  return (
    <Card>
      <div data-exam-card>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-slate-900">考试怎么考</h2>
          <Badge tone="emerald">官方公告</Badge>
        </div>
        <dl className="mt-2 divide-y divide-slate-200">
          {row('客观题', exam.structure.objective)}
          {row('主观题', exam.structure.subjective)}
          {exam.scoreLines ? row('合格线', `客观题 ${exam.scoreLines.objective} 分，主观题 ${exam.scoreLines.subjective} 分（全国线，放宽地区另有较低的线）`) : null}
          {latest ? row(`${latest.year} 年`, `报名 ${latest.signup}，客观题 ${latest.objective}，主观题 ${latest.subjective}。以后各年的安排以司法部当年的公告为准。`) : null}
        </dl>
        {exam.structure.paper1 || exam.structure.paper2 ? (
          <details className="mt-2 rounded-xl bg-slate-50 px-4 py-3">
            <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">两卷各考哪些科目</summary>
            <p className="mt-2 text-[13px] leading-6 text-slate-600">试卷一：{exam.structure.paper1}</p>
            <p className="mt-1.5 text-[13px] leading-6 text-slate-600">试卷二：{exam.structure.paper2}</p>
          </details>
        ) : null}
        {exam.structure.source ? <p className="mt-3 text-xs leading-5 text-slate-500">来源：{exam.structure.source}。</p> : null}

        {exam.freq ? (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">近三年考了什么</h3>
              <Badge tone="amber">回忆版样本 · AI 标注</Badge>
            </div>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              样本 {sampleTotal} 道客观题（
              {Object.entries(exam.freq.sample)
                .map(([year, n]) => `${year} 年 ${n} 道`)
                .join('，')}
              ）。下面是各科在样本里出现的题数。
            </p>
            <ul className="mt-3 space-y-2">
              {exam.freq.subjects.slice(0, 8).map((s) => (
                <li key={s.subject} className="flex items-center gap-3 text-sm">
                  <span className="w-36 shrink-0 truncate text-slate-800">{s.subject}</span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${top ? Math.round((s.total / top) * 100) : 0}%` }} />
                  </span>
                  <span className="w-8 shrink-0 text-right tabular-nums text-slate-600">{s.total}</span>
                </li>
              ))}
            </ul>
            {exam.freq.subjects.length > 8 ? (
              <p className="mt-2 text-[13px] leading-6 text-slate-500">
                其余：
                {exam.freq.subjects
                  .slice(8)
                  .map((s) => `${s.subject} ${s.total}`)
                  .join('，')}
                。
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-5 text-slate-500">{exam.freq.note}</p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** 把条文里的「（一）（二）」各项分行，关键词标出来 */
function ArticleText({ text, words }: { text: string; words: string[] }) {
  const lines = text.replace(/\s+(?=（[一二三四五六七八九十]+）)/g, '\n');
  if (!words.length) return <>{lines}</>;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp('(' + escaped.join('|') + ')', 'g');
  return (
    <>
      {lines.split(pattern).map((part, i) =>
        i % 2 ? (
          <mark key={i} className="rounded bg-amber-200 px-0.5 text-slate-900">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** 法条库：没选法律时列出各部法；选了以后按条号或关键词查，还能把查到的条文拿去出题 */
export function LawPage({ lawId, onUse }: { lawId: string | null; onUse: (seed: { title: string; text: string }) => void }) {
  const listing = useListing();
  if (lawId) return <LawView key={lawId} lawId={lawId} onUse={onUse} />;
  return (
    <Page>
      <a href={formatRoute({ name: 'library' })} className={backLink}>
        <Icon name="back" className="h-4 w-4" />
        资料
      </a>
      <PageTitle title="法条库" sub="条文原文，按条切好。点一部法进去查。" />
      {listing === undefined ? <div className="h-40 animate-pulse rounded-2xl bg-slate-200" /> : null}
      {listing === null || (listing && !listing.laws.length) ? (
        <p className="rounded-2xl bg-white px-5 py-8 text-center text-sm leading-6 text-slate-500 ring-1 ring-slate-200/80">法条库现在打不开：服务器上没有资料库，或者暂时连不上。</p>
      ) : null}
      {listing?.laws.length ? (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80">
          {listing.laws.map((law) => (
            <li key={law.id}>
              <a href={formatRoute({ name: 'law', id: law.id })} data-law={law.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium leading-6 text-slate-900">{law.short}</span>
                  <span className="block text-xs leading-5 text-slate-500">
                    {law.articleCount} 条 · {law.version}
                  </span>
                  {law.tested ? <span className="block text-xs leading-5 text-amber-800">近三年样本里考到 {law.tested} 条</span> : null}
                </span>
                <Icon name="next" className="h-4 w-4 text-slate-400" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-4 px-1 text-xs leading-5 text-slate-500">条文是某一天从网页上取的快照，每部法里写着出处和版本。法律会修改，要紧的地方请对照国家法律法规数据库的现行文本。</p>
    </Page>
  );
}

function LawView({ lawId, onUse }: { lawId: string; onUse: (seed: { title: string; text: string }) => void }) {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [tested, setTested] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [using, setUsing] = useState(false);

  const request = async (extra: string): Promise<Found> => {
    const res = await fetch(`/api/law?id=${encodeURIComponent(lawId)}&q=${encodeURIComponent(q)}${tested ? '&tested=1' : ''}${extra}`);
    const data = (await res.json().catch(() => null)) as (Found & { message?: string }) | null;
    if (!res.ok || !data) throw new Error(data?.message || '法条库暂时打不开，稍后再试。');
    return data;
  };

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError('');
    request('')
      .then((data) => {
        if (alive) setFound(data);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error && e.message ? e.message : '法条库暂时打不开，稍后再试。');
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lawId, q, tested]);

  const more = async () => {
    if (!found || busy) return;
    setBusy(true);
    try {
      const next = await request(`&offset=${found.articles.length}`);
      setFound({ ...next, articles: [...found.articles, ...next.articles] });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '法条库暂时打不开，稍后再试。');
    } finally {
      setBusy(false);
    }
  };

  /** 把查到的这批条文整批拿去「导入资料」出题 */
  const use = async () => {
    if (!found || using) return;
    setUsing(true);
    try {
      const all = await request('&all=1');
      onUse({ title: describeQuery(all.law.short, all.query, tested).slice(0, 30), text: articlesToText(all.articles) });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '法条库暂时打不开，稍后再试。');
      setUsing(false);
    }
  };

  const law = found?.law;
  const narrowed = Boolean(q.trim()) || tested;
  const tooBig = found ? found.chars > INGEST_LIMITS.textChars : false;
  const tooSmall = found ? found.chars < INGEST_LIMITS.minTextChars : false;

  return (
    <Page>
      <a href={formatRoute({ name: 'law' })} className={backLink}>
        <Icon name="back" className="h-4 w-4" />
        法条库
      </a>
      <PageTitle title={law?.short ?? '法条库'} sub={law ? `${law.title} · ${law.articleCount} 条 · ${law.version}` : undefined} />

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(input.trim());
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">条号或关键词</span>
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={60} placeholder="条号（188 或 188-199）或关键词" className={field} />
        </label>
        <Button type="submit">查</Button>
      </form>
      {law?.tested ? (
        <div className="mt-3">
          <Chip active={tested} onClick={() => setTested((v) => !v)}>
            只看近三年考过的
            <span className={cx('tabular-nums', tested ? 'text-indigo-100' : 'text-slate-400')}>{law.tested}</span>
          </Chip>
        </div>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800" role="alert">
          {error}
        </p>
      ) : null}

      {found ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200/80">
            <p data-law-total className="min-w-0 flex-1 text-sm leading-6 text-slate-700">
              {narrowed ? '找到' : '全文'} <span className="font-semibold tabular-nums text-slate-900">{found.total}</span> 条，{found.chars.toLocaleString('zh-CN')} 字
              {narrowed && tooBig ? `。超过一次能出题的 ${INGEST_LIMITS.textChars.toLocaleString('zh-CN')} 字，再缩小一点。` : ''}
              {!narrowed ? '。输入条号范围或关键词，挑出要练的那几条，就能拿来出题。' : ''}
            </p>
            {narrowed && found.total > 0 ? (
              <Button size="sm" disabled={tooBig || tooSmall || using} onClick={() => void use()}>
                {using ? '正在准备……' : `用这 ${found.total} 条出题`}
              </Button>
            ) : null}
          </div>

          {found.articles.length ? (
            <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80">
              {found.articles.map((a) => (
                <li key={a.no} data-article={a.no} className="px-4 py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{a.label}</span>
                    {a.tested ? (
                      <Badge tone="amber">
                        考过 {a.tested.count} 题 · {years(a.tested.years)}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-[15px] leading-7 text-slate-700">
                    <ArticleText text={a.text} words={found.query.words} />
                  </p>
                  {a.tested?.topics.length ? <p className="mt-1.5 text-xs leading-5 text-slate-500">考到时的考点（AI 标注）：{a.tested.topics.join('、')}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-2xl bg-white px-5 py-8 text-center text-sm leading-6 text-slate-500 ring-1 ring-slate-200/80">没有找到。换个关键词，或者直接输入条号。</p>
          )}
          {found.articles.length < found.total ? (
            <Button variant="secondary" className="mt-4 w-full" disabled={busy} onClick={() => void more()}>
              {busy ? '正在加载……' : `再看 ${Math.min(30, found.total - found.articles.length)} 条（还有 ${found.total - found.articles.length} 条）`}
            </Button>
          ) : null}
          {law ? (
            <p className="mt-4 px-1 text-xs leading-5 text-slate-500">
              原文取自{law.sourceName}（{law.fetchedAt} 取）。{law.knownGaps ? `${law.knownGaps}。` : ''}
              {law.tested ? '「考过」来自考生回忆版样本，由 AI 标注、没有经过人工核对：只能说明考过，不能说明没考过。' : ''}
            </p>
          ) : null}
        </>
      ) : busy ? (
        <div className="mt-4 h-40 animate-pulse rounded-2xl bg-slate-200" />
      ) : null}
    </Page>
  );
}
