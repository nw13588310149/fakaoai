'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { formatRoute, tabOf } from '@/lib/route';
import type { Route, Tab } from '@/lib/route';
import { Badge, cx, FOCUS, Icon, Logo, Wordmark } from './ui';
import type { IconName } from './ui';

const TABS: { tab: Tab; label: string; icon: IconName; route: Route }[] = [
  { tab: 'today', label: '今日', icon: 'home', route: { name: 'today' } },
  { tab: 'practice', label: '刷题', icon: 'practice', route: { name: 'practice' } },
  { tab: 'review', label: '错题', icon: 'wrong', route: { name: 'review' } },
  { tab: 'me', label: '我的', icon: 'user', route: { name: 'me' } },
];

interface ShellProps {
  route: Route;
  /** 正在练的题库的名字，显示在电脑版边栏底部 */
  deckTitle: string;
  /** 这一轮掌握了几个、一共几个考点（没有题库时是 null） */
  progress: { done: number; total: number } | null;
  preview: boolean;
  /** 「错题」入口上的数字：到期该抽查的考点数 */
  due: number;
  /** 顶部栏（搜索、提醒、账号），放在正文上方，往下滚时停在顶上 */
  topbar?: ReactNode;
  children: ReactNode;
}

/**
 * 导航外壳。电脑（宽屏）：左边一条边栏，四个入口，当前入口是朱砂红底；手机：底部四个入口。两种都有顶部栏（右上角是搜索、提醒、账号）。
 * 答题时不用这个外壳（整屏，不显示导航）。
 */
export function Shell({ route, deckTitle, progress, preview, due, topbar, children }: ShellProps) {
  const current = tabOf(route);
  return (
    <div className="min-h-dvh lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <a href={formatRoute({ name: 'today' })} className={cx('flex items-center gap-3 rounded-xl px-2 py-1', FOCUS)}>
          <Logo size={38} />
          <Wordmark size="md" />
        </a>

        <nav className="mt-8 space-y-1.5" aria-label="主导航">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <a
                key={t.tab}
                href={formatRoute(t.route)}
                data-nav={t.tab}
                aria-current={on ? 'page' : undefined}
                className={cx('relative flex h-11 items-center gap-3 rounded-xl px-3.5 text-[15px] font-medium transition-colors', FOCUS, on ? 'text-brand-fg' : 'text-ink-2 hover:bg-sunken hover:text-ink')}
              >
                {on ? <motion.span layoutId="side-nav" transition={{ type: 'spring', stiffness: 480, damping: 38 }} className="pointer-events-none absolute inset-0 rounded-xl bg-brand shadow-cta" /> : null}
                <Icon name={t.icon} className="relative" />
                <span className="relative flex-1">{t.label}</span>
                {t.tab === 'review' && due > 0 ? (
                  <span aria-label={`${due} 个考点该复习了`} className={cx('num relative flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold', on ? 'bg-white/25 text-white' : 'bg-brand text-white')}>
                    {due}
                  </span>
                ) : null}
              </a>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          {preview ? <Badge tone="warn">内部试用</Badge> : null}
          {deckTitle ? (
            <a href={formatRoute({ name: 'library' })} className={cx('group block rounded-xl border border-line px-3.5 py-3 transition-colors hover:border-line-strong hover:bg-sunken/60', FOCUS)}>
              <span className="flex items-center justify-between text-xs text-ink-3">
                正在练的题库
                <Icon name="next" className="h-3.5 w-3.5 text-ink-4 transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="mt-0.5 block truncate text-sm font-semibold text-ink">{deckTitle}</span>
              {progress && progress.total > 0 ? (
                <span className="mt-2 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-sunken">
                    <span className="block h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }} />
                  </span>
                  <span className="num text-[11px] text-ink-3">
                    {progress.done}/{progress.total}
                  </span>
                </span>
              ) : null}
            </a>
          ) : null}
        </div>
      </aside>

      <div className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {topbar}
        {children}
      </div>

      <nav aria-label="主导航" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-sm lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto grid max-w-lg grid-cols-4">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <li key={t.tab}>
                <a
                  href={formatRoute(t.route)}
                  data-nav={t.tab}
                  aria-current={on ? 'page' : undefined}
                  className={cx('relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand', on ? 'text-brand' : 'text-ink-3')}
                >
                  {on ? <motion.span layoutId="tab-nav" transition={{ type: 'spring', stiffness: 520, damping: 40 }} className="pointer-events-none absolute top-0 h-0.5 w-8 rounded-full bg-brand" /> : null}
                  <span className="relative">
                    <Icon name={t.icon} className={cx('h-[22px] w-[22px] transition-transform', on ? 'scale-105' : '')} />
                    {t.tab === 'review' && due > 0 ? (
                      <span aria-label={`${due} 个考点该复习了`} className="num absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-surface">
                        {due}
                      </span>
                    ) : null}
                  </span>
                  <span>{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
