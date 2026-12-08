'use client';

import { useEffect, useRef, useState } from 'react';
import type { Badge as BadgeDef, Gain } from '@/lib/profile';
import { cx, Icon } from './ui';

/*
 * 激励效果：彩纸、数字滚动、星星、经验值标签、成就徽章。
 * 只在真有进展的时候出现（答对、消灭考点、清零、升级），答错时不放烟花。系统设了「减少动态效果」就不动。
 */

const reducedMotion = (): boolean => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#ec4899', '#0ea5e9', '#a855f7'];

/** 彩纸：从屏幕下方两侧喷出来，落下去，两秒多结束。pieces 越多越隆重（消灭考点少一点，清零多一点） */
export function Confetti({ pieces = 120 }: { pieces?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reducedMotion()) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const power = Math.min(1.25, Math.max(0.75, h / 800));
    const parts = Array.from({ length: pieces }, (_, i) => {
      const left = i % 2 === 0;
      const angle = (left ? -Math.PI / 3 : (-2 * Math.PI) / 3) + (Math.random() - 0.5) * 1.0;
      const speed = (9 + Math.random() * 10) * power;
      return { x: left ? w * 0.1 : w * 0.9, y: h * 0.8, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: 6 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, color: COLORS[i % COLORS.length], shape: i % 3 };
    });
    const started = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const elapsed = t - started;
      ctx.clearRect(0, 0, w, h);
      if (elapsed > 2600) return;
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - 1700) / 900);
      for (const p of parts) {
        p.vy += 0.3;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 0) ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        else if (p.shape === 1) ctx.fillRect(-p.size / 2, -p.size / 6, p.size, p.size / 3);
        else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pieces]);
  return <canvas ref={ref} aria-hidden data-confetti className="pointer-events-none fixed inset-0 z-50 h-full w-full" />;
}

/** 数字从 from 滚到 to（先快后慢） */
export function useCountUp(to: number, from = 0, ms = 900): number {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (reducedMotion() || to === from) {
      setValue(to);
      return;
    }
    const started = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - started) / ms);
      setValue(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, from, ms]);
  return value;
}

export function CountUp({ to, from = 0, ms }: { to: number; from?: number; ms?: number }) {
  return <>{useCountUp(to, from, ms)}</>;
}

/** 三颗星：拿到的是金色，没拿到的是灰色。pop = 最后拿到的那颗弹出来 */
export function Stars({ count, size = 'md', pop }: { count: number; size?: 'sm' | 'md' | 'lg'; pop?: boolean }) {
  const dim = { sm: 'h-3.5 w-3.5', md: 'h-5 w-5', lg: 'h-9 w-9' }[size];
  return (
    <span className="inline-flex items-end gap-0.5" role="img" aria-label={`${count} 颗星，满分 3 颗`} data-stars={count}>
      {[1, 2, 3].map((n) => (
        <Icon key={n} name="star" className={cx(dim, n === 2 && size === 'lg' ? '-translate-y-2' : '', n <= count ? 'text-amber-400' : 'text-slate-200', pop && n === count ? 'animate-pop' : '')} />
      ))}
    </span>
  );
}

/** 这一题的经验值：总数，加上怎么来的 */
export function GainChips({ gain, light }: { gain: Gain; light?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-gain={gain.xp}>
      <span className={cx('inline-flex h-7 animate-float items-center gap-1 rounded-full px-2.5 text-sm font-extrabold tabular-nums', light ? 'bg-white/25 text-white' : 'bg-violet-100 text-violet-800')}>
        <Icon name="bolt" className="h-4 w-4" />+{gain.xp}
      </span>
      {gain.parts.length > 1
        ? gain.parts.map((p) => (
            <span key={p.label} className={cx('text-xs font-semibold', light ? 'text-white/85' : 'text-slate-500')}>
              {p.label} +{p.xp}
            </span>
          ))
        : null}
    </span>
  );
}

/** 连对：两题以上才显示，火苗会晃 */
export function Combo({ count }: { count: number }) {
  if (count < 2) return null;
  return (
    <span key={count} data-combo={count} className="inline-flex h-8 animate-pop items-center gap-1 rounded-full bg-orange-100 px-2.5 text-sm font-extrabold tabular-nums text-orange-700">
      <Icon name="flame" className="h-4 w-4 animate-wiggle text-orange-500" />
      连对 {count}
    </span>
  );
}

const BADGE_TINT: Record<BadgeDef['icon'], string> = {
  star: 'from-amber-300 to-amber-500 text-white',
  flame: 'from-orange-400 to-rose-500 text-white',
  bolt: 'from-violet-400 to-indigo-600 text-white',
  trophy: 'from-yellow-300 to-amber-500 text-white',
  target: 'from-emerald-400 to-teal-600 text-white',
  shield: 'from-sky-400 to-indigo-500 text-white',
  flag: 'from-rose-400 to-pink-600 text-white',
  upload: 'from-teal-400 to-emerald-600 text-white',
};

/** 成就徽章：拿到的是彩色，没拿到的是灰色带锁 */
export function BadgeMedal({ badge, got, pop, size = 'md' }: { badge: BadgeDef; got: boolean; pop?: boolean; size?: 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'h-16 w-16' : 'h-14 w-14';
  return (
    <span
      data-badge={badge.id}
      data-got={got}
      className={cx(
        'flex shrink-0 items-center justify-center rounded-full',
        dim,
        got ? cx('bg-gradient-to-br shadow-[0_3px_0_0_rgba(15,23,42,0.18)] ring-4 ring-white', BADGE_TINT[badge.icon]) : 'bg-slate-100 text-slate-300 ring-2 ring-inset ring-slate-200',
        pop ? 'animate-pop' : '',
      )}
    >
      <Icon name={got ? badge.icon : 'lock'} className={size === 'lg' ? 'h-8 w-8' : 'h-7 w-7'} />
    </span>
  );
}
