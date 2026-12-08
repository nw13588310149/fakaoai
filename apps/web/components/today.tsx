'use client';

import { useState } from 'react';
import { dueRechecks } from '@fakao/core';
import type { StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { daysUntil, mistakes, STATUS_LABEL, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { TierSkip } from './tier-skip';
import { Badge, Button, Card, Empty, Icon, Page, PageTitle, ProgressBar, Ring } from './ui';

interface TodayProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  now: number;
  notice: string;
  /** 公共题库本身有错误（内容校验没过）时的说明 */
  problem: string;
  onStart: (opts: StartOptions) => void;
  onContinue: () => void;
  onRecheck: () => void;
}

const linkButton =
  'inline-flex h-12 items-center justify-center rounded-xl bg-indigo-600 px-6 text-base font-medium text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

export function Today({ deck, index, saved, now, notice, problem, onStart, onContinue, onRecheck }: TodayProps) {
  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="今天" />
        {problem ? <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-[13px] leading-6 text-rose-900 ring-1 ring-inset ring-rose-200">{problem}</p> : null}
        <Empty
          title="还没有可以刷的题库"
          action={
            <a href={formatRoute({ name: 'import' })} className={linkButton}>
              导入我的资料
            </a>
          }
        >
          公共题库要等人工审核通过才会出现在这里。你可以先导入自己的笔记或讲义，生成只有你自己能看到的题库。
        </Empty>
      </Page>
    );
  }

  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
  const mine = deck.visibility === 'private';

  return (
    <Page wide>
      <PageTitle
        title="今天"
        sub={saved ? `${deck.title} · 第 ${saved.round.round} 轮` : deck.title}
        action={
          <a href={formatRoute({ name: 'library' })} className="mt-1 inline-flex h-9 shrink-0 items-center rounded-xl px-3 text-sm text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-white focus-visible:outline-2 focus-visible:outline-indigo-600 lg:hidden">
            换题库
          </a>
        }
      />

      {pending ? (
        <p data-pending-note className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-[13px] leading-6 text-amber-900 ring-1 ring-inset ring-amber-200">
          {mine
            ? '这份题库是 AI 根据你导入的资料生成的，没有经过人工审核，可能有错。发现哪道题不对，点题目右上角的旗子报错，可以顺手把它删掉。'
            : '这份题库由 AI 按法条起草，还没有经过人工审核，只供内部试用，不要拿它备考。发现哪道题不对，点题目右上角的旗子报错。'}
        </p>
      ) : null}
      {notice ? <p className="mb-4 rounded-xl bg-indigo-50 px-4 py-3 text-[13px] leading-6 text-indigo-900">{notice}</p> : null}

      {saved ? (
        <Started deck={deck} index={index} saved={saved} now={now} onContinue={onContinue} onRecheck={onRecheck} />
      ) : (
        <Fresh deck={deck} onStart={onStart} />
      )}
    </Page>
  );
}

/** 还没开始：说清楚这份题库有什么、怎么刷，一个按钮开始 */
function Fresh({ deck, onStart }: { deck: ContentDeck; onStart: (opts: StartOptions) => void }) {
  const [skip, setSkip] = useState<string[]>([]);
  return (
    <div className="grid gap-4 lg:grid-cols-5 lg:items-start">
      <Card className="lg:col-span-3">
        <p className="text-sm text-slate-500">{deck.visibility === 'private' ? '我的资料' : '公共题库'}</p>
        <h2 className="mt-1 text-2xl font-bold leading-9 text-slate-900">{deck.title}</h2>
        <p className="mt-2 text-[15px] leading-7 text-slate-600">
          {deck.kps.length} 个考点，{deck.questions.length} 道题。把考点一个一个消掉，清零为止。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {deck.tiers.map((t) => {
            const count = deck.kps.filter((k) => k.tier === t.id).length;
            return count ? (
              <Badge key={t.id}>
                {t.label} {count}
              </Badge>
            ) : null;
          })}
        </div>
        <div className="mt-5">
          <TierSkip deck={deck} value={skip} onChange={setSkip} />
        </div>
        <Button size="lg" className="mt-6 w-full sm:w-auto" onClick={() => onStart({ skipTiers: skip })}>
          开始第 1 轮
        </Button>
      </Card>

      <Card className="lg:col-span-2">
        <h2 className="text-base font-bold text-slate-900">怎么刷</h2>
        <ol className="mt-3 space-y-3 text-[15px] leading-7 text-slate-700">
          <li>
            <span className="font-semibold text-slate-900">答对，而且不是蒙的，才算过。</span>不确定就点「蒙的」，蒙对不记错，过几题再考。
          </li>
          <li>
            <span className="font-semibold text-slate-900">答错当场看懂。</span>弹出这个考点的结论和导图，标出你错在哪一节，不用翻书。
          </li>
          <li>
            <span className="font-semibold text-slate-900">掌握一个少一个。</span>消灭的考点这一轮不再出现，隔天抽查一次，过了才算真掌握。
          </li>
        </ol>
      </Card>
    </div>
  );
}

