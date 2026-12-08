'use client';

import { useState } from 'react';
import { dueRechecks } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { daysUntil, mistakes, STATUS_LABEL } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import type { WrongEntry } from '@/lib/wrong-book';
import { OptionList, Stem } from './question';
import { Badge, Button, buttonClass, Card, Chip, cx, Dialog, Empty, Icon, Page, PageTitle } from './ui';

interface ReviewProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  now: number;
  wrongBook: WrongEntry[];
  onRecheck: () => void;
  /** 挑战某一关；带题号就是重做那一道题 */
  onPractice: (kpId: string, questionId?: string) => void;
}

const dateText = (at: number): string => {
  const d = new Date(at);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

/** 复习：该抽查的老考点、错得多还没消灭的考点、错题本 */
export function Review({ deck, index, saved, now, wrongBook, onRecheck, onPractice }: ReviewProps) {
  const [tab, setTab] = useState<'open' | 'fixed'>('open');
  const [openQ, setOpenQ] = useState<string | null>(null);

  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="复习" />
        <Empty title="还没有题库">先到「资料」里选一份题库，或者导入自己的资料。</Empty>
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
  const weak = round ? mistakes(round, deck).filter(({ kp }) => round.progress[kp.id]?.status !== 'MASTERED' && round.progress[kp.id]?.status !== 'SKIPPED') : [];
  const known = wrongBook.filter((e) => index.question.has(e.q));
  const open = known.filter((e) => e.fixedAt === undefined);
  const fixed = known.filter((e) => e.fixedAt !== undefined);
  const shown = tab === 'open' ? open : fixed;
  const opened = openQ ? known.find((e) => e.q === openQ) : undefined;
  const openedQuestion = opened ? index.question.get(opened.q) : undefined;

  return (
    <Page>
      <PageTitle title="复习" sub={deck.title} />

      <div className="space-y-4">
        {/* 抽查 */}
        {due.length ? (
          <Card accent="amber">
            <div data-review-due={due.length}>
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                  <Icon name="clock" className="h-7 w-7" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-extrabold text-slate-900">有 {due.length} 个考点该抽查了</h2>
                  <p className="text-sm leading-6 text-slate-600">消灭的考点隔天查一次：过了加一颗星，没过回到待消灭。</p>
                </div>
              </div>
              <ul className="mt-3 flex flex-wrap gap-2">
                {due.slice(0, 12).map((id) => (
                  <li key={id}>
                    <Badge tone="amber">{index.kp.get(id)?.title ?? id}</Badge>
                  </li>
                ))}
                {due.length > 12 ? <li className="text-xs leading-6 text-slate-500">等 {due.length} 个</li> : null}
              </ul>
              <Button variant="warning" size="lg" className="mt-4 w-full" onClick={onRecheck}>
                开始抽查
              </Button>
            </div>
          </Card>
        ) : (
          <Card>
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Icon name="clock" className="h-7 w-7" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-extrabold text-slate-900">现在没有要抽查的</h2>
                <p className="text-sm leading-6 text-slate-600">{schedule.length ? '消灭的考点会按 1、3、7、15、30 天的间隔回来抽查。' : '消灭一个考点以后，第二天会在这里抽查它。'}</p>
              </div>
            </div>
            {schedule.length ? (
              <ul className="mt-3 flex flex-wrap gap-2" data-review-schedule>
                {schedule.map(([days, count]) => (
                  <li key={days}>
                    <Badge>
                      {days <= 1 ? '明天' : `${days} 天后`} {count} 个
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        )}

        {/* 薄弱考点 */}
        <Card>
          <h2 className="text-base font-extrabold text-slate-900">最该补的考点</h2>
          <p className="mt-0.5 text-sm text-slate-500">错过、这一轮还没消灭的，错得多的在前。</p>
          {weak.length ? (
            <ul className="mt-2 divide-y divide-slate-200" data-weak={weak.length}>
              {weak.slice(0, 8).map(({ kp, errors }) => (
                <li key={kp.id} className="flex items-center gap-3 py-3">
                  <a href={formatRoute({ name: 'kp', id: kp.id })} className="min-w-0 flex-1 rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-600">
                    <span className="block text-[15px] font-semibold leading-6 text-slate-900">{kp.title}</span>
                    <span className="text-xs text-slate-500">
                      {STATUS_LABEL[round?.progress[kp.id]?.status ?? 'UNSEEN']} · <span className="font-bold text-rose-700">错 {errors} 次</span>
                    </span>
                  </a>
                  <Button size="sm" variant="secondary" onClick={() => onPractice(kp.id)}>
                    练这一关
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">{round?.answered ? '错过的考点都已经消灭了，或者还没有答错过。' : '闯几关以后，这里会列出你错得最多的考点。'}</p>
          )}
        </Card>

        {/* 错题本 */}
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-base font-extrabold text-slate-900">错题本</h2>
            <Chip active={tab === 'open'} onClick={() => setTab('open')}>
              待订正 <span className={cx('tabular-nums', tab === 'open' ? 'text-indigo-100' : 'text-slate-400')}>{open.length}</span>
            </Chip>
            <Chip active={tab === 'fixed'} onClick={() => setTab('fixed')}>
              已订正 <span className={cx('tabular-nums', tab === 'fixed' ? 'text-indigo-100' : 'text-slate-400')}>{fixed.length}</span>
            </Chip>
          </div>
          {shown.length ? (
            <ul className="mt-3 space-y-2" data-wrong-list={shown.length}>
              {shown.map((e) => {
                const q = index.question.get(e.q);
                if (!q) return null;
                return (
                  <li key={e.q}>
                    <button
                      type="button"
                      data-wrong={e.q}
                      onClick={() => setOpenQ(e.q)}
                      className="flex w-full items-start gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-left ring-1 ring-inset ring-slate-200 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      <span className={cx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', e.fixedAt === undefined ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600')}>
                        <Icon name={e.fixedAt === undefined ? 'close' : 'check'} className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[15px] leading-6 text-slate-900">{q.stem}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {index.kp.get(e.kp)?.title ?? ''} · 错 {e.times} 次 · {dateText(e.at)}
                        </span>
                      </span>
                      <Icon name="next" className="mt-1.5 h-4 w-4 text-slate-400" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">{tab === 'open' ? '没有待订正的错题。答错的题会记在这里，以后确定地答对了就算订正。' : '还没有订正过的错题。'}</p>
          )}
        </Card>
      </div>

      {opened && openedQuestion ? (
        <Dialog title="错题回看" onClose={() => setOpenQ(null)} wide>
          <div data-wrong-detail={opened.q}>
            <Stem question={openedQuestion} />
            <div className="mt-4">
              <OptionList question={openedQuestion} selected={opened.selected} misjudgedIds={openedQuestion.options.filter((o) => opened.selected.includes(o.id) !== o.correct).map((o) => o.id)} index={index} />
            </div>
            <p className="mt-4 rounded-2xl bg-indigo-50 px-4 py-3 text-[15px] leading-7 text-slate-800">{index.kp.get(openedQuestion.primaryKpId)?.summary}</p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                className="flex-1"
                onClick={() => {
                  setOpenQ(null);
                  onPractice(openedQuestion.primaryKpId, openedQuestion.id);
                }}
              >
                再做一遍
              </Button>
              <a href={formatRoute({ name: 'kp', id: openedQuestion.primaryKpId })} className={buttonClass('secondary', 'lg', 'flex-1')}>
                看考点
              </a>
            </div>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}
