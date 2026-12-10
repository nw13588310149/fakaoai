'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dueRechecks } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { daysUntil } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { filterWrong } from '@/lib/record';
import type { WrongFilter } from '@/lib/record';
import { formatRoute } from '@/lib/route';
import { agoText, stageTitleOf, wrongByKp, wrongBySubject } from '@/lib/today';
import type { WrongGroup } from '@/lib/today';
import type { WrongEntry } from '@/lib/wrong-book';
import { KpBody, OptionAnalysis, OptionList, Stem } from './question';
import { Badge, Button, buttonClass, Card, Chip, cx, Dialog, Empty, Icon, Page, PageTitle, ProgressBar, Tabs } from './ui';

interface ReviewProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  now: number;
  wrongBook: WrongEntry[];
  onRecheck: () => void;
  /** 练某个考点；带题号就是重做那一道题 */
  onPractice: (kpId: string, questionId?: string) => void;
  /** 把这几道错题连着重做一遍 */
  onWrongReview: (questionIds: string[]) => void;
}

/** 一次连着重练最多几道 */
const BATCH = 20;

type View = 'kp' | 'subject' | 'time' | 'fixed';

const chosenText = (selected: string[]): string => (selected.length ? selected.join('、') : '没选');

/**
 * 错题：答错的题自动记在这里，以后确定地答对了就算订正。可以按考点、按科目、按时间看，可以连着重练。
 * 掌握过的考点到期该抽查时，也在这一页提醒。
 */
