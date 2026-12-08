'use client';

import { useEffect, useId, useState } from 'react';
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Award,
  Bookmark,
  BookOpen,
  BookText,
  Calendar,
  Bell,
  CalendarCheck,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleX,
  ClipboardList,
  Clock,
  Crosshair,
  Database,
  Download,
  FileText,
  FileX,
  Flag,
  Flame,
  FolderOpen,
  Home,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  Lightbulb,
  List,
  ListChecks,
  Lock,
  MessageSquareMore,
  Monitor,
  Moon,
  MoreHorizontal,
  Palette,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareX,
  Star,
  Sun,
  Target,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  User,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import { twMerge } from 'tailwind-merge';
import { useThemeMode } from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';

/*
 * 1.0 版的基础组件：黑白加朱砂红，纯色、细边框、弱阴影、线性图标。
 * 颜色只用 globals.css 里的变量，组件里不写死色值，深色主题跟着变量走。
 */

export const cx = (...parts: (string | false | null | undefined)[]): string => twMerge(clsx(parts));

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

/* ---------- 按钮 ---------- */

type Variant = 'primary' | 'dark' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'warning';
type Size = 'sm' | 'md' | 'lg' | 'xl';

const BUTTON_BASE = cx(
  'inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap font-semibold',
  'transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 active:scale-[0.98]',
  'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-sunken disabled:text-ink-4 disabled:shadow-none disabled:active:scale-100',
  FOCUS,
);

const BUTTON_VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-brand-fg shadow-cta hover:bg-brand-strong hover:-translate-y-px',
  dark: 'bg-inverse text-inverse-fg hover:opacity-90 hover:-translate-y-px',
  secondary: 'border border-line-strong bg-surface text-ink hover:border-ink-4 hover:bg-sunken',
  outline: 'border border-brand-line bg-surface text-brand-ink hover:border-brand hover:bg-brand-soft',
  ghost: 'text-ink-2 hover:bg-sunken hover:text-ink',
  danger: 'bg-bad text-white hover:bg-brand-strong',
  success: 'bg-ok text-white hover:brightness-95',
  warning: 'bg-warn text-white hover:brightness-95',
};

const BUTTON_SIZE: Record<Size, string> = {
  sm: 'h-9 rounded-lg px-3.5 text-[13px]',
  md: 'h-11 rounded-xl px-5 text-[15px]',
  lg: 'h-12 rounded-xl px-6 text-base',
  xl: 'h-14 rounded-2xl px-7 text-[17px]',
};

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', className?: string): string => cx(BUTTON_BASE, BUTTON_VARIANT[variant], BUTTON_SIZE[size], className);

export function Button({ variant = 'primary', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" {...rest} className={buttonClass(variant, size, className)} />;
}

export function IconButton({ label, icon, className, size = 'md', active, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { label: string; icon: IconName; size?: 'sm' | 'md'; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors active:scale-95',
        active ? 'text-brand' : 'text-ink-2 hover:bg-sunken hover:text-ink',
        size === 'sm' ? 'h-9 w-9' : 'h-11 w-11',
        FOCUS,
        className,
      )}
    >
      <Icon name={icon} filled={active} />
    </button>
  );
}

/* ---------- 标签 ---------- */

export type Tone = 'neutral' | 'brand' | 'ok' | 'bad' | 'warn' | 'gold';

const TONE: Record<Tone, string> = {
  neutral: 'bg-sunken text-ink-2',
  brand: 'bg-brand-soft text-brand-ink',
  ok: 'bg-ok-soft text-ok-ink',
  bad: 'bg-bad-soft text-bad-ink',
  warn: 'bg-warn-soft text-warn-ink',
  gold: 'bg-gold-soft text-gold-ink',
};

export function Badge({ tone = 'neutral', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cx('inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium', TONE[tone], className)}>{children}</span>;
}

/* ---------- 卡片和页面容器 ---------- */

export function Card({ className, pad = true, children, ...rest }: { className?: string; pad?: boolean; children: ReactNode } & Record<`data-${string}`, unknown>) {
  return (
    <section {...rest} className={cx('rounded-2xl border border-line bg-surface shadow-card', pad ? 'p-5 sm:p-6' : '', className)}>
      {children}
    </section>
  );
}

const WIDTH = { narrow: 'max-w-2xl', normal: 'max-w-4xl', wide: 'max-w-[1120px]' };

