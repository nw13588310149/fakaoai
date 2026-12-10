'use client';

import { useEffect, useRef, useState } from 'react';
import type { Me } from '@/lib/account';
import type { Reminder } from '@/lib/record';
import { formatRoute } from '@/lib/route';
import { resolveTheme, useThemeMode } from '@/lib/theme';
import type { SyncInfo } from './account';
import { Button, buttonClass, cx, Dialog, FOCUS, Icon, IconButton, Logo, Wordmark } from './ui';
import type { IconName } from './ui';

interface TopBarProps {
  /** 账号：undefined 还在问服务器；user 是 null 就是没登录 */
  account: Me | undefined;
  sync: SyncInfo;
  /** 等级的名字（比如「稳过选手」）和等级数，显示在个人信息里 */
  levelTitle: string;
  level: number;
  /** 铃铛里的提醒（现在确实有事的才列），点一条就去做那件事 */
  reminders: Reminder[];
  onRemind: (id: Reminder['id']) => void;
  onSearch: () => void;
  onSyncNow: () => void;
  onLogout: () => void;
}

const REMIND_ACTION: Record<Reminder['id'], string> = { recheck: '去抽查', goal: '去练习', streak: '去练习', wrong: '看错题', exam: '看计划' };

const MENU: { href: string; label: string; icon: IconName }[] = [
  { href: formatRoute({ name: 'me' }), label: '个人中心', icon: 'user' },
  { href: formatRoute({ name: 'plans' }), label: '套餐与问答点', icon: 'sparkle' },
  { href: formatRoute({ name: 'me', section: 'record' }), label: '学习记录', icon: 'chart' },
  { href: formatRoute({ name: 'me', section: 'favorites' }), label: '我的收藏', icon: 'star' },
  { href: formatRoute({ name: 'me', section: 'settings' }), label: '账号与设置', icon: 'settings' },
];

/**
 * 顶部栏（设计稿 PC_01 的右上角）：搜索、提醒铃铛、账号。
 * 没登录时账号的位置是「登录 / 注册」，去单独的登录页；登录后是头像和昵称，点开是个人信息、同步状态和退出。
 * 窄屏上左边显示标志（边栏不在），搜索收成一个图标。
 */
