'use client';

import { useEffect, useRef, useState } from 'react';
import type { Badge as BadgeDef, Gain } from '@/lib/profile';
import { cx, Icon } from './ui';

/*
 * 动效。原则：只在「有事发生」的时候动（答对、掌握一个考点、清完一轮、数字变了），动完就停，不做循环的装饰动画。
 * 系统开了「减少动态效果」时全部直接到位。
 */

const reducedMotion = (): boolean => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 彩纸：只在清完一轮、完美一组这类大事上用。颜色是品牌色：朱砂红、墨、金、绿 */
export function Confetti({ pieces = 90 }: { pieces?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reducedMotion()) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    const colors = ['#e5484d', '#e5484d', dark ? '#f3f4f6' : '#111827', '#f0a020', '#16a34a', '#9ca3af'];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const power = Math.min(1.2, Math.max(0.75, h / 800));
    const parts = Array.from({ length: pieces }, (_, i) => {
      const left = i % 2 === 0;
      const angle = (left ? -Math.PI / 3 : (-2 * Math.PI) / 3) + (Math.random() - 0.5) * 0.9;
      const speed = (8 + Math.random() * 9) * power;
      return { x: left ? w * 0.12 : w * 0.88, y: h * 0.78, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: 5 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.36, color: colors[i % colors.length], shape: i % 3 };
    });
    const started = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const elapsed = t - started;
      ctx.clearRect(0, 0, w, h);
      if (elapsed > 2400) return;
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - 1500) / 900);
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

/** 数字从 from 涨到 to */
export function useCountUp(to: number, from = 0, ms = 800): number {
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

/** 一个考点的星星：掌握 1 颗，隔天抽查过关 2 颗，抽查过了三次 3 颗 */
export function Stars({ count, size = 'md', pop }: { count: number; size?: 'sm' | 'md' | 'lg'; pop?: boolean }) {
  const dim = { sm: 'h-3.5 w-3.5', md: 'h-[18px] w-[18px]', lg: 'h-7 w-7' }[size];
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${count} 颗星，满分 3 颗`} data-stars={count}>
      {[1, 2, 3].map((n) => (
        <Icon key={n} name="star" filled={n <= count} className={cx(dim, n <= count ? 'text-gold' : 'text-line-strong', pop && n === count ? 'animate-pop' : '')} />
      ))}
    </span>
  );
}

/** 这一题拿了多少经验值 */
export function GainChips({ gain }: { gain: Gain }) {
  return (
    <span className="num inline-flex items-center gap-1 text-xs font-medium text-ink-3" data-gain={gain.xp} title={gain.parts.map((p) => `${p.label} +${p.xp}`).join('，')}>
      <Icon name="bolt" className="h-3.5 w-3.5 text-gold" filled />
      经验 +{gain.xp}
    </span>
  );
}

/** 连着确定地答对了几题（两题起显示） */
export function Combo({ count }: { count: number }) {
  if (count < 2) return null;
  return (
    <span key={count} data-combo={count} className="num inline-flex h-7 animate-pop items-center gap-1 rounded-full bg-gold-soft px-2.5 text-xs font-semibold text-gold-ink">
      <Icon name="flame" className="h-3.5 w-3.5 text-gold" filled />
      连对 {count}
    </span>
  );
}

const BADGE_ICON: Record<BadgeDef['icon'], 'star' | 'trophy' | 'flame' | 'bolt' | 'shield' | 'target' | 'upload' | 'flag'> = {
  star: 'star',
  trophy: 'trophy',
  flame: 'flame',
  bolt: 'bolt',
  shield: 'shield',
  target: 'target',
  upload: 'upload',
  flag: 'flag',
};

/** 成就章：拿到的是朱砂红圆章，没拿到的是灰色的锁 */
export function BadgeMedal({ badge, got, pop, size = 'md' }: { badge: BadgeDef; got: boolean; pop?: boolean; size?: 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  return (
    <span data-badge={badge.id} data-got={got} className={cx('flex shrink-0 items-center justify-center rounded-full', dim, got ? 'bg-brand-soft text-brand ring-1 ring-inset ring-brand-line' : 'bg-sunken text-ink-4', pop ? 'animate-pop' : '')}>
      <Icon name={got ? BADGE_ICON[badge.icon] : 'lock'} className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} />
      {/* 图标对读屏是隐藏的：拿没拿到要用文字说出来 */}
      <span className="sr-only">{got ? '已获得' : '还没拿到'}</span>
    </span>
  );
}

/** 掌握一个考点、清完一轮时盖下来的朱砂印章，盖完自己淡出 */
export function SealStamp({ text, sub }: { text: string; sub?: string }) {
  return (
    <div aria-hidden data-mastered data-stamp className="pointer-events-none fixed inset-0 z-[55] flex animate-seal-out items-center justify-center">
      <div className="animate-stamp rounded-2xl border-[4px] border-brand bg-surface/92 p-1.5 text-center text-brand shadow-pop backdrop-blur-[2px]">
        <div className="rounded-xl border border-brand/40 px-6 py-3.5">
          <span className="seal-glyph block text-5xl tracking-[0.12em]">{text}</span>
          {sub ? <span className="mt-2 block text-xs font-semibold tracking-[0.3em]">{sub}</span> : null}
        </div>
      </div>
    </div>
  );
}
