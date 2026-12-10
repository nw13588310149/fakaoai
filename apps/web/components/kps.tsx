'use client';

import { useState } from 'react';
import type { KpProgress, KpStatus } from '@fakao/core';
import type { ContentDeck, ContentKp } from '@fakao/content';
import { journey } from '@/lib/journey';
import type { JourneyNode, JourneyStage, NodeState } from '@/lib/journey';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from '@/lib/library';
import { daysUntil, filterKps } from '@/lib/logic';
import type { DeckIndex, KpFilter } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { percent } from '@/lib/today';
import { Stars } from './fx';
import { KpBody, ReviewBadge } from './question';
import { BackLink, Badge, Button, Card, Chip, cx, Empty, FOCUS, Icon, Page, PageTitle, ProgressBar, SearchInput } from './ui';
import type { IconName, Tone } from './ui';

const FILTERS: { id: KpFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'open', label: '没掌握' },
  { id: 'done', label: '已掌握' },
  { id: 'wrong', label: '错过的' },
];

const STATUS_TEXT: Record<KpStatus, string> = {
  UNSEEN: '还没学',
  EXPOSED: '做过，还没掌握',
  STRUGGLING: '答错了，等再考',
  VERIFYING: '对了一次，待确认',
  MASTERED: '已掌握',
  SKIPPED: '这一轮不练',
};
const statusText = (p: KpProgress | undefined): string => (p ? (p.status === 'MASTERED' && p.confirmed ? '已掌握，抽查过关' : STATUS_TEXT[p.status]) : STATUS_TEXT.UNSEEN);

/* 状态用图标加文字表示，不只靠颜色 */
const STATE_ICON: Record<NodeState, { icon: IconName; color: string }> = {
  new: { icon: 'book', color: 'bg-sunken text-ink-4' },
  open: { icon: 'clock', color: 'bg-warn-soft text-warn' },
  weak: { icon: 'close', color: 'bg-bad-soft text-bad' },
  done: { icon: 'check', color: 'bg-ok-soft text-ok' },
  skipped: { icon: 'more', color: 'bg-sunken text-ink-4' },
};
const STATE_TONE: Record<NodeState, Tone> = { new: 'neutral', open: 'warn', weak: 'bad', done: 'ok', skipped: 'neutral' };

interface KpsProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  now: number;
  /** 正在看哪个考点（地址是 #/kp/编号 时） */
  selectedId: string | null;
  /** 考点编号 → 考频样本里考过几题、哪几年。没有统计（或者是自己的题库）是 null */
  freq: Record<string, KpFreq> | null;
  /** 练这个考点：只出这个考点的题 */
  onPractice: (kpId: string) => void;
  /** 地址是 #/kps/科目 时的科目名：只看这一科 */
  group?: string;
  /** 练这一科：这一科里还没掌握的考点，每个出一道 */
  onSubject: (title: string) => void;
}