export function Review({ deck, index, saved, now, wrongBook, onRecheck, onPractice, onWrongReview }: ReviewProps) {
  const [view, setView] = useState<View>('kp');
  const [openQ, setOpenQ] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState<WrongFilter>('all');

  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="错题复习" />
        <Empty title="还没有题库" icon="wrong">
          先到「刷题」里选一份题库，或者导入自己的资料。
        </Empty>
      </Page>
    );
  }

  const round = saved?.round ?? null;
  const due = round ? dueRechecks(round, now) : [];
  /* 接下来几天各有几个考点要抽查 */
  const upcoming = new Map<number, number>();
  for (const p of Object.values(round?.progress ?? {})) {
    if (p.status !== 'MASTERED' || p.recheckDue == null || p.recheckDue <= now) continue;
    const days = daysUntil(p.recheckDue, now);
    upcoming.set(days, (upcoming.get(days) ?? 0) + 1);
  }
  const schedule = [...upcoming.entries()].sort((a, b) => a[0] - b[0]).slice(0, 4);

  const known = wrongBook.filter((e) => index.question.has(e.q));
  const open = known.filter((e) => e.fixedAt === undefined);
  const fixed = known.filter((e) => e.fixedAt !== undefined);
  const groups = wrongByKp(known, index.kp);
  const weak = groups.filter((g) => g.open.length > 0);
  const subjects = wrongBySubject(weak, (kp) => stageTitleOf(deck, kp));
  const byTime = filterWrong(open, filter, now);
  const filters: { id: WrongFilter; label: string; count: number }[] = [
    { id: 'all', label: '全部', count: open.length },
    { id: 'week', label: '近 7 天', count: filterWrong(open, 'week', now).length },
    { id: 'often', label: '错过多次', count: filterWrong(open, 'often', now).length },
  ];
  const batch = byTime.slice(0, BATCH).map((e) => e.q);

  const opened = openQ ? known.find((e) => e.q === openQ) : undefined;
  const openedQuestion = opened ? index.question.get(opened.q) : undefined;
  const openedKp = openedQuestion ? index.kp.get(openedQuestion.primaryKpId) : undefined;

  const row = (e: WrongEntry) => <WrongRow key={e.q} entry={e} index={index} now={now} onOpen={() => setOpenQ(e.q)} onRedo={() => onPractice(e.kp, e.q)} />;

  const kpItem = (g: WrongGroup) => {
    const on = expanded === g.kp.id;
    const all = g.open.length + g.fixed.length;
    return (
      <li key={g.kp.id} data-wrong-kp={g.kp.id}>
        <button
          type="button"
          aria-expanded={on}
          aria-controls={`wrong-kp-${g.kp.id}`}
          onClick={() => setExpanded(on ? null : g.kp.id)}
          className="group flex min-h-[72px] w-full cursor-pointer items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-5"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold leading-6 text-ink">{g.kp.title}</span>
            <span className="num mt-0.5 block truncate text-[13px] leading-5 text-ink-3">
              {stageTitleOf(deck, g.kp)} · {g.open.length} 道错题
            </span>
          </span>
          <span className="w-28 shrink-0 sm:w-36">
            <ProgressBar done={g.fixed.length} total={all} label="订正进度" />
            <span className="num mt-1.5 block text-xs text-ink-3">
              已订正 {g.fixed.length}/{all}
            </span>
          </span>
          <Icon name="down" className={cx('h-4 w-4 shrink-0 text-ink-4 transition-transform duration-200', on ? 'rotate-180' : '')} />
        </button>
        <AnimatePresence initial={false}>
          {on ? (
            <motion.div
              key="wrong-expand"
              id={`wrong-kp-${g.kp.id}`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-line bg-sunken/40"
            >
              <div className="px-4 py-3 sm:px-5">
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{g.open.map(row)}</ul>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {/* 只有一道时和那一道的「重做这道」是一回事，不重复放 */}
                  {g.open.length > 1 ? (
                    <Button size="sm" data-redo-kp onClick={() => onWrongReview(g.open.map((e) => e.q))}>
                      这个考点的 {g.open.length} 道全重练
                    </Button>
                  ) : null}
                  <a href={formatRoute({ name: 'kp', id: g.kp.id })} className={buttonClass('secondary', 'sm')}>
                    看考点精讲
                  </a>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </li>
    );
  };

  return (
    <Page width="normal">
      <PageTitle
        title="错题复习"
        sub="答错的题自动记在这里，确定地答对了就算订正。"
        action={
          open.length ? (
            <Button className="hidden lg:inline-flex" data-review-start onClick={() => onWrongReview(batch)}>
              <Icon name="play" filled className="h-4 w-4" />
              开始复习（{batch.length} 道）
            </Button>
          ) : undefined
        }
      />

      {/* 概览 */}
      <Card className="mb-4" pad={false} data-review-stats>
        <dl className="grid grid-cols-3 divide-x divide-line">
          <Metric value={open.length} unit="道" label="我的错题" tone={open.length ? 'text-ink' : 'text-ink-3'} />
          <Metric value={weak.length} unit="个" label="薄弱考点" tone={weak.length ? 'text-ink' : 'text-ink-3'} />
          <Metric value={fixed.length} unit="道" label="已订正" tone={fixed.length ? 'text-ok-ink' : 'text-ink-3'} />
        </dl>
      </Card>

      {/* 到期抽查 */}
      {due.length ? (
        <section className="mb-4 rounded-2xl border border-brand-line bg-brand-soft p-4 sm:p-5" data-review-due={due.length}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span aria-hidden className="relative hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white sm:flex">
              <Icon name="review" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-ink">
                到期抽查 <span className="num text-brand-ink">{due.length}</span> 个考点
              </h2>
              <p className="mt-0.5 text-[13px] leading-6 text-ink-2">这些考点你掌握过，到了该再考一次的日子。确定地答对就加一颗星，答错或没把握就回到待掌握。</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {due.slice(0, 6).map((id) => (
                  <li key={id}>
                    <Badge className="bg-surface">{index.kp.get(id)?.title ?? id}</Badge>
                  </li>
                ))}
                {due.length > 6 ? <li className="num inline-flex h-6 items-center text-xs text-ink-3">等 {due.length} 个</li> : null}
              </ul>
            </div>
            <Button variant="dark" className="w-full shrink-0 sm:w-auto" data-recheck-start onClick={onRecheck}>
              开始抽查
            </Button>
          </div>
        </section>
      ) : schedule.length ? (
        <Card className="mb-4" data-review-schedule>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Icon name="calendarCheck" className="h-[18px] w-[18px] text-ok" />
              现在没有到期的抽查
            </span>
            <ul className="flex flex-wrap gap-1.5">
              {schedule.map(([days, count]) => (
                <li key={days}>
                  <Badge>
                    <span className="num">
                      {days <= 1 ? '明天' : `${days} 天后`} {count} 个
                    </span>
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      ) : null}

      {known.length ? (
        <>
          <Tabs
            label="错题怎么看"
            tone="brand"
            value={view}
            onChange={(v) => {
              setView(v);
              setExpanded(null);
            }}
            tabs={[
              { id: 'kp', label: '按考点' },
              { id: 'subject', label: deck.kps.some((k) => k.group) ? '按科目' : '按档位' },
              { id: 'time', label: '按时间' },
              { id: 'fixed', label: `已订正${fixed.length ? ` ${fixed.length}` : ''}` },
            ]}
          />

          <div key={view} className="mt-4 animate-rise" data-wrong-view={view}>
            {view === 'kp' ? (
              weak.length ? (
                <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">{weak.map(kpItem)}</ul>
              ) : (
                <AllFixed />
              )
            ) : null}

            {view === 'subject' ? (
              subjects.length ? (
                <div className="space-y-4">
                  {subjects.map((s) => (
                    <section key={s.title} data-wrong-subject={s.title}>
                      <h2 className="mb-2 flex items-center justify-between px-1 text-[15px] font-semibold text-ink">
                        {s.title}
                        <span className="num text-[13px] font-normal text-ink-3">
                          {s.open} 道错题 · {s.groups.length} 个考点
                        </span>
                      </h2>
                      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">{s.groups.map(kpItem)}</ul>
                    </section>
                  ))}
                </div>
              ) : (
                <AllFixed />
              )
            ) : null}

            {view === 'time' ? (
              open.length ? (
                <>
                  <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="筛选错题" data-wrong-filter={filter}>
                    {filters.map((f) => (
                      <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
                        {f.label}
                        <span className="num ml-1 opacity-70">{f.count}</span>
                      </Chip>
                    ))}
                  </div>
                  {byTime.length ? (
                    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-wrong-list={byTime.length}>
                      {byTime.map(row)}
                    </ul>
                  ) : (
                    <Card>
                      <p className="text-sm leading-6 text-ink-3">{filter === 'week' ? '近 7 天没有新的错题。' : '没有错过两次以上的题。'}</p>
                    </Card>
                  )}
                </>
              ) : (
                <AllFixed />
              )
            ) : null}

            {view === 'fixed' ? (
              fixed.length ? (
                <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-wrong-list={fixed.length}>
                  {[...fixed].sort((a, b) => (b.fixedAt ?? 0) - (a.fixedAt ?? 0)).map(row)}
                </ul>
              ) : (
                <Empty title="还没有订正过的错题" icon="checkCircle">
                  错题以后确定地答对了，就会出现在这里。
                </Empty>
              )
            ) : null}
          </div>
        </>
      ) : (
        <Empty
          title="还没有错题"
          icon="checkCircle"
          action={
            <a href={formatRoute({ name: 'today' })} className={buttonClass('secondary', 'md')}>
              去做今日练习
            </a>
          }
        >
          答错的题会自动记在这里。以后确定地答对了，就算订正。
        </Empty>
      )}

      {/* 手机上的主按钮贴在底部导航上方 */}
      {open.length ? (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.5rem)] z-10 mt-6 lg:hidden">
          <Button size="xl" className="w-full" data-review-start onClick={() => onWrongReview(batch)}>
            <Icon name="play" filled className="h-4 w-4" />
            开始复习（{batch.length} 道）
          </Button>
        </div>
      ) : null}

      {opened && openedQuestion ? (
        <Dialog title="错题回看" onClose={() => setOpenQ(null)} wide>
          <div data-wrong-detail={opened.q}>
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-sunken px-3.5 py-2.5 text-[13px] leading-6 text-ink-2">
              {opened.fixedAt === undefined ? <Badge tone="bad">待订正</Badge> : <Badge tone="ok">已订正</Badge>}
              <span>
                当时选了 <strong className="font-bold text-bad-ink">{chosenText(opened.selected)}</strong>
              </span>
              <span>
                正确答案{' '}
                <strong className="font-bold text-ok-ink">
                  {openedQuestion.options
                    .filter((o) => o.correct)
                    .map((o) => o.id)
                    .join('、')}
                </strong>
              </span>
              <span className="num">累计答错 {opened.times} 次</span>
              <span>上次答错：{agoText(opened.at, now)}</span>
            </div>

            <Stem question={openedQuestion} />
            <div className="mt-4">
              <OptionList question={openedQuestion} selected={opened.selected} misjudgedIds={openedQuestion.options.filter((o) => opened.selected.includes(o.id) !== o.correct).map((o) => o.id)} />
            </div>
            <h3 className="mb-2 mt-5 text-[15px] font-bold text-ink">逐项解析</h3>
            <OptionAnalysis question={openedQuestion} selected={opened.selected} misjudgedIds={openedQuestion.options.filter((o) => opened.selected.includes(o.id) !== o.correct).map((o) => o.id)} index={index} />

            {openedKp ? (
              <div className="mt-5 border-t border-line pt-5">
                <KpBody kp={openedKp} nodeIds={openedQuestion.options.filter((o) => opened.selected.includes(o.id) !== o.correct && o.nodeId).map((o) => o.nodeId as string)} index={index} />
              </div>
            ) : null}

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                className="flex-1"
                data-redo
                onClick={() => {
                  setOpenQ(null);
                  onPractice(openedQuestion.primaryKpId, openedQuestion.id);
                }}
              >
                再做一遍
              </Button>
              <a href={formatRoute({ name: 'kp', id: openedQuestion.primaryKpId })} className={buttonClass('secondary', 'lg', 'flex-1')}>
                看考点精讲
              </a>
            </div>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}

function Metric({ value, unit, label, tone }: { value: number; unit: string; label: string; tone: string }) {
  return (
    <div className="px-4 py-4 sm:px-6">
      <dd className={cx('num text-[28px] font-bold leading-9 tracking-tight', tone)}>
        {value}
        <span className="ml-1 text-sm font-medium text-ink-3">{unit}</span>
      </dd>
      <dt className="mt-0.5 text-[13px] text-ink-3">{label}</dt>
    </div>
  );
}

function AllFixed() {
  return (
    <Empty title="错题都订正了" icon="checkCircle">
      现在没有待订正的错题。新答错的题会自动记进来。
    </Empty>
  );
}

/** 错题列表里的一道题：点题干回看解析，右边的按钮重做 */
function WrongRow({ entry, index, now, onOpen, onRedo }: { entry: WrongEntry; index: DeckIndex; now: number; onOpen: () => void; onRedo: () => void }) {
  const q = index.question.get(entry.q);
  if (!q) return null;
  const isOpen = entry.fixedAt === undefined;
  const kpTitle = index.kp.get(entry.kp)?.title ?? '';
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <button type="button" data-wrong={entry.q} onClick={onOpen} className="group min-w-0 flex-1 cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
        <span className="line-clamp-2 text-[15px] font-medium leading-6 text-ink group-hover:text-brand-ink">{q.stem}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-5 text-ink-3">
          {kpTitle ? <span className="max-w-[14em] truncate">{kpTitle}</span> : null}
          <span>{isOpen ? `上次答错：${agoText(entry.at, now)}` : `订正于${agoText(entry.fixedAt ?? entry.at, now)}`}</span>
          <span className="num">
            错误次数：<strong className={cx('font-semibold', isOpen ? 'text-bad-ink' : 'text-ink-2')}>{entry.times} 次</strong>
          </span>
        </span>
      </button>
      <Button size="sm" variant={isOpen ? 'outline' : 'secondary'} className="shrink-0" data-redo-one={entry.q} onClick={onRedo}>
        重做这道
      </Button>
    </li>
  );
}
