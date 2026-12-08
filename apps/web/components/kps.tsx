'use client';

import { useState } from 'react';
import type { KpProgress, KpStatus } from '@fakao/core';
import type { ContentDeck, ContentKp } from '@fakao/content';
import { daysUntil, filterKps, STATUS_LABEL } from '@/lib/logic';
import type { DeckIndex, KpFilter } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from '@/lib/library';
import { formatRoute } from '@/lib/route';
import { KpBody } from './question';
import { Badge, Button, buttonClass, Card, Chip, cx, Empty, Icon, Page, PageTitle } from './ui';
import type { Tone } from './ui';

const STATUS_TONE: Record<KpStatus, Tone> = {
  UNSEEN: 'slate',
  EXPOSED: 'slate',
  STRUGGLING: 'rose',
  VERIFYING: 'indigo',
  MASTERED: 'emerald',
  SKIPPED: 'slate',
};
const DOT: Record<KpStatus, string> = {
  UNSEEN: 'bg-slate-300',
  EXPOSED: 'bg-slate-400',
  STRUGGLING: 'bg-rose-500',
  VERIFYING: 'bg-indigo-500',
  MASTERED: 'bg-emerald-500',
  SKIPPED: 'bg-slate-200',
};

const FILTERS: { id: KpFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'open', label: '没消灭' },
  { id: 'done', label: '已消灭' },
  { id: 'wrong', label: '错过的' },
];

const statusText = (p: KpProgress | undefined): string => (p ? (p.status === 'MASTERED' && p.confirmed ? '真掌握' : STATUS_LABEL[p.status]) : STATUS_LABEL.UNSEEN);

interface KpsProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  now: number;
  /** 正在看哪个考点（地址是 #/kp/编号 时） */
  selectedId: string | null;
  /** 考点编号 → 考频样本里考过几题、哪几年。没有统计（或者是自己的题库）是 null */
  freq: Record<string, KpFreq> | null;
  /** 挑战这一关：只出这个考点的题 */
  onPractice: (kpId: string) => void;
}

