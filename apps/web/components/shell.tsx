import type { ReactNode } from 'react';
import type { Level } from '@/lib/profile';
import { formatRoute, tabOf } from '@/lib/route';
import type { Route, Tab } from '@/lib/route';
import { Badge, cx, Icon } from './ui';
import type { IconName } from './ui';

const TABS: { tab: Tab; label: string; icon: IconName; route: Route }[] = [
  { tab: 'today', label: '闯关', icon: 'map', route: { name: 'today' } },
  { tab: 'review', label: '复习', icon: 'review', route: { name: 'review' } },
  { tab: 'library', label: '资料', icon: 'folder', route: { name: 'library' } },
  { tab: 'me', label: '我的', icon: 'user', route: { name: 'me' } },
];

interface ShellProps {
  route: Route;
  deckTitle: string;
  preview: boolean;
  /** 「复习」上的数字：该抽查的考点数 */
  due: number;
  level: Level;
  streak: number;
  children: ReactNode;
}

/**
 * 四个入口的外壳：手机上是底部的导航条，电脑上是左边的侧栏。刷题和抽查时不用它，整屏只留题目。
 * 入口都是普通链接（地址里 # 后面的部分），返回键、新标签页打开都照常能用。
 */
export function Shell({ route, deckTitle, preview, due, level, streak, children }: ShellProps) {
  const current = tabOf(route);
  return (
    <div className="lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r-2 border-slate-200 bg-white px-4 py-6 lg:flex">
        <a href={formatRoute({ name: 'today' })} className="flex items-center gap-3 rounded-2xl px-2 py-1 focus-visible:outline-2 focus-visible:outline-indigo-600">
          <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-[0_3px_0_0_#3730a3]">
            <Icon name="check" className="h-6 w-6" />
          </span>
          <span className="whitespace-nowrap text-xl font-extrabold tracking-tight text-slate-900">法考消盲</span>
        </a>
        {preview ? (
          <p className="mt-2 px-2">
            <Badge tone="amber">内部试用</Badge>
          </p>
        ) : null}
        <nav className="mt-7 space-y-1.5" aria-label="主导航">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <a
                key={t.tab}
                href={formatRoute(t.route)}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  'flex h-12 items-center gap-3 rounded-2xl px-3 text-[15px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600',
                  on ? 'bg-indigo-50 text-indigo-700 ring-2 ring-inset ring-indigo-200' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <Icon name={t.icon} className="h-6 w-6" />
                <span className="flex-1">{t.label}</span>
                {t.tab === 'review' && due > 0 ? <span className="rounded-full bg-amber-400 px-2 text-xs font-extrabold leading-5 text-slate-950">{due}</span> : null}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto space-y-2">
          <a href={formatRoute({ name: 'me' })} className="flex items-center gap-3 rounded-2xl bg-slate-50 px-3 py-3 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-sm font-extrabold text-white">{level.level}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-slate-900">{level.title}</span>
              <span className="flex items-center gap-1 text-xs text-slate-500">
                <Icon name="flame" className={cx('h-3.5 w-3.5', streak ? 'text-orange-500' : 'text-slate-300')} />
                连续 {streak} 天
              </span>
            </span>
          </a>
          {deckTitle ? (
            <a href={formatRoute({ name: 'library' })} className="block rounded-2xl px-3 py-2 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600">
              <span className="block text-xs text-slate-500">正在闯</span>
              <span className="mt-0.5 block truncate text-sm font-semibold text-slate-800">{deckTitle}</span>
            </a>
          ) : null}
        </div>
      </aside>

      <div className="pb-24 lg:pb-0">{children}</div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="主导航" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto grid h-16 max-w-2xl grid-cols-4">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <li key={t.tab}>
                <a
                  href={formatRoute(t.route)}
                  aria-current={on ? 'page' : undefined}
                  className={cx('relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600', on ? 'text-indigo-700' : 'text-slate-400')}
                >
                  <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition-colors', on ? 'bg-indigo-100' : '')}>
                    <Icon name={t.icon} className="h-6 w-6" />
                  </span>
                  {t.label}
                  {t.tab === 'review' && due > 0 ? (
                    <span aria-label={`${due} 个考点该抽查了`} className="absolute right-[calc(50%-26px)] top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-extrabold leading-none text-slate-950 ring-2 ring-white">
                      {due}
                    </span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