export function Page({ wide, width, withBar, className, children }: { wide?: boolean; width?: keyof typeof WIDTH; withBar?: boolean; className?: string; children: ReactNode }) {
  const w = width ?? (wide ? 'wide' : 'narrow');
  return <main className={cx('mx-auto w-full animate-rise px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8', WIDTH[w], withBar ? 'pb-40' : 'pb-10', className)}>{children}</main>;
}

/** 页头的返回链接：点击区域至少 40 像素高 */
export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} className={cx('-ml-2 mb-1 inline-flex h-10 items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-ink-3 transition-colors hover:bg-sunken hover:text-ink', FOCUS, className)}>
      <Icon name="back" className="h-4 w-4" />
      {children}
    </a>
  );
}

export function PageTitle({ title, sub, action, back }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-5 lg:mb-6">
      {back ? <BackLink href={back.href}>{back.label}</BackLink> : null}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-9 tracking-tight text-ink lg:text-[28px]">{title}</h1>
          {sub ? <p className="mt-0.5 text-sm leading-6 text-ink-3">{sub}</p> : null}
        </div>
        {action}
      </div>
    </header>
  );
}

export function SectionTitle({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="text-base font-bold leading-6 text-ink">{title}</h2>
      {action}
    </div>
  );
}

/** 标题右边的「查看全部」这类小链接 */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={cx('-mr-1 inline-flex h-8 items-center gap-0.5 rounded-lg px-1.5 text-[13px] font-medium text-ink-3 transition-colors hover:text-brand-ink', FOCUS)}>
      {children}
      <Icon name="next" className="h-4 w-4" />
    </a>
  );
}

/** 贴在屏幕底部的操作区（答题页的提交、下一题） */
export function ActionBar({ width = 'narrow', children }: { width?: 'narrow' | 'mid' | 'wide'; children: ReactNode }) {
  const max = { narrow: 'max-w-2xl', mid: 'max-w-3xl', wide: 'max-w-[1120px]' }[width];
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur-sm">
      <div className={cx('mx-auto w-full px-4 pt-3 sm:px-6', max)} style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        {children}
      </div>
    </div>
  );
}

/* ---------- 进度 ---------- */

/** 进场的第一帧是 false，下一帧变 true：进度条、进度环用它从零长到实际的值 */
function useEntered(): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(id);
  }, []);
  return entered;
}

type BarTone = 'brand' | 'ok' | 'bad' | 'warn' | 'gold' | 'ink' | 'muted';
const BAR_FILL: Record<BarTone, string> = { brand: 'bg-brand', ok: 'bg-ok', bad: 'bg-bad', warn: 'bg-warn', gold: 'bg-gold', ink: 'bg-ink', muted: 'bg-line-strong' };

export function ProgressBar({ done, total, tone = 'brand', thick, className, label }: { done: number; total: number; tone?: BarTone; thick?: boolean; className?: string; label?: string }) {
  const entered = useEntered();
  const percent = total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} className={cx('w-full overflow-hidden rounded-full bg-sunken', thick ? 'h-2.5' : 'h-1.5', className)}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out-soft', BAR_FILL[tone])} style={{ width: `${entered ? percent : 0}%` }} />
    </div>
  );
}

/** 几段拼成的进度条（已掌握 / 进行中 / 答错） */
export function SegBar({ parts, total, height = 'h-1.5', label }: { parts: { value: number; tone: BarTone }[]; total?: number; height?: string; label?: string }) {
  const sum = total ?? parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className={cx('flex w-full overflow-hidden rounded-full bg-sunken', height)} role="img" aria-label={label}>
      {parts
        .filter((p) => p.value > 0 && sum > 0)
        .map((p, i) => (
          <span key={i} className={cx('h-full transition-[width] duration-700 ease-out-soft', BAR_FILL[p.tone])} style={{ width: `${(p.value / sum) * 100}%` }} />
        ))}
    </div>
  );
}

const RING_STROKE: Record<BarTone, string> = { brand: 'stroke-brand', ok: 'stroke-ok', bad: 'stroke-bad', warn: 'stroke-warn', gold: 'stroke-gold', ink: 'stroke-ink', muted: 'stroke-line-strong' };

