import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-slate-300',
  secondary: 'bg-white text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-200/70 active:bg-slate-200',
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

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 sm:p-6', className)}>{children}</section>;
}

/** 页面容器：手机上左右留 16，电脑上居中；底部给固定的操作条让出位置 */
export function Page({ wide, withBar, children }: { wide?: boolean; withBar?: boolean; children: ReactNode }) {
  return (
    <main className={cx('mx-auto w-full px-4 pt-4 sm:px-6 sm:pt-8', wide ? 'max-w-6xl' : 'max-w-2xl', withBar ? 'pb-36' : 'pb-16')}>{children}</main>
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
      <div className={cx('h-full rounded-full transition-[width] duration-300', tone === 'emerald' ? 'bg-emerald-500' : 'bg-indigo-600')} style={{ width: `${percent}%` }} />
    </div>
  );
}
