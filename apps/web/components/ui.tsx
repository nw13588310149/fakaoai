'use client';

import { useEffect } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

/*
 * 按钮：有「按下去」的手感。底下一道深色的边是用阴影画的，按下时按钮往下沉、这道边变薄。
 * 颜色分工：靛蓝 = 主要动作；绿 = 答对以后继续；红 = 答错以后继续、删除；琥珀 = 抽查和奖励；白 = 次要动作。
 */
type Variant = 'primary' | 'success' | 'danger' | 'warning' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const PRESS = 'active:translate-y-[3px] disabled:translate-y-0';
const VARIANT: Record<Variant, string> = {
  primary: cx(PRESS, 'bg-indigo-600 text-white shadow-[0_4px_0_0_#3730a3] hover:bg-indigo-500 active:shadow-[0_1px_0_0_#3730a3]', 'disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-[0_4px_0_0_#cbd5e1]'),
  success: cx(PRESS, 'bg-emerald-500 text-white shadow-[0_4px_0_0_#047857] hover:bg-emerald-400 active:shadow-[0_1px_0_0_#047857]'),
  danger: cx(PRESS, 'bg-rose-500 text-white shadow-[0_4px_0_0_#be123c] hover:bg-rose-400 active:shadow-[0_1px_0_0_#be123c]'),
  warning: cx(PRESS, 'bg-amber-400 text-slate-900 shadow-[0_4px_0_0_#b45309] hover:bg-amber-300 active:shadow-[0_1px_0_0_#b45309]'),
  secondary: cx(PRESS, 'bg-white text-slate-700 ring-2 ring-inset ring-slate-200 shadow-[0_4px_0_0_#e2e8f0] hover:bg-slate-50 active:shadow-[0_1px_0_0_#e2e8f0]', 'disabled:text-slate-400'),
  ghost: 'text-slate-600 hover:bg-slate-200/60 disabled:text-slate-400',
};
const SIZE: Record<Size, string> = {
  sm: 'h-10 rounded-xl px-4 text-sm',
  md: 'h-12 rounded-2xl px-5 text-[15px]',
  lg: 'h-14 rounded-2xl px-7 text-base',
};

/** 按钮的样式。链接要做成按钮的样子时也用它 */
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', className?: string): string =>
  cx(
    'inline-flex shrink-0 select-none items-center justify-center gap-2 font-bold transition-[transform,box-shadow,background-color] duration-100',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed',
    SIZE[size],
    VARIANT[variant],
    className,
  );

export function Button({ variant = 'primary', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" {...rest} className={buttonClass(variant, size, className)} />;
}

export type Tone = 'slate' | 'indigo' | 'amber' | 'emerald' | 'rose' | 'violet';

const TONE: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  amber: 'bg-amber-100 text-amber-900',
  emerald: 'bg-emerald-100 text-emerald-800',
  rose: 'bg-rose-100 text-rose-800',
  violet: 'bg-violet-100 text-violet-800',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold', TONE[tone])}>{children}</span>;
}

const CARD_EDGE = {
  none: 'border border-slate-200/80',
  indigo: 'border-2 border-indigo-400',
  amber: 'border-2 border-amber-300',
  emerald: 'border-2 border-emerald-300',
};

/** 卡片。accent = 用粗一点的彩色边框强调（正在刷的题库、该抽查了） */
export function Card({ className, accent = 'none', children }: { className?: string; accent?: keyof typeof CARD_EDGE; children: ReactNode }) {
  return <section className={cx('rounded-3xl bg-white p-5 shadow-[0_2px_0_0_rgba(15,23,42,0.04)] sm:p-6', CARD_EDGE[accent], className)}>{children}</section>;
}

/** 页面容器：手机上左右留 16，电脑上居中。withBar = 底部有固定的操作条，要让出位置 */
export function Page({ wide, withBar, children }: { wide?: boolean; withBar?: boolean; children: ReactNode }) {
  return <main className={cx('mx-auto w-full px-4 pt-5 sm:px-6 sm:pt-8', wide ? 'max-w-6xl' : 'max-w-2xl', withBar ? 'pb-56' : 'pb-10')}>{children}</main>;
}

/** 页面标题：每页一个，右边可以放一个小操作 */
export function PageTitle({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-extrabold leading-9 tracking-tight text-slate-900">{title}</h1>
        {sub ? <p className="mt-0.5 text-sm leading-6 text-slate-500">{sub}</p> : null}
      </div>
      {action}
    </header>
  );
}

/** 贴在屏幕底部的操作条：拇指够得着，电脑上也始终看得见。tone 决定底色（答对绿、答错红、蒙对黄） */
export function ActionBar({ wide, tone = 'plain', children }: { wide?: boolean; tone?: 'plain' | 'right' | 'wrong' | 'guess'; children: ReactNode }) {
  const look = { plain: 'border-slate-200 bg-white/95', right: 'border-emerald-200 bg-emerald-50', wrong: 'border-rose-200 bg-rose-50', guess: 'border-amber-200 bg-amber-50' }[tone];
  return (
    <div className={cx('fixed inset-x-0 bottom-0 z-20 border-t-2 backdrop-blur', look, tone === 'plain' ? '' : 'animate-sheet')}>
      <div className={cx('mx-auto w-full px-4 pt-4 sm:px-6', wide ? 'max-w-6xl' : 'max-w-2xl')} style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        {children}
      </div>
    </div>
  );
}

const BAR_FILL = { indigo: 'from-indigo-500 to-violet-500', emerald: 'from-emerald-400 to-emerald-500', amber: 'from-amber-300 to-amber-500' };