function Started({ deck, index, saved, now, onContinue, onRecheck }: { deck: ContentDeck; index: DeckIndex; saved: Saved; now: number; onContinue: () => void; onRecheck: () => void }) {
  const round = saved.round;
  const sum = totals(round);
  const due = dueRechecks(round, now);
  const upcoming = Object.values(round.progress)
    .filter((p) => p.status === 'MASTERED' && p.recheckDue != null && p.recheckDue > now)
    .map((p) => p.recheckDue as number)
    .sort((a, b) => a - b)[0];
  /* 最该补的：错过、而且这一轮还没消灭的，错得多的在前 */
  const weak = mistakes(round, deck)
    .filter(({ kp }) => round.progress[kp.id]?.status !== 'MASTERED' && round.progress[kp.id]?.status !== 'SKIPPED')
    .slice(0, 3);
  const cleared = sum.left === 0;

  return (
    <div className="grid gap-4 lg:grid-cols-5 lg:items-start">
      <div className="space-y-4 lg:col-span-3">
        <Card>
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-7">
            <Ring done={sum.done} total={sum.total} tone={cleared ? 'emerald' : 'indigo'}>
              {cleared ? (
                <span className="text-xl font-bold text-emerald-700">清零了</span>
              ) : (
                <>
                  <span className="text-xs text-slate-500">还剩</span>
                  <span data-left className="text-5xl font-bold leading-none tracking-tight tabular-nums text-slate-900">
                    {sum.left}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">个考点</span>
                </>
              )}
            </Ring>
            <div className="w-full min-w-0 flex-1 text-center sm:w-auto sm:text-left">
              <h2 className="text-xl font-bold leading-8 text-slate-900">{cleared ? '这一轮清零了' : `本轮还剩 ${sum.left} 个考点`}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                已消灭 {sum.done} / {sum.total}，这一轮做了 {round.answered} 道题
              </p>
              <Button size="lg" className="mt-4 w-full sm:w-auto" onClick={onContinue}>
                {cleared ? '看结果，再来一轮' : round.answered ? '继续刷题' : '开始刷题'}
              </Button>
            </div>
          </div>
        </Card>

        {due.length ? (
          <Card accent="amber">
            <h2 className="text-base font-bold text-slate-900">有 {due.length} 个考点该抽查了</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">消灭的考点隔天查一次：过了才算真掌握，没过回到待消灭的列表。</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {due.map((id) => (
                <li key={id}>
                  <Badge tone="amber">{index.kp.get(id)?.title ?? id}</Badge>
                </li>
              ))}
            </ul>
            <Button size="lg" variant="secondary" className="mt-4 w-full sm:w-auto" onClick={onRecheck}>
              开始抽查
            </Button>
          </Card>
        ) : upcoming != null ? (
          <p className="px-1 text-[13px] leading-6 text-slate-500">下一次抽查在 {daysUntil(upcoming, now)} 天后。</p>
        ) : null}
      </div>

      <div className="space-y-4 lg:col-span-2">
        <Card>
          <h2 className="text-base font-bold text-slate-900">最该补的考点</h2>
          {weak.length ? (
            <ul className="mt-2 divide-y divide-slate-200">
              {weak.map(({ kp, errors }) => (
                <li key={kp.id}>
                  <a href={formatRoute({ name: 'kp', id: kp.id })} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-6 text-slate-900">{kp.title}</span>
                      <span className="text-xs text-slate-500">{STATUS_LABEL[round.progress[kp.id]?.status ?? 'UNSEEN']}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-rose-700">错 {errors} 次</span>
                    <Icon name="next" className="h-4 w-4 text-slate-400" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm leading-6 text-slate-600">{round.answered ? '错过的考点都已经消灭了，或者还没有答错过。' : '做几道题以后，这里会列出你错得最多的考点。'}</p>
          )}
        </Card>

        <Card>
          <h2 className="text-base font-bold text-slate-900">按档看</h2>
          <ul className="mt-3 space-y-3">
            {deck.tiers.map((t) => {
              const kps = deck.kps.filter((k) => k.tier === t.id);
              if (!kps.length) return null;
              const skipped = kps.every((k) => round.progress[k.id]?.status === 'SKIPPED');
              const done = kps.filter((k) => round.progress[k.id]?.status === 'MASTERED').length;
              return (
                <li key={t.id}>
                  <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="font-medium text-slate-800">{t.label}</span>
                    <span className="tabular-nums text-slate-500">{skipped ? '这一轮不练' : `${done} / ${kps.length}`}</span>
                  </div>
                  <ProgressBar done={skipped ? 0 : done} total={kps.length} tone={done === kps.length ? 'emerald' : 'indigo'} />
                </li>
              );
            })}
          </ul>
          <a href={formatRoute({ name: 'kps' })} className="mt-4 inline-flex h-9 items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">
            看全部考点
            <Icon name="next" className="h-4 w-4" />
          </a>
        </Card>
      </div>
    </div>
  );
}
