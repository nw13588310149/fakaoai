import type { ReactNode } from 'react';
import { formatRoute, tabOf } from '@/lib/route';
import type { Route, Tab } from '@/lib/route';
import { Badge, cx, Icon } from './ui';

const TABS: { tab: Tab; label: string; icon: 'today' | 'list' | 'folder' | 'user'; route: Route }[] = [
  { tab: 'today', label: '今天', icon: 'today', route: { name: 'today' } },
  { tab: 'kps', label: '考点', icon: 'list', route: { name: 'kps' } },
  { tab: 'library', label: '资料', icon: 'folder', route: { name: 'library' } },
  { tab: 'me', label: '我的', icon: 'user', route: { name: 'me' } },
];

/**
 * 四个入口的外壳：手机上是底部的导航条，电脑上是左边的侧栏。刷题和抽查时不用它，整屏只留题目。
 * 入口都是普通链接（地址里 # 后面的部分），返回键、新标签页打开都照常能用。
 */
export function Shell({ route, deckTitle, preview, due, children }: { route: Route; deckTitle: string; preview: boolean; due: number; children: ReactNode }) {
  const current = tabOf(route);
  return (
    <div className="lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white px-4 py-6 lg:flex">
        <a href={formatRoute({ name: 'today' })} className="flex items-center gap-2.5 rounded-xl px-2 py-1 focus-visible:outline-2 focus-visible:outline-indigo-600">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-base font-bold text-white">
            法
          </span>
          <span className="whitespace-nowrap text-lg font-bold tracking-tight text-slate-900">法考消盲</span>
        </a>
        {preview ? (
          <p className="mt-2 px-2">
            <Badge tone="amber">内部试用</Badge>
          </p>
        ) : null}
        <nav className="mt-8 space-y-1" aria-label="主导航">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <a
                key={t.tab}
                href={formatRoute(t.route)}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  'flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600',
                  on ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                <Icon name={t.icon} />
                <span className="flex-1">{t.label}</span>
                {t.tab === 'today' && due > 0 ? <span className="rounded-full bg-amber-400 px-2 text-xs font-semibold leading-5 text-slate-950">{due}</span> : null}
              </a>
            );
          })}
        </nav>
        {deckTitle ? (
          <a href={formatRoute({ name: 'library' })} className="mt-auto block rounded-xl bg-slate-50 px-3 py-3 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600">
            <span className="block text-xs text-slate-500">正在刷</span>
            <span className="mt-0.5 block truncate text-sm font-medium text-slate-900">{deckTitle}</span>
          </a>
        ) : null}
      </aside>

      <div className="pb-20 lg:pb-0">{children}</div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="主导航" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto grid h-14 max-w-2xl grid-cols-4">
          {TABS.map((t) => {
            const on = current === t.tab;
            return (
              <li key={t.tab}>
                <a
                  href={formatRoute(t.route)}
                  aria-current={on ? 'page' : undefined}
                  className={cx(
                    'relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600',
                    on ? 'font-semibold text-indigo-700' : 'text-slate-500',
                  )}
                >
                  <Icon name={t.icon} className="h-6 w-6" />
                  {t.label}
                  {t.tab === 'today' && due > 0 ? <span aria-label={`${due} 个考点该抽查了`} className="absolute right-[calc(50%-18px)] top-1.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" /> : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
