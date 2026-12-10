'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { INGEST_LIMITS } from '@/lib/ingest-shared';
import { articlesToText, describeQuery } from '@/lib/law-search';
import type { Article, ArticleQuery } from '@/lib/law-search';
/* 只引入类型：lib/library.ts 要读服务器上的文件，不能打进浏览器的代码 */
import type { ArticleFreq, ExamInfo, LawMeta } from '@/lib/library';
import { isLawFav } from '@/lib/notes';
import type { LawFav } from '@/lib/notes';
import { formatRoute } from '@/lib/route';
import { Badge, Button, buttonClass, Card, Chip, cx, Empty, FOCUS, Icon, IconButton, inputClass, Notice, Page, PageTitle, ProgressBar, Skeleton } from './ui';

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

const years = (list: number[]): string => list.join('、');

/** 「题库与资料」页上的法条库入口。资料库不在就不显示 */
export function LawEntry() {
  const listing = useListing();
  if (!listing?.laws.length) return null;
  const total = listing.laws.reduce((n, l) => n + l.articleCount, 0);
  const tested = listing.laws.reduce((n, l) => n + l.tested, 0);
  return (
    <Card>
      <div data-law-entry>
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="scale" className="h-5 w-5 text-brand" />
          <h2 className="text-base font-bold text-ink">法条库</h2>
          <Badge tone="ok">官方原文</Badge>
        </div>
        <p className="mt-2 text-[13px] leading-6 text-ink-2">
          收录 <span className="num font-semibold text-ink">{listing.laws.length}</span> 部法律和司法解释共 <span className="num font-semibold text-ink">{total.toLocaleString('zh-CN')}</span> 条，取自官方网站和政府网站转载的官方文本。可以按条号、关键词查，也能挑几条让 AI 出题。
          {tested ? `其中 ${tested} 条在近三年的回忆版样本里考到过。` : ''}
        </p>
        <a href={formatRoute({ name: 'law' })} className={buttonClass('secondary', 'md', 'mt-4 w-full sm:w-auto')}>
          打开法条库
          <Icon name="next" className="h-4 w-4" />
        </a>
      </div>
    </Card>
  );
}

