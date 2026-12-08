'use client';

import { useEffect } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-slate-300',
  secondary: 'bg-white text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-200/70 active:bg-slate-200 disabled:text-slate-400',
  danger: 'bg-white text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-50 active:bg-rose-100',
};
const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-[15px]',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed',
        SIZE[size],
        VARIANT[variant],
        className,
      )}
    />
  );
}

export type Tone = 'slate' | 'indigo' | 'amber' | 'emerald' | 'rose';

const TONE: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  amber: 'bg-amber-100 text-amber-900',
  emerald: 'bg-emerald-100 text-emerald-800',
  rose: 'bg-rose-100 text-rose-800',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium', TONE[tone])}>{children}</span>;
}

const CARD_RING = { none: 'ring-1 ring-slate-200/80', indigo: 'ring-2 ring-indigo-500', amber: 'ring-2 ring-amber-300' };

/** 卡片。accent = 用粗一点的彩色边框强调（正在刷的题库、该抽查了） */
export function Card({ className, accent = 'none', children }: { className?: string; accent?: keyof typeof CARD_RING; children: ReactNode }) {
  return <section className={cx('rounded-2xl bg-white p-5 shadow-sm sm:p-6', CARD_RING[accent], className)}>{children}</section>;
}

/** 页面容器：手机上左右留 16，电脑上居中。withBar = 底部有固定的操作条，要让出位置 */
export function Page({ wide, withBar, children }: { wide?: boolean; withBar?: boolean; children: ReactNode }) {
  return (
    <main className={cx('mx-auto w-full px-4 pt-5 sm:px-6 sm:pt-8', wide ? 'max-w-6xl' : 'max-w-2xl', withBar ? 'pb-36' : 'pb-10')}>{children}</main>
  );
}

/** 页面标题：每页一个，右边可以放一个小操作 */
export function PageTitle({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold leading-9 tracking-tight text-slate-900">{title}</h1>
        {sub ? <p className="mt-0.5 text-sm leading-6 text-slate-500">{sub}</p> : null}
      </div>
      {action}
    </header>
  );
}

/** 贴在屏幕底部的操作条：拇指够得着，电脑上也始终看得见 */
export function ActionBar({ wide, hint, children }: { wide?: boolean; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
      <div className={cx('mx-auto w-full px-4 pt-3 sm:px-6', wide ? 'max-w-6xl' : 'max-w-2xl')} style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-3">{children}</div>
        {hint ? <p className="mt-2 text-center text-xs leading-5 text-slate-500">{hint}</p> : null}
      </div>
    </div>
  );
}

export function ProgressBar({ done, total, tone = 'indigo' }: { done: number; total: number; tone?: 'indigo' | 'emerald' }) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', tone === 'emerald' ? 'bg-emerald-500' : 'bg-indigo-600')} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** 环形进度：中间放最要紧的那个数 */
export function Ring({ done, total, tone = 'indigo', children }: { done: number; total: number; tone?: 'indigo' | 'emerald'; children: ReactNode }) {
  const r = 52;
  const around = 2 * Math.PI * r;
  const part = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-slate-200" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={around}
          strokeDashoffset={around * (1 - part)}
          className={cx('transition-[stroke-dashoffset] duration-700', tone === 'emerald' ? 'stroke-emerald-500' : 'stroke-indigo-600')}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** 弹窗：手机上从底部升起，电脑上居中。点遮罩、按 Esc、点关闭都能关 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="关闭" className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
        <div className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 text-lg font-bold leading-7 text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="关闭">
            <Icon name="close" />
          </button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

/** 空状态：说清楚为什么空，以及下一步做什么 */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="text-center">
      <h2 className="text-lg font-bold leading-7 text-slate-900">{title}</h2>
      {children ? <div className="mx-auto mt-2 max-w-[30em] text-[15px] leading-7 text-slate-600">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}

/** 筛选用的胶囊按钮 */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
        active ? 'bg-indigo-600 font-medium text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50',
      )}
    >
      {children}
    </button>
  );
}

const PATHS = {
  today: 'M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7.5 8.5a7.5 7.5 0 0 1 15 0',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  flag: 'M5 21V4m0 1h11l-2 4 2 4H5',
  upload: 'M12 16V5m0 0-4 4m4-4 4 4M5 19h14',
  plus: 'M12 5v14M5 12h14',
} as const;

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cx('h-5 w-5 shrink-0', className)} aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