/** 考点页（地图的列表视图）：电脑上左边列表、右边详情；手机上列表和详情各占一页 */
export function Kps({ deck, index, saved, now, selectedId, freq, onPractice }: KpsProps) {
  const [filter, setFilter] = useState<KpFilter>('all');
  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="考点" />
        <Empty title="还没有题库">先到「资料」里选一份题库，或者导入自己的资料。</Empty>
      </Page>
    );
  }
  const round = saved?.round ?? null;
  const selected = selectedId ? index.kp.get(selectedId) : undefined;
  const shown = filterKps(deck, round, filter);
  const count = (id: KpFilter): number => filterKps(deck, round, id).length;

  const list = (
    <div>
      <PageTitle
        title="考点"
        sub={`${deck.title} · ${deck.kps.length} 个考点，${deck.questions.length} 道题`}
        action={
          <a href={formatRoute({ name: 'today' })} className={buttonClass('secondary', 'sm')}>
            <Icon name="map" className="h-4 w-4" />
            地图
          </a>
        }
      />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="筛选">
        {FILTERS.map((f) => (
          <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
            <span className={cx('tabular-nums', filter === f.id ? 'text-indigo-100' : 'text-slate-400')}>{count(f.id)}</span>
          </Chip>
        ))}
      </div>
      {shown.length ? (
        <div className="space-y-4">
          {deck.tiers.map((tier) => {
            const kps = shown.filter((k) => k.tier === tier.id);
            if (!kps.length) return null;
            return (
              <section key={tier.id}>
                <h2 className="mb-2 flex items-baseline gap-2 px-1 text-sm font-extrabold text-slate-900">
                  {tier.label}
                  <span className="text-xs font-normal text-slate-500">
                    确定地答对 {tier.passes} 道{tier.distinctTypes ? '不同题型的题' : ''}算掌握
                  </span>
                </h2>
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
                  {kps.map((kp) => {
                    const p = round?.progress[kp.id];
                    const on = kp.id === selectedId;
                    return (
                      <li key={kp.id}>
                        <a
                          href={formatRoute({ name: 'kp', id: kp.id })}
                          data-kp-row={kp.id}
                          aria-current={on ? 'true' : undefined}
                          className={cx('flex items-center gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600', on ? 'bg-indigo-50' : 'hover:bg-slate-50')}
                        >
                          <span aria-hidden className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[p?.status ?? 'UNSEEN'])} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold leading-6 text-slate-900">{kp.title}</span>
                            <span className="text-xs text-slate-500">
                              {statusText(p)}
                              {p?.errorCount ? <span className="ml-2 font-semibold text-rose-700">错 {p.errorCount} 次</span> : null}
                              {freq?.[kp.id]?.count ? <span className="ml-2 text-amber-800">近三年考过</span> : null}
                            </span>
                          </span>
                          <Icon name="next" className="h-4 w-4 text-slate-400" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <p className="rounded-2xl bg-white px-5 py-8 text-center text-sm leading-6 text-slate-500 ring-1 ring-slate-200/80">这一类现在没有考点。</p>
      )}
    </div>
  );

  return (
    <Page wide>
      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
        <div className={cx(selectedId ? 'hidden lg:block' : '')}>{list}</div>
        <div className={cx(selectedId ? '' : 'hidden lg:block')}>
          {selected ? (
            <KpDetail kp={selected} deck={deck} index={index} progress={round?.progress[selected.id]} now={now} freq={freq?.[selected.id] ?? null} onPractice={() => onPractice(selected.id)} />
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-slate-300 px-6 py-16 text-center text-sm leading-6 text-slate-500 lg:mt-[4.25rem]">
              {selectedId ? '找不到这个考点，可能题库换过了。' : '选一个考点，看它的结论、导图和原文。'}
              {selectedId ? (
                <a href={formatRoute({ name: 'kps' })} className="mt-3 block font-medium text-indigo-700 hover:underline">
                  回考点列表
                </a>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </Page>
  );
}

function KpDetail({ kp, deck, index, progress, now, freq, onPractice }: { kp: ContentKp; deck: ContentDeck; index: DeckIndex; progress: KpProgress | undefined; now: number; freq: KpFreq | null; onPractice: () => void }) {
  const questions = deck.questions.filter((q) => q.primaryKpId === kp.id).length;
  const status = progress?.status ?? 'UNSEEN';
  let recheck = '消灭以后开始';
  if (progress?.confirmed) recheck = '查过关了';
  else if (status === 'MASTERED' && progress?.recheckDue != null) {
    const days = daysUntil(progress.recheckDue, now);
    recheck = days > 0 ? `${days} 天后` : '现在该查了';
  }
  const facts: [string, string][] = [
    ['这一轮', statusText(progress)],
    ['累计答错', `${progress?.errorCount ?? 0} 次`],
    ['题量', `${questions} 道`],
    ['抽查', recheck],
  ];
  return (
    <div data-kp-detail={kp.id}>
      <a href={formatRoute({ name: 'kps' })} className="-ml-2 mb-2 inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600 lg:hidden">
        <Icon name="back" className="h-4 w-4" />
        考点
      </a>
      <div className="mb-3 flex items-center gap-3 lg:mb-0 lg:h-[4.25rem] lg:items-end lg:pb-4">
        <Badge tone={STATUS_TONE[status]}>{statusText(progress)}</Badge>
        {questions ? (
          <Button size="sm" className="ml-auto" data-practice onClick={onPractice}>
            <Icon name="play" className="h-4 w-4" />
            {status === 'MASTERED' ? '再练一遍' : '挑战这一关'}
          </Button>
        ) : null}
      </div>
      <Card>
        <KpBody kp={kp} nodeIds={[]} index={index} />
      </Card>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 text-[15px] font-semibold leading-6 text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {freq ? (
        <div data-kp-freq className="mt-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">近三年考没考过</p>
          <p className="mt-1 text-[15px] font-semibold leading-6 text-slate-900">{freq.count ? `样本里考过 ${freq.count} 题（${freq.years.join('、')} 年）` : '样本里没有出现'}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">按这个考点绑定的法条，在考生回忆版样本里统计，由 AI 标注、没有经过人工核对。样本只有三年客观题的一部分：能说明考过，不能说明没考过。</p>
        </div>
      ) : null}
      <p className="mt-4 px-1 text-xs leading-5 text-slate-500">这个考点的题会在闯关时按顺序出现，这里不列题目，免得提前看到答案。已经消灭的考点再练时答错了，会回到待消灭。</p>
    </div>
  );
}