/** 考试信息：官方公告里的考试结构、合格线、时间安排，和考频样本的概况 */
export function ExamCard() {
  const exam = useListing()?.exam;
  if (!exam) return null;
  const latest = exam.schedule[0];
  const top = exam.freq?.subjects[0]?.total ?? 0;
  const sampleTotal = exam.freq ? Object.values(exam.freq.sample).reduce((a, b) => a + b, 0) : 0;
  const row = (label: string, value: ReactNode) => (
    <div className="flex gap-3 py-2.5">
      <dt className="w-14 shrink-0 text-[13px] leading-6 text-ink-3">{label}</dt>
      <dd className="min-w-0 flex-1 text-[13px] leading-6 text-ink">{value}</dd>
    </div>
  );
  return (
    <Card>
      <div data-exam-card>
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="calendar" className="h-5 w-5 text-brand" />
          <h2 className="text-base font-bold text-ink">考试怎么考</h2>
          <Badge tone="ok">官方公告</Badge>
        </div>
        <dl className="mt-2 divide-y divide-line">
          {row('客观题', exam.structure.objective)}
          {row('主观题', exam.structure.subjective)}
          {exam.scoreLines ? row('合格线', `客观题 ${exam.scoreLines.objective} 分，主观题 ${exam.scoreLines.subjective} 分（全国线，放宽地区另有较低的线）`) : null}
          {latest ? row(`${latest.year} 年`, `报名 ${latest.signup}，客观题 ${latest.objective}，主观题 ${latest.subjective}。以后各年的安排以司法部当年的公告为准。`) : null}
        </dl>
        {exam.structure.paper1 || exam.structure.paper2 ? (
          <details className="group mt-2 rounded-xl bg-sunken/70 px-3.5 py-2.5">
            <summary className={cx('flex min-h-10 cursor-pointer list-none select-none items-center justify-between gap-2 rounded text-[13px] font-medium text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden', FOCUS)}>
              <span>两卷各考哪些科目</span>
              <Icon name="down" className="h-4 w-4 text-ink-4 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div className="mt-2 space-y-1.5 border-t border-line pt-2 text-[13px] leading-6 text-ink-2">
              <p>
                <span className="font-semibold text-ink">试卷一：</span>
                {exam.structure.paper1}
              </p>
              <p>
                <span className="font-semibold text-ink">试卷二：</span>
                {exam.structure.paper2}
              </p>
            </div>
          </details>
        ) : null}
        {exam.structure.source ? <p className="mt-3 text-xs leading-5 text-ink-4">来源：{exam.structure.source}。</p> : null}

        {exam.freq ? (
          <div className="mt-5 border-t border-line pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <Icon name="chart" className="h-5 w-5 text-brand" />
              <h2 className="text-base font-bold text-ink">近三年考了什么</h2>
              <Badge tone="warn">回忆版样本 · AI 标注</Badge>
            </div>
            <p className="mt-2 text-[13px] leading-6 text-ink-2">
              样本 <span className="num font-semibold text-ink">{sampleTotal}</span> 道客观题（
              {Object.entries(exam.freq.sample)
                .map(([year, n]) => `${year} 年 ${n} 道`)
                .join('，')}
              ）。下面是各科在样本里出现的题数。
            </p>
            <ul className="mt-3 space-y-2.5">
              {exam.freq.subjects.slice(0, 8).map((s) => (
                <li key={s.subject} className="flex items-center gap-3 text-[13px]">
                  <span className="w-28 shrink-0 truncate text-ink sm:w-32">{s.subject}</span>
                  <span className="min-w-0 flex-1">
                    <ProgressBar done={s.total} total={top} tone="ink" />
                  </span>
                  <span className="num w-7 shrink-0 text-right text-xs font-medium text-ink-2">{s.total}</span>
                </li>
              ))}
            </ul>
            {exam.freq.subjects.length > 8 ? (
              <p className="mt-2.5 text-xs leading-5 text-ink-3">
                其余：
                {exam.freq.subjects
                  .slice(8)
                  .map((s) => `${s.subject} ${s.total}`)
                  .join('，')}
                。
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-5 text-ink-4">{exam.freq.note}</p>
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
          <mark key={i} className="rounded-sm bg-gold-soft px-0.5 font-medium text-gold-ink">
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
/** 收藏法条用的：favs = 已经收藏的，onFav = 收藏或取消收藏一条（不传就不显示星标） */
interface LawFavProps {
  favs?: LawFav[];
  onFav?: (entry: Omit<LawFav, 'id' | 'at'>) => void;
}

export function LawPage({ lawId, onUse, favs, onFav }: { lawId: string | null; onUse: (seed: { title: string; text: string }) => void } & LawFavProps) {
  const listing = useListing();
  if (lawId) return <LawView key={lawId} lawId={lawId} onUse={onUse} favs={favs} onFav={onFav} />;
  return (
    <Page width="normal">
      <PageTitle title="法条库" sub="官方条文原文，按条切分。选一部法律或司法解释进去查，或者挑几条拿来出题。" back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }} />
      {listing === undefined ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : null}
      {listing === null || (listing && !listing.laws.length) ? (
        <Empty title="法条库现在打不开" icon="scale">
          服务器上没有资料库，或者暂时连不上。
        </Empty>
      ) : null}
      {listing?.laws.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {listing.laws.map((law) => (
            <li key={law.id}>
              <a href={formatRoute({ name: 'law', id: law.id })} data-law={law.id} className={cx('tap group flex h-full min-h-28 flex-col rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5', FOCUS)}>
                <span className="flex items-start gap-3">
                  <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-base font-bold text-brand">
                    {law.short.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-6 text-ink">{law.short}</span>
                    <span className="num mt-0.5 block text-xs leading-5 text-ink-3">
                      {law.articleCount.toLocaleString('zh-CN')} 条 · {law.version}
                    </span>
                  </span>
                  <Icon name="next" className="mt-1 h-4 w-4 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-auto flex flex-wrap gap-1.5 pt-3">
                  <Badge tone="ok">官方原文</Badge>
                  {law.knownGaps ? <Badge>有已知缺条</Badge> : null}
                  {law.tested ? <Badge tone="brand">近三年考到 {law.tested} 条</Badge> : null}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-5 px-1 text-xs leading-5 text-ink-4">条文是某一天从网页上取的快照，每部法里写着出处和版本。法律会修改，要紧的地方请对照国家法律法规数据库的现行文本。</p>
    </Page>
  );
}

function LawView({ lawId, onUse, favs = [], onFav }: { lawId: string; onUse: (seed: { title: string; text: string }) => void } & LawFavProps) {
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
  const canUse = Boolean(found && narrowed && found.total > 0);

  return (
    <Page width="normal">
      <PageTitle title={law?.short ?? '法条库'} sub={law ? `${law.title} · ${law.articleCount.toLocaleString('zh-CN')} 条 · ${law.version}` : undefined} back={{ href: formatRoute({ name: 'law' }), label: '法条库' }} />

      <div className="sticky top-2 z-20 rounded-2xl border border-line bg-surface/95 p-3 shadow-raise backdrop-blur-sm lg:top-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(input.trim());
          }}
        >
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">条号或关键词</span>
            <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-4" />
            <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={60} placeholder="条号（188 或 188-199）或关键词" className={cx(inputClass, 'h-11 py-0 pl-10 pr-10 text-sm')} />
            {input || q ? (
              <IconButton
                label="清除"
                icon="close"
                size="sm"
                onClick={() => {
                  setInput('');
                  setQ('');
                }}
                className="absolute right-1 top-1/2 -translate-y-1/2"
              />
            ) : null}
          </label>
          <Button type="submit" variant="dark">
            查
          </Button>
        </form>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          {law?.tested ? (
            <Chip active={tested} onClick={() => setTested((v) => !v)}>
              {tested ? <Icon name="check" className="h-3.5 w-3.5" /> : null}
              只看近三年考过的
              <span className={cx('num text-xs', tested ? 'text-white/80' : 'text-ink-4')}>{law.tested}</span>
            </Chip>
          ) : null}
          <p className="min-w-0 flex-1 text-xs leading-5 text-ink-3">条号写 188 或 188-199；关键词可以写几个，用空格隔开。</p>
        </div>
      </div>

      {error ? (
        <Notice tone="bad" className="mt-4">
          {error}
        </Notice>
      ) : null}

      {found ? (
        <>
          <p data-law-total className="mt-4 px-1 text-[13px] leading-6 text-ink-2">
            {narrowed ? '找到' : '全文'} <span className="num font-bold text-ink">{found.total.toLocaleString('zh-CN')}</span> 条，<span className="num">{found.chars.toLocaleString('zh-CN')}</span> 字
            {narrowed && tooBig ? `。超过一次能出题的 ${INGEST_LIMITS.textChars.toLocaleString('zh-CN')} 字，再缩小一点。` : ''}
            {!narrowed ? '。输入条号范围或关键词，挑出要练的那几条，就能拿来出题。' : ''}
          </p>

          {found.articles.length ? (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              {found.articles.map((a) => {
                const faved = isLawFav(favs, lawId, a.label);
                return (
                  <li key={a.no} data-article={a.no} className="px-4 py-4 sm:px-5 sm:py-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold leading-6 text-brand-ink">{a.label}</span>
                      {a.tested ? (
                        <Badge tone="brand">
                          考过 {a.tested.count} 题 · {years(a.tested.years)}
                        </Badge>
                      ) : null}
                      {onFav && law ? (
                        <IconButton
                          label={faved ? `取消收藏${a.label}` : `收藏${a.label}`}
                          icon="star"
                          size="sm"
                          active={faved}
                          className={cx('-my-1.5 ml-auto', faved ? 'text-gold' : '')}
                          data-law-fav={faved ? 'on' : 'off'}
                          onClick={() => onFav({ law: lawId, lawTitle: law.short, article: a.label, text: a.text })}
                        />
                      ) : null}
                    </div>
                    <p className="mt-2 whitespace-pre-line text-[15px] leading-7 text-ink">
                      <ArticleText text={a.text} words={found.query.words} />
                    </p>
                    {a.tested?.topics.length ? <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-xs leading-5 text-ink-3">考到时的考点（AI 标注）：{a.tested.topics.join('、')}</p> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-3">
              <Empty title="没有找到" icon="search">
                换个关键词，或者直接输入条号。
              </Empty>
            </div>
          )}
          {found.articles.length < found.total ? (
            <Button variant="secondary" className="mt-4 w-full" disabled={busy} onClick={() => void more()}>
              {busy ? '正在加载……' : `再看 ${Math.min(30, found.total - found.articles.length)} 条（还有 ${found.total - found.articles.length} 条）`}
            </Button>
          ) : null}
          {law ? (
            <p className="mt-4 px-1 text-xs leading-5 text-ink-4">
              原文取自{law.sourceName}（{law.fetchedAt} 取）。{law.knownGaps ? `${law.knownGaps}。` : ''}
              {law.tested ? '「考过」来自考生回忆版样本，由 AI 标注、没有经过人工核对：只能说明考过，不能说明没考过。' : ''}
            </p>
          ) : null}

          {canUse ? (
            <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mt-5 lg:bottom-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-line bg-surface p-3 pl-4 shadow-pop">
                <p className="min-w-0 flex-1 text-[13px] leading-5 text-ink-2">
                  已挑出 <span className="num font-bold text-ink">{found.total}</span> 条 · <span className="num">{found.chars.toLocaleString('zh-CN')}</span> 字
                  {tooBig ? <span className="mt-0.5 block font-medium text-bad-ink">太长了，再缩小一点。</span> : null}
                  {!tooBig && tooSmall ? <span className="mt-0.5 block font-medium text-warn-ink">至少要 {INGEST_LIMITS.minTextChars} 个字才能出题。</span> : null}
                </p>
                <Button disabled={tooBig || tooSmall || using} data-use-articles onClick={() => void use()}>
                  {using ? '正在准备……' : `用这 ${found.total} 条出题`}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : busy ? (
        <Skeleton className="mt-4 h-40" />
      ) : null}
    </Page>
  );
}