export function TopBar({ account, sync, levelTitle, level, reminders, onRemind, onSearch, onSyncNow, onLogout }: TopBarProps) {
  const [themeMode, setThemeMode] = useThemeMode();
  const [mounted, setMounted] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const user = account?.user ?? null;

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolveTheme(themeMode) === 'dark' : false;

  /* 菜单开着时：点别处、按 Esc 关掉 */
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const syncText = sync.state === 'syncing' ? '正在同步……' : sync.state === 'error' ? (sync.message ?? '同步没成功') : sync.at ? '数据已同步' : '改动会自动同步';

  return (
    <header className="sticky top-0 z-20 bg-paper/85 backdrop-blur-md" data-topbar>
      <div className="flex h-14 items-center gap-2 px-4 sm:px-6 lg:h-16 lg:px-8">
        <a href={formatRoute({ name: 'today' })} className={cx('flex items-center gap-2 rounded-xl lg:hidden', FOCUS)} aria-label="爱上法考，回到今日">
          <Logo size={30} />
          <Wordmark size="sm" />
        </a>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onSearch}
            data-search-open
            className={cx('hidden h-10 w-60 cursor-pointer items-center gap-2.5 rounded-full border border-line bg-surface px-3.5 text-left text-sm text-ink-3 shadow-card transition-[border-color,box-shadow,color] duration-150 hover:border-line-strong hover:text-ink-2 md:flex xl:w-72', FOCUS)}
          >
            <Icon name="search" className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">搜索考点、题目、法条</span>
            <kbd className="num shrink-0 rounded border border-line bg-sunken/60 px-1.5 py-0.5 text-[11px] text-ink-4">Ctrl K</kbd>
          </button>
          <IconButton label="搜索" icon="search" size="sm" className="md:hidden" onClick={onSearch} />

          <IconButton
            label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            icon={isDark ? 'sun' : 'moon'}
            size="sm"
            data-theme-quick
            onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
          />

          <span className="relative">
            <IconButton label={reminders.length ? `提醒，${reminders.length} 条` : '提醒'} icon="bell" size="sm" data-bell={reminders.length} onClick={() => setBell(true)} />
            {reminders.length ? <span aria-hidden className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-brand ring-2 ring-paper" /> : null}
          </span>

          {account === undefined ? (
            <span className="skeleton h-9 w-9 animate-shimmer rounded-full" aria-hidden />
          ) : user ? (
            <div ref={box} className="relative" data-account="in" data-sync={sync.state}>
              <button
                type="button"
                onClick={() => setMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menu}
                aria-label={`我的账号：${user.name}`}
                data-account-menu
                className={cx('flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-1 text-sm font-medium text-ink transition-colors hover:border-line-strong sm:pr-2.5', FOCUS)}
              >
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                  {user.name.slice(0, 1)}
                </span>
                <span className="hidden max-w-28 truncate sm:block" data-user-name={user.name}>
                  {user.name}
                </span>
                <Icon name="down" className={cx('hidden h-4 w-4 text-ink-4 transition-transform sm:block', menu ? 'rotate-180' : '')} />
              </button>

              {menu ? (
                <div role="menu" aria-label="我的账号" className="absolute right-0 top-full z-30 mt-2 w-72 origin-top-right animate-menu-pop rounded-2xl border border-line bg-surface p-2 shadow-pop" data-account-panel>
                  <div className="flex items-center gap-3 px-2.5 pb-3 pt-2">
                    <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-bold text-brand">
                      {user.name.slice(0, 1)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold leading-6 text-ink">{user.name}</span>
                      <span className="num block truncate text-xs leading-5 text-ink-3">
                        {user.account} · Lv.{level} {levelTitle}
                      </span>
                    </span>
                  </div>
                  <div className="mx-1 mb-1 flex items-center gap-2 rounded-xl bg-sunken/60 px-2.5 py-2">
                    <Icon name={sync.state === 'error' ? 'warn' : 'refresh'} className={cx('h-4 w-4 shrink-0', sync.state === 'error' ? 'text-warn' : 'text-ink-4', sync.state === 'syncing' ? 'animate-spin' : '')} />
                    <span className={cx('min-w-0 flex-1 truncate text-xs', sync.state === 'error' ? 'text-warn-ink' : 'text-ink-3')}>{syncText}</span>
                    <button type="button" disabled={sync.state === 'syncing'} onClick={onSyncNow} data-sync-now className={cx('cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-semibold text-brand-ink hover:underline disabled:cursor-default disabled:opacity-50', FOCUS)}>
                      立即同步
                    </button>
                  </div>
                  <a href={formatRoute({ name: 'plans' })} onClick={() => setMenu(false)} className={cx('mx-1 mb-1 flex items-center gap-2 rounded-xl bg-brand-soft px-2.5 py-2 text-xs text-brand-ink', FOCUS)} data-points={user.points}>
                    <Icon name="sparkle" className="h-4 w-4 shrink-0" />
                    <span className="num min-w-0 flex-1 truncate">问答点 {user.points}</span>
                    <span className="font-semibold">购买</span>
                  </a>
                  {MENU.map((item) => (
                    <a key={item.href} href={item.href} role="menuitem" onClick={() => setMenu(false)} className={cx('flex h-10 items-center gap-3 rounded-xl px-2.5 text-sm text-ink-2 transition-colors hover:bg-sunken hover:text-ink', FOCUS)}>
                      <Icon name={item.icon} className="h-[18px] w-[18px] text-ink-4" />
                      {item.label}
                    </a>
                  ))}
                  {user.role === 'admin' ? (
                    <a href="/admin" role="menuitem" data-admin-link className={cx('flex h-10 items-center gap-3 rounded-xl px-2.5 text-sm text-ink-2 transition-colors hover:bg-sunken hover:text-ink', FOCUS)}>
                      <Icon name="sliders" className="h-[18px] w-[18px] text-ink-4" />
                      管理后台
                    </a>
                  ) : null}
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    data-logout
                    onClick={() => {
                      setMenu(false);
                      onLogout();
                    }}
                    className={cx('flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 text-left text-sm text-ink-2 transition-colors hover:bg-sunken hover:text-ink', FOCUS)}
                  >
                    <Icon name="arrowRight" className="h-[18px] w-[18px] text-ink-4" />
                    退出登录
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <a href="/login" className={buttonClass('dark', 'sm', 'rounded-full px-4')} data-account="out" data-login-open>
              登录<span className="hidden sm:inline">&nbsp;/ 注册</span>
            </a>
          )}
        </div>
      </div>

      {bell ? (
        <Dialog title="提醒" onClose={() => setBell(false)}>
          {reminders.length ? (
            <ul className="space-y-2.5" data-reminders={reminders.length}>
              {reminders.map((r) => (
                <li key={r.id} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-6 text-ink">{r.title}</span>
                    <span className="block text-[13px] leading-5 text-ink-3">{r.text}</span>
                  </span>
                  <Button
                    size="sm"
                    variant={r.id === 'exam' ? 'secondary' : 'primary'}
                    data-remind={r.id}
                    onClick={() => {
                      setBell(false);
                      onRemind(r.id);
                    }}
                  >
                    {REMIND_ACTION[r.id]}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm leading-6 text-ink-3">现在没有要提醒的事：今天的目标完成了，也没有到期的抽查。</p>
          )}
          <p className="mt-4 text-xs leading-5 text-ink-4">想每天到点收到提醒，可以在「我的 → 设置」里打开。</p>
        </Dialog>
      ) : null}
    </header>
  );
}
