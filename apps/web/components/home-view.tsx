'use client';

import { useState } from 'react';
import { dueRechecks } from '@fakao/core';
import type { KpStatus, StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { DAY, daysUntil, STATUS_LABEL, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { TierSkip } from './play-views';
import { Badge, Button, Card, Page, ProgressBar } from './ui';
import type { Tone } from './ui';

const STATUS_TONE: Record<KpStatus, Tone> = {
  UNSEEN: 'slate',
  EXPOSED: 'slate',
  STRUGGLING: 'rose',
  VERIFYING: 'indigo',
  MASTERED: 'emerald',
  SKIPPED: 'slate',
};

interface HomeProps {
  deck: ContentDeck;
  index: DeckIndex;
  saved: Saved | null;
  now: number;
  preview: boolean;
  notice: string;
  onStart: (opts: StartOptions) => void;
  onContinue: () => void;
  onShowCleared: () => void;
  onRecheck: () => void;
  onReset: () => void;
  onFastForward: () => void;
}

export function HomeView({ deck, index, saved, now, preview, notice, onStart, onContinue, onShowCleared, onRecheck, onReset, onFastForward }: HomeProps) {
  const [skip, setSkip] = useState<string[]>([]);
  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');

  return (
    <Page>
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">法考消盲</h1>
        {preview ? <Badge tone="amber">内部试用</Badge> : null}
      </header>

      {pending ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[13px] leading-6 text-amber-900 ring-1 ring-inset ring-amber-200">
          这份题库由 AI 按法条起草，还没有经过人工审核，只供内部试用，不要拿它备考。发现题目或解析有错，请记下题干告诉我们。
        </p>
      ) : null}
      {notice ? <p className="mt-3 rounded-xl bg-indigo-50 px-4 py-3 text-[13px] leading-6 text-indigo-900">{notice}</p> : null}

      {saved ? (
        <Started deck={deck} index={index} saved={saved} now={now} onContinue={onContinue} onShowCleared={onShowCleared} onRecheck={onRecheck} />
      ) : (
        <>
          <Card className="mt-4">
            <p className="text-sm text-slate-500">题库</p>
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

          <Card className="mt-4">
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
        </>
      )}

      {saved ? (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button variant="danger" size="sm" onClick={onReset}>
            清空进度，从头再来
          </Button>
          {preview ? (
            <Button variant="ghost" size="sm" onClick={onFastForward}>
              调试：把时间往后拨一天{saved.clockOffset ? `（已拨 ${Math.round(saved.clockOffset / DAY)} 天）` : ''}
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="mt-6 text-xs leading-5 text-slate-500">进度只存在这台设备的浏览器里，换设备或清除浏览器数据后不会保留。</p>
    </Page>
  );
}

function Started({
  deck,
  index,
  saved,
  now,
  onContinue,
  onShowCleared,
  onRecheck,
}: Pick<HomeProps, 'deck' | 'index' | 'now' | 'onContinue' | 'onShowCleared' | 'onRecheck'> & { saved: Saved }) {
  const round = saved.round;
  const sum = totals(round);
  const due = dueRechecks(round, now);
  const upcoming = Object.values(round.progress)
    .filter((p) => p.status === 'MASTERED' && p.recheckDue != null && p.recheckDue > now)
    .map((p) => p.recheckDue as number)
    .sort((a, b) => a - b)[0];

  return (
    <>
      <Card className="mt-4">
        <p className="text-sm text-slate-500">
          {deck.title} · 第 {round.round} 轮
        </p>
        {sum.left > 0 ? (
          <>
            <p className="mt-2 text-[15px] text-slate-600">本轮还剩</p>
            <p className="text-5xl font-bold leading-none tracking-tight tabular-nums text-slate-900">
              {sum.left}
              <span className="ml-2 text-lg font-semibold tracking-normal text-slate-600">个考点</span>
            </p>
          </>
        ) : (
          <p className="mt-2 text-3xl font-bold leading-10 text-emerald-700">这一轮清零了</p>
        )}
        <div className="mt-4">
          <ProgressBar done={sum.done} total={sum.total} tone={sum.left > 0 ? 'indigo' : 'emerald'} />
          <p className="mt-2 text-xs text-slate-500">
            已消灭 {sum.done} / {sum.total}，这一轮做了 {round.answered} 道题
          </p>
        </div>
        {sum.left > 0 ? (
          <Button size="lg" className="mt-5 w-full sm:w-auto" onClick={onContinue}>
            继续刷题
          </Button>
        ) : (
          <Button size="lg" className="mt-5 w-full sm:w-auto" onClick={onShowCleared}>
            看结果，再来一轮
          </Button>
        )}
      </Card>

      {due.length ? (
        <Card className="mt-4 ring-2 ring-amber-300">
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
        <p className="mt-3 px-1 text-[13px] leading-6 text-slate-500">下一次抽查在 {daysUntil(upcoming, now)} 天后。</p>
      ) : null}

      <Card className="mt-4">
        <h2 className="text-base font-bold text-slate-900">考点</h2>
        <ul className="mt-2 divide-y divide-slate-200">
          {round.order.map((id) => {
            const kp = index.kp.get(id);
            const p = round.progress[id];
            if (!kp || !p) return null;
            return (
              <li key={id} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 flex-1 text-[15px] leading-6 text-slate-800">{kp.title}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-slate-500">{index.tier.get(kp.tier)?.label ?? kp.tier}</span>
                  {p.errorCount ? <span className="text-xs font-semibold tabular-nums text-rose-700">错 {p.errorCount} 次</span> : null}
                  <Badge tone={STATUS_TONE[p.status]}>{p.status === 'MASTERED' && p.confirmed ? '真掌握' : STATUS_LABEL[p.status]}</Badge>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