export function ProgressBar({ done, total, tone = 'indigo', thick }: { done: number; total: number; tone?: keyof typeof BAR_FILL; thick?: boolean }) {
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-slate-200', thick ? 'h-4' : 'h-2.5')} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <div className={cx('relative h-full rounded-full bg-gradient-to-r transition-[width] duration-700 ease-out', BAR_FILL[tone])} style={{ width: `${percent}%` }}>
        {thick && percent > 8 ? <span aria-hidden className="absolute inset-x-2 top-[3px] h-[3px] rounded-full bg-white/35" /> : null}
      </div>
    </div>
  );
}

/** 环形进度：中间放最要紧的那个数 */
export function Ring({ done, total, tone = 'indigo', size = 144, stroke = 10, children }: { done: number; total: number; tone?: 'indigo' | 'emerald' | 'amber'; size?: number; stroke?: number; children?: ReactNode }) {
  const r = 60 - stroke / 2 - 2;
  const around = 2 * Math.PI * r;
  const part = total > 0 ? Math.min(1, done / total) : 0;
  const color = { indigo: 'stroke-indigo-600', emerald: 'stroke-emerald-500', amber: 'stroke-amber-400' }[tone];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200" />
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={around} strokeDashoffset={around * (1 - part)} className={cx('transition-[stroke-dashoffset] duration-700 ease-out', color)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** 弹层：手机上从底部升起，电脑上居中。点遮罩、按 Esc、点关闭都能关 */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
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
      <button type="button" aria-label="关闭" className="absolute inset-0 animate-fade bg-slate-900/45" onClick={onClose} />
      <div
        className={cx('relative max-h-[90dvh] w-full animate-sheet overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-2xl sm:rounded-[28px] sm:p-6', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
        style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
      >
        <span aria-hidden className="mx-auto mb-3 block h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 text-lg font-extrabold leading-7 text-slate-900">{title}</h2>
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
      <h2 className="text-lg font-extrabold leading-7 text-slate-900">{title}</h2>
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
        'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
        active ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 ring-2 ring-inset ring-slate-200 hover:bg-slate-50',
      )}
    >
      {children}
    </button>
  );
}

/** 几选一（每日目标、一局题数） */
export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex min-h-14 flex-col items-center justify-center rounded-2xl px-2 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
              on ? 'bg-indigo-50 text-indigo-800 ring-2 ring-inset ring-indigo-500' : 'bg-white text-slate-700 ring-2 ring-inset ring-slate-200 hover:bg-slate-50',
            )}
          >
            <span className="text-[15px] font-bold tabular-nums">{o.label}</span>
            {o.hint ? <span className={cx('text-xs', on ? 'text-indigo-600' : 'text-slate-500')}>{o.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** 开关 */
export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-slate-900">{label}</span>
        {hint ? <span className="block text-xs leading-5 text-slate-500">{hint}</span> : null}
      </span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-emerald-500' : 'bg-slate-300')}>
        <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left]', checked ? 'left-6' : 'left-1')} />
      </span>
    </button>
  );
}

/* 图标：都是 24 格的线条图；solid 的是实心（星、火苗、闪电这些奖励类的） */
const ICONS = {
  map: { d: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14' },
  review: { d: 'M4 12a8 8 0 0 1 13.7-5.7L20 8m0-4v4h-4m4 4a8 8 0 0 1-13.7 5.7L4 16m0 4v-4h4' },
  list: { d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
  folder: { d: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  user: { d: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7.5 8.5a7.5 7.5 0 0 1 15 0' },
  back: { d: 'M15 5l-7 7 7 7' },
  next: { d: 'M9 5l7 7-7 7' },
  down: { d: 'M6 9l6 6 6-6' },
  close: { d: 'M6 6l12 12M18 6 6 18' },
  check: { d: 'M5 12.5l4.5 4.5L19 7.5' },
  flag: { d: 'M5 21V4m0 1h11l-2 4 2 4H5' },
  upload: { d: 'M12 16V5m0 0-4 4m4-4 4 4M5 19h14' },
  plus: { d: 'M12 5v14M5 12h14' },
  book: { d: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zm0 13a3 3 0 0 1 3-3h10' },
  clock: { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-14v5l3 2' },
  calendar: { d: 'M5 6h14v14H5V6zm0 4h14M9 4v4m6-4v4' },
  target: { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2z' },
  shield: { d: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3zm-3 9 2 2 4-4' },
  trophy: { d: 'M8 4h8v5a4 4 0 0 1-8 0V4zm0 1.5H5A3 3 0 0 0 8 9m8-3.5h3A3 3 0 0 1 16 9m-4 4v4m-4 3h8m-6 0v-3h4v3' },
  lock: { d: 'M7 11V8a5 5 0 0 1 10 0v3m-11 0h12v9H6v-9z' },
  sound: { d: 'M4 10v4h3l5 4V6l-5 4H4zm12-1a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12' },
  info: { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-10v6m0-9.5v.01' },
  star: { d: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.200-6.500L2.500 9.400l6.600-.900L12 2.500z', solid: true },
  flame: { d: 'M12 2.500c.500 3.500 5 5.500 5 11a5 5 0 0 1-10 0c0-1.800.700-3.200 1.700-4.300.200 1.500.900 2.400 1.800 2.800C10 8.500 10.500 5 12 2.500z', solid: true },
  bolt: { d: 'M13 2 4 14h6l-1 8 9-12h-6l1-8z', solid: true },
  sparkle: { d: 'M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800L12 3z', solid: true },
  play: { d: 'M8 5v14l11-7L8 5z', solid: true },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const icon: { d: string; solid?: boolean } = ICONS[name];
  return (
    <svg viewBox="0 0 24 24" fill={icon.solid ? 'currentColor' : 'none'} stroke={icon.solid ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cx('h-5 w-5 shrink-0', className)} aria-hidden>
      <path d={icon.d} />
    </svg>
  );
}