/** 考点列表（可以只看一个科目）和考点精讲。电脑上左边列表、右边精讲；手机上各占一页 */
export function Kps({ deck, index, saved, now, selectedId, freq, onPractice, group, onSubject }: KpsProps) {
  const [filter, setFilter] = useState<KpFilter>('all');
  const [query, setQuery] = useState('');
  /* 手动展开、收起过的科目；筛选、搜索、换科目时清掉，重新按「有命中就展开」算 */
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [lastGroup, setLastGroup] = useState(group);
  if (lastGroup !== group) {
    setLastGroup(group);
    setManual({});
  }

  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="考点" back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }} />
        <Empty title="还没有题库">先到「刷题」里选一份题库，或者导入自己的资料。</Empty>
      </Page>
    );
  }

  const round = saved?.round ?? null;
  const selected = selectedId ? index.kp.get(selectedId) : undefined;
  const stages = journey(deck, round, now);
  const groupKnown = group ? stages.some((s) => s.title === group) : true;
  const visible = group && groupKnown ? stages.filter((s) => s.title === group) : stages;
  const inScope = new Set(visible.flatMap((s) => s.nodes.map((n) => n.kp.id)));
  const count = (id: KpFilter): number => filterKps(deck, round, id).filter((k) => inScope.has(k.id)).length;
  const q = query.trim().toLowerCase();
  const filtering = filter !== 'all' || q !== '';
  const pass = new Set(filterKps(deck, round, filter).map((k) => k.id));
  const hit = (kp: ContentKp): boolean => pass.has(kp.id) && (!q || kp.title.toLowerCase().includes(q));
  const rows = visible.map((stage) => ({ stage, nodes: stage.nodes.filter((n) => hit(n.kp)) }));
  const total = rows.reduce((n, r) => n + r.nodes.length, 0);
  const scopeDone = visible.reduce((n, s) => n + s.done, 0);
  const scopeTotal = visible.reduce((n, s) => n + s.total, 0);

  const stageOfSelected = selectedId ? stages.find((s) => s.nodes.some((n) => n.kp.id === selectedId))?.title : undefined;
  const firstOpen = visible.find((s) => s.nodes.some((n) => n.state !== 'done' && n.state !== 'skipped'))?.title ?? visible[0]?.title;
  const isOpen = (r: { stage: JourneyStage; nodes: JourneyNode[] }): boolean => {
    const set = manual[r.stage.title];
    if (set !== undefined) return set;
    if (filtering) return r.nodes.length > 0;
    if (visible.length === 1) return true;
    return r.stage.title === (stageOfSelected ?? firstOpen);
  };
  const reset = (): void => {
    setFilter('all');
    setQuery('');
    setManual({});
  };

  const list = (
    <div>
      <PageTitle
        title={group && groupKnown ? group : '全部考点'}
        sub={`${deck.title} · ${inScope.size} 个考点`}
        back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }}
      />

      <Card className="mb-4" data-scope-progress>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">{group && groupKnown ? '这一科的进度' : '整体进度'}</h2>
          <span className="num text-2xl font-bold text-ink">{percent(scopeDone, scopeTotal)}%</span>
        </div>
        <ProgressBar done={scopeDone} total={scopeTotal} thick className="mt-2.5" label="掌握进度" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="num text-[13px] text-ink-3">
            已掌握 {scopeDone} 个 / 共 {scopeTotal} 个考点
          </p>
          {group && groupKnown && scopeDone < scopeTotal ? (
            <Button size="sm" data-practice-subject onClick={() => onSubject(group)}>
              <Icon name="play" filled className="h-3.5 w-3.5" />
              练这一科
            </Button>
          ) : null}
        </div>
      </Card>

      <SearchInput
        value={query}
        onChange={(v) => {
          setQuery(v);
          setManual({});
        }}
        label="按考点名搜索"
        placeholder="搜考点名"
      />
      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="筛选">
        {FILTERS.map((f) => (
          <Chip
            key={f.id}
            active={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setManual({});
            }}
          >
            {f.label}
            <span className={cx('num text-xs', filter === f.id ? 'text-white/80' : 'text-ink-4')}>{count(f.id)}</span>
          </Chip>
        ))}
      </div>

      {group && !groupKnown ? (
        <div className="mt-4">
          <Empty title="找不到这个科目" icon="search" action={<a href={formatRoute({ name: 'kps' })} className="text-sm font-medium text-brand-ink hover:underline">看全部考点</a>}>
            可能题库换过了。
          </Empty>
        </div>
      ) : null}

      <div className="mt-4">
        {deck.kps.length === 0 ? (
          <Empty title="这份题库还没有考点">先到「刷题」里换一份题库，或者导入自己的资料。</Empty>
        ) : total === 0 ? (
          <Empty
            title={q ? '没有搜到这个考点' : '这一类现在没有考点'}
            icon="search"
            action={
              <Button variant="secondary" onClick={reset}>
                清除筛选和搜索
              </Button>
            }
          >
            {q ? `没有考点的名字里带「${query.trim()}」，换个词试试。` : '换一个筛选看看。'}
          </Empty>
        ) : (
          <div className="space-y-3">
            {rows.map((r, i) => {
              if (filtering && !r.nodes.length) return null;
              const open = isOpen(r);
              const s = r.stage;
              const panelId = `kps-group-${i}`;
              const single = visible.length === 1;
              return (
                <section key={s.title} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-kp-group={s.title}>
                  {single ? null : (
                    <h2>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => setManual((m) => ({ ...m, [s.title]: !open }))}
                        className="group flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-5"
                      >
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{s.title}</span>
                        {filtering ? <Badge tone="brand">命中 {r.nodes.length}</Badge> : null}
                        <span className="hidden w-24 sm:block">
                          <ProgressBar done={s.done} total={s.total} tone={s.total > 0 && s.done >= s.total ? 'ok' : 'brand'} />
                        </span>
                        <span className="num shrink-0 text-[13px] text-ink-3">
                          {s.done}/{s.total}
                        </span>
                        <Icon name="down" className={cx('h-4 w-4 shrink-0 text-ink-4 transition-transform duration-200', open ? 'rotate-180' : '')} />
                      </button>
                    </h2>
                  )}
                  {open ? (
                    <ul id={panelId} className={cx('animate-fade divide-y divide-line', single ? '' : 'border-t border-line')}>
                      {r.nodes.map((n) => (
                        <li key={n.kp.id}>
                          <KpRow node={n} progress={round?.progress[n.kp.id]} on={n.kp.id === selectedId} frequent={freq?.[n.kp.id]?.count ?? 0} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const detail = selected ? (
    <div key={selected.id} className="animate-rise">
      <KpDetail
        kp={selected}
        deck={deck}
        index={index}
        progress={round?.progress[selected.id]}
        node={stages.flatMap((s) => s.nodes).find((n) => n.kp.id === selected.id)}
        now={now}
        freq={freq?.[selected.id] ?? null}
        backTo={stageOfSelected}
        onPractice={() => onPractice(selected.id)}
      />
    </div>
  ) : selectedId ? (
    <div>
      <BackLink href={formatRoute({ name: 'kps' })}>全部考点</BackLink>
      <Empty title="找不到这个考点" icon="search" action={<a href={formatRoute({ name: 'kps' })} className="text-sm font-medium text-brand-ink hover:underline">回考点列表</a>}>
        可能题库换过了。
      </Empty>
    </div>
  ) : null;

  return (
    <Page width={selectedId ? 'wide' : 'normal'}>
      <div className={cx(selectedId ? 'grid gap-6 lg:grid-cols-[minmax(360px,420px)_minmax(0,1fr)] lg:items-start' : '')}>
        <div className={cx(selectedId ? 'hidden lg:block' : '')}>{list}</div>
        {selectedId ? <div className="scroll-thin lg:sticky lg:top-8 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:pr-1">{detail}</div> : null}
      </div>
    </Page>
  );
}

/** 列表里的一个考点 */
function KpRow({ node, progress, on, frequent }: { node: JourneyNode; progress: KpProgress | undefined; on: boolean; frequent: number }) {
  const { kp, state } = node;
  const look = STATE_ICON[state];
  return (
    <a
      href={formatRoute({ name: 'kp', id: kp.id })}
      data-kp-row={kp.id}
      data-state={state}
      aria-current={on ? 'true' : undefined}
      className={cx('group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-5', on ? 'bg-brand-soft/70' : 'hover:bg-sunken/60')}
    >
      <span aria-hidden className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', look.color)}>
        <Icon name={look.icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block text-[15px] font-medium leading-6', on ? 'text-brand-ink' : 'text-ink')}>{kp.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-5 text-ink-3">
          {/* 几段之间用「·」隔开：不隔的话读屏会连成「等再考错 1 次」，意思就反了 */}
          <span>{statusText(progress)}</span>
          {progress?.errorCount ? (
            <>
              <span aria-hidden className="text-ink-4">·</span>
              <span className="num font-medium text-bad-ink">错过 {progress.errorCount} 次</span>
            </>
          ) : null}
          {frequent ? (
            <>
              <span aria-hidden className="text-ink-4">·</span>
              <span className="num">近三年考过 {frequent} 题</span>
            </>
          ) : null}
        </span>
      </span>
      {state === 'done' ? <Stars count={node.stars} size="sm" /> : null}
      <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
    </a>
  );
}

function Fact({ label, value, tone = 'text-ink' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-sunken/70 px-3.5 py-3">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={cx('num mt-0.5 text-[15px] font-semibold leading-6', tone)}>{value}</dd>
    </div>
  );
}

/** 考点精讲：结论、口诀、导图、法条原文，和这个考点现在学到哪了 */
function KpDetail({ kp, deck, index, progress, node, now, freq, backTo, onPractice }: { kp: ContentKp; deck: ContentDeck; index: DeckIndex; progress: KpProgress | undefined; node: JourneyNode | undefined; now: number; freq: KpFreq | null; backTo: string | undefined; onPractice: () => void }) {
  const questions = deck.questions.filter((q) => q.primaryKpId === kp.id).length;
  const status = progress?.status ?? 'UNSEEN';
  const state: NodeState = node?.state ?? 'new';
  const tier = index.tier.get(kp.tier);
  let recheck = '掌握以后开始';
  if (progress?.confirmed) recheck = '查过关了';
  else if (status === 'MASTERED' && progress?.recheckDue != null) {
    const days = daysUntil(progress.recheckDue, now);
    recheck = days > 0 ? `${days} 天后` : '现在该查了';
  }
  return (
    <div data-kp-detail={kp.id}>
      <div className="flex items-center justify-between gap-2">
        <BackLink href={formatRoute(backTo ? { name: 'kps', group: backTo } : { name: 'kps' })} className="lg:hidden">
          {backTo ?? '全部考点'}
        </BackLink>
        <a href={formatRoute(backTo ? { name: 'kps', group: backTo } : { name: 'kps' })} aria-label="关闭精讲" title="关闭精讲" className={cx('ml-auto hidden h-10 w-10 items-center justify-center rounded-xl text-ink-3 transition-colors hover:bg-sunken hover:text-ink lg:inline-flex', FOCUS)}>
          <Icon name="close" />
        </a>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={STATE_TONE[state]}>{statusText(progress)}</Badge>
          {kp.group ? <Badge>{kp.group}</Badge> : null}
          {tier ? <Badge>{tier.label}</Badge> : null}
          {freq?.count ? <Badge tone="brand">近三年考过</Badge> : null}
          {state === 'done' && node ? <Stars count={node.stars} size="sm" /> : null}
          <span className="ml-auto">
            <ReviewBadge review={kp.review} />
          </span>
        </div>
        <h1 className="mt-2.5 text-[22px] font-bold leading-8 tracking-tight text-ink sm:text-2xl">{kp.title}</h1>
        <div className="mt-4">
          <KpBody kp={kp} nodeIds={[]} index={index} bare />
        </div>
        {questions ? (
          <Button size="lg" className="mt-5 w-full sm:w-auto sm:min-w-48" data-practice onClick={onPractice}>
            <Icon name="play" filled className="h-4 w-4" />
            {status === 'MASTERED' ? '再练一遍' : '练这个考点'}
          </Button>
        ) : null}
      </Card>

      <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Fact label="这一轮" value={STATUS_TEXT[status]} tone={state === 'done' ? 'text-ok-ink' : state === 'weak' ? 'text-bad-ink' : 'text-ink'} />
        <Fact label="累计答错" value={`${progress?.errorCount ?? 0} 次`} tone={progress?.errorCount ? 'text-bad-ink' : 'text-ink'} />
        <Fact label="题量" value={`${questions} 道`} />
        <Fact label="下次抽查" value={recheck} />
      </dl>

      {freq ? (
        <Card className="mt-4" data-kp-freq>
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="trend" className="h-[18px] w-[18px] text-ink-3" />
            <h2 className="text-[15px] font-semibold text-ink">近三年考没考过</h2>
            <Badge tone="warn">回忆版样本 · AI 标注</Badge>
          </div>
          <p className="num mt-2 text-[15px] font-medium leading-6 text-ink">{freq.count ? `样本里考过 ${freq.count} 题（${freq.years.join('、')} 年）` : '样本里没有出现'}</p>
          <p className="mt-1 text-xs leading-5 text-ink-3">按这个考点绑定的法条，在考生回忆版样本里统计，由 AI 标注、没有经过人工核对。样本只有三年客观题的一部分：能说明考过，不能说明没考过。</p>
        </Card>
      ) : null}

      <p className="mt-4 px-1 text-xs leading-5 text-ink-4">这里不列题目，免得提前看到答案。已经掌握的考点再练时答错了，会回到待掌握。</p>
    </div>
  );
}