export function Ring({ done, total, tone = 'brand', size = 96, stroke = 10, children }: { done: number; total: number; tone?: BarTone; size?: number; stroke?: number; children?: ReactNode }) {
  const entered = useEntered();
  const r = 60 - stroke / 2 - 1;
  const around = 2 * Math.PI * r;
  const part = entered && total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth={stroke} className="stroke-sunken" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={around}
          strokeDashoffset={around * (1 - part)}
          className={cx('transition-[stroke-dashoffset] duration-1000 ease-out-soft', RING_STROKE[tone])}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* ---------- 弹层 ---------- */

/** 手机上从底部升起，电脑上居中 */
export function Dialog({ title, onClose, children, wide, tall }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; tall?: boolean }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade bg-black/45 backdrop-blur-[2px]" />
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cx(
              'scroll-thin relative flex max-h-[90dvh] w-full animate-sheet flex-col overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 shadow-pop focus:outline-none sm:rounded-2xl sm:p-6',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
              tall ? 'h-[86dvh] sm:h-[72dvh]' : '',
            )}
            style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
          >
            <span aria-hidden className="mx-auto mb-3 block h-1 w-9 shrink-0 rounded-full bg-line-strong sm:hidden" />
            <div className="flex shrink-0 items-start gap-3">
              <DialogPrimitive.Title className="min-w-0 flex-1 text-lg font-bold leading-7 text-ink">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <IconButton label="关闭" icon="close" size="sm" className="-mr-2 -mt-1" />
              </DialogPrimitive.Close>
            </div>
            <div className={cx('mt-3', tall ? 'min-h-0 flex-1' : '')}>{children}</div>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------- 空状态、提示、骨架、数字 ---------- */

export function Empty({ title, icon = 'book', children, action, bare, art = true }: { title: string; icon?: IconName; children?: ReactNode; action?: ReactNode; bare?: boolean; art?: boolean }) {
  const body = (
    <div className="mx-auto flex max-w-sm flex-col items-center py-6 text-center">
      {art ? (
        <div aria-hidden className={cx('overflow-hidden rounded-2xl border border-line bg-paper shadow-card', bare ? 'w-36' : 'w-44')}>
          <img src="/assets/v1/editorial-empty-study.jpg" alt="" className="editorial-paper-art aspect-[4/3] w-full object-cover" />
        </div>
      ) : (
        <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-sunken text-ink-4">
          <Icon name={icon} className="h-6 w-6" />
        </span>
      )}
      <h2 className="mt-4 text-base font-bold leading-6 text-ink">{title}</h2>
      {children ? <div className="mt-1.5 text-sm leading-6 text-ink-3">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
  return bare ? body : <Card>{body}</Card>;
}

const NOTICE: Record<'info' | 'warn' | 'bad' | 'ok', { box: string; icon: IconName; iconColor: string }> = {
  info: { box: 'border-line bg-sunken/70 text-ink-2', icon: 'info', iconColor: 'text-ink-3' },
  warn: { box: 'border-warn-line bg-warn-soft text-warn-ink', icon: 'warn', iconColor: 'text-warn' },
  bad: { box: 'border-bad-line bg-bad-soft text-bad-ink', icon: 'warn', iconColor: 'text-bad' },
  ok: { box: 'border-ok-line bg-ok-soft text-ok-ink', icon: 'checkCircle', iconColor: 'text-ok' },
};

export function Notice({ tone = 'info', title, children, className, ...rest }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; title?: string; children?: ReactNode; className?: string } & Record<`data-${string}`, unknown>) {
  const look = NOTICE[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'note'} {...rest} className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-6', look.box, className)}>
      <Icon name={look.icon} className={cx('mt-[3px] h-[18px] w-[18px]', look.iconColor)} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('skeleton animate-shimmer rounded-2xl', className)} />;
}

export function Stat({ label, value, unit, hint, tone = 'ink', className }: { label: string; value: ReactNode; unit?: string; hint?: ReactNode; tone?: 'ink' | 'ok' | 'bad' | 'warn' | 'brand'; className?: string }) {
  const color = { ink: 'text-ink', ok: 'text-ok-ink', bad: 'text-bad-ink', warn: 'text-warn-ink', brand: 'text-brand-ink' }[tone];
  return (
    <div className={cx('rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-card', className)}>
      <p className={cx('num text-2xl font-bold leading-8 tracking-tight', color)}>
        {value}
        {unit ? <span className="ml-1 text-xs font-medium text-ink-3">{unit}</span> : null}
      </p>
      <p className="mt-0.5 text-xs text-ink-3">{label}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-4">{hint}</p> : null}
    </div>
  );
}

/* ---------- 表单、筛选、分段、开关 ---------- */

export const inputClass =
  'block w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-[15px] leading-6 text-ink placeholder:text-ink-4 transition-[border-color,box-shadow] focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15';

export function SearchInput({ value, onChange, placeholder, label, className }: { value: string; onChange: (value: string) => void; placeholder: string; label: string; className?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-4" />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx(inputClass, 'h-11 py-0 pl-10 pr-10 text-sm')}
      />
      {value ? <IconButton label="清除" icon="close" size="sm" onClick={() => onChange('')} className="absolute right-1 top-1/2 -translate-y-1/2" /> : null}
    </div>
  );
}

/** 筛选用的小胶囊：选中是朱砂红底 */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors active:scale-[0.97]',
        FOCUS,
        active ? 'bg-brand text-brand-fg' : 'border border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

/** 设置里几选一的大按钮 */
export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (value: T) => void }) {
  const groupId = useId();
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
              'relative flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors active:scale-[0.98]',
              FOCUS,
              on ? 'border-transparent text-brand-ink' : 'border-line bg-surface text-ink hover:border-line-strong',
            )}
          >
            {on ? (
              <motion.span
                layoutId={`seg-${groupId}`}
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                className="pointer-events-none absolute inset-0 rounded-xl border border-brand bg-brand-soft"
              />
            ) : null}
            <span className="num relative text-[15px] font-semibold">{o.label}</span>
            {o.hint ? <span className={cx('relative text-xs', on ? 'text-brand-ink/80' : 'text-ink-3')}>{o.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 分页签：灰底轨道，选中的那一页有一块会滑动的底。
 * tone = brand 时选中是朱砂红底白字（页面级的切换），plain 时是白底（卡片里的小切换）。
 */
export function Tabs<T extends string>({ label, value, tabs, onChange, tone = 'plain', className }: { label: string; value: T; tabs: { id: T; label: ReactNode; badge?: ReactNode }[]; onChange: (id: T) => void; tone?: 'brand' | 'plain'; className?: string }) {
  const groupId = useId();
  return (
    <div role="tablist" aria-label={label} className={cx('flex gap-1 rounded-xl bg-sunken p-1', className)}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            data-tab={t.id}
            onClick={() => onChange(t.id)}
            className={cx(
              'relative flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors',
              FOCUS,
              on ? (tone === 'brand' ? 'text-brand-fg' : 'text-ink') : 'text-ink-3 hover:text-ink',
            )}
          >
            {on ? (
              <motion.span
                layoutId={`tab-${groupId}`}
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                className={cx('pointer-events-none absolute inset-0 rounded-lg', tone === 'brand' ? 'bg-brand' : 'bg-surface shadow-card')}
              />
            ) : null}
            <span className="relative truncate">{t.label}</span>
            {t.badge ? <span className="relative">{t.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex w-full items-center gap-3 py-3.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {hint ? <span className="block text-xs leading-5 text-ink-3">{hint}</span> : null}
      </label>
      <SwitchPrimitive.Root id={id} checked={checked} onCheckedChange={onChange} className={cx('relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors', FOCUS, checked ? 'bg-ok' : 'bg-line-strong')}>
        <SwitchPrimitive.Thumb className="block h-[22px] w-[22px] translate-x-[3px] rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[23px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}

/** 列表里的一行：左边图标，中间标题和说明，右边的值和箭头。「我的」里的菜单、刷题页的入口都用它 */
export function ListRow({ href, onClick, icon, title, sub, value, active, tone = 'brand', ...rest }: { href?: string; onClick?: () => void; icon?: IconName; title: ReactNode; sub?: ReactNode; value?: ReactNode; active?: boolean; tone?: 'brand' | 'neutral' } & Record<`data-${string}`, unknown>) {
  const body = (
    <>
      {icon ? (
        <span aria-hidden className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tone === 'brand' ? 'bg-brand-soft text-brand' : 'bg-sunken text-ink-2')}>
          <Icon name={icon} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-6 text-ink">{title}</span>
        {sub ? <span className="block truncate text-[13px] leading-5 text-ink-3">{sub}</span> : null}
      </span>
      {value ? <span className="num shrink-0 text-[13px] text-ink-3">{value}</span> : null}
      <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
    </>
  );
  const look = cx('group flex min-h-16 w-full cursor-pointer items-center gap-3.5 px-4 py-3 text-left transition-colors sm:px-5', active ? 'max-lg:hover:bg-sunken/60 lg:bg-brand-soft/70' : 'hover:bg-sunken/60', 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand');
  if (href) {
    return (
      <a href={href} aria-current={active ? 'page' : undefined} {...rest} className={look}>
        {body}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} {...rest} className={look}>
      {body}
    </button>
  );
}

/* ---------- 品牌 ---------- */

/** 品牌标：朱砂红圆角方块里一架天平 */
export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span aria-hidden className={cx('inline-flex shrink-0 items-center justify-center rounded-[28%] bg-brand text-white', className)} style={{ width: size, height: size }}>
      <Scale strokeWidth={2} style={{ width: size * 0.58, height: size * 0.58 }} />
    </span>
  );
}

export function Wordmark({ size = 'md', sub }: { size?: 'sm' | 'md' | 'lg'; sub?: boolean }) {
  const text = { sm: 'text-base', md: 'text-lg', lg: 'text-2xl' }[size];
  return (
    <span className="inline-flex flex-col">
      <span className={cx('whitespace-nowrap font-bold tracking-tight text-ink', text)}>爱上法考</span>
      {sub ? <span className="text-[11px] leading-4 text-ink-3">AI 驱动的法考刷题与提分工具</span> : null}
    </span>
  );
}

/** 外观：浅色 / 深色 / 跟随系统 */
export function ThemeToggle() {
  const [mode, setMode] = useThemeMode();
  const items: { id: ThemeMode; icon: IconName; label: string }[] = [
    { id: 'light', icon: 'sun', label: '浅色' },
    { id: 'dark', icon: 'moon', label: '深色' },
    { id: 'system', icon: 'monitor', label: '跟随系统' },
  ];
  return (
    <div role="radiogroup" aria-label="外观" className="grid grid-cols-3 gap-2">
      {items.map((item) => {
        const on = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={on}
            data-theme-option={item.id}
            onClick={() => setMode(item.id)}
            className={cx(
              'flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-colors active:scale-[0.98]',
              FOCUS,
              on ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
            )}
          >
            <Icon name={item.icon} className="h-4 w-4" />
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- 图标 ---------- */

const ICONS = {
  home: Home,
  practice: BookOpen,
  wrong: SquareX,
  user: User,
  back: ChevronLeft,
  next: ChevronRight,
  down: ChevronDown,
  up: ChevronUp,
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  close: X,
  check: Check,
  checkCircle: CircleCheck,
  closeCircle: CircleX,
  flag: Flag,
  upload: Upload,
  download: Download,
  plus: Plus,
  book: BookOpen,
  bookText: BookText,
  clock: Clock,
  timer: Timer,
  calendar: Calendar,
  calendarCheck: CalendarCheck,
  bell: Bell,
  target: Target,
  crosshair: Crosshair,
  shield: ShieldCheck,
  trophy: Trophy,
  award: Award,
  lock: Lock,
  sound: Volume2,
  info: Info,
  warn: AlertTriangle,
  search: Search,
  sliders: SlidersHorizontal,
  settings: Settings,
  scale: Scale,
  trash: Trash2,
  edit: PenLine,
  message: MessageSquareMore,
  lightbulb: Lightbulb,
  more: MoreHorizontal,
  star: Star,
  bookmark: Bookmark,
  flame: Flame,
  bolt: Zap,
  sparkle: Sparkles,
  play: Play,
  stop: Square,
  sun: Sun,
  moon: Moon,
  monitor: Monitor,
  palette: Palette,
  list: List,
  listChecks: ListChecks,
  grid: LayoutGrid,
  layers: Layers,
  folder: FolderOpen,
  file: FileText,
  fileX: FileX,
  clipboard: ClipboardList,
  chart: ChartColumn,
  trend: TrendingUp,
  refresh: RefreshCw,
  review: RotateCcw,
  database: Database,
  keyboard: Keyboard,
} as const satisfies Record<string, ComponentType<{ className?: string; strokeWidth?: number }>>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className, filled }: { name: IconName; className?: string; filled?: boolean }) {
  const Comp = ICONS[name] as ComponentType<{ className?: string; strokeWidth?: number; fill?: string }>;
  return <Comp aria-hidden strokeWidth={1.9} fill={filled ? 'currentColor' : 'none'} className={cx('h-5 w-5 shrink-0', className)} />;
}
