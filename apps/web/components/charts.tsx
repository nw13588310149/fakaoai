'use client';

import type { DayPoint } from '@/lib/today';
import { cx } from './ui';

/*
 * 学习记录里的三张图。都是自己画的（几十行），没有引图表库。数据来自学习档案里每天的记录，没做题的日子就是空的。
 * 颜色用变量，深色主题跟着变。
 */

/** 每天做了几道题：浅红的柱子，今天那一根是朱砂红并标出数字 */
export function BarChart({ data, unit }: { data: DayPoint[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.answered));
  const total = data.reduce((n, d) => n + d.answered, 0);
  return (
    <div data-chart="bars" role="img" aria-label={`最近 ${data.length} 天一共做了 ${total} ${unit}`}>
      <div className="flex h-40 items-end gap-2 sm:gap-3">
        {data.map((d, i) => {
          /* 最高的柱子只到八成高，上面留给数字 */
          const h = d.answered ? Math.max(5, (d.answered / max) * 78) : 0;
          return (
            <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${d.label}：${d.answered} ${unit}`}>
              {d.today || d.answered === max ? (
                <span className={cx('num mb-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold', d.today ? 'bg-brand text-brand-fg' : 'text-ink-3', d.answered ? '' : 'opacity-0')}>
                  {d.answered}
                  {d.today ? ` ${unit}` : ''}
                </span>
              ) : null}
              <span
                className={cx('w-full max-w-10 origin-bottom animate-grow rounded-t-lg', d.today ? 'bg-brand' : 'bg-brand-line')}
                style={{ height: `${h}%`, animationDelay: `${i * 40}ms`, minHeight: d.answered ? undefined : 3, opacity: d.answered ? 1 : 0.35 }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 sm:gap-3">
        {data.map((d) => (
          <span key={d.key} className={cx('num min-w-0 flex-1 truncate text-center text-[11px]', d.today ? 'font-semibold text-brand-ink' : 'text-ink-4')}>
            {d.today ? '今天' : d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 正确率的走势：只连做过题的日子。不到两天有数据就不画线 */
export function TrendChart({ data }: { data: DayPoint[] }) {
  const W = 600;
  const H = 200;
  const pad = { left: 40, right: 44, top: 14, bottom: 26 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const x = (i: number): number => pad.left + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2);
  const y = (rate: number): number => pad.top + (1 - rate / 100) * innerH;
  const points = data.flatMap((d, i) => (d.rate === null ? [] : [{ x: x(i), y: y(d.rate), rate: d.rate, label: d.label }]));

  if (points.length < 2) {
    return (
      <div data-chart="trend-empty" className="flex h-40 items-center justify-center rounded-xl bg-sunken/70 px-4 text-center text-[13px] leading-6 text-ink-3">
        {points.length ? '再学一天，这里就能画出正确率的走势。' : '做几天题以后，这里会画出正确率的走势。'}
      </div>
    );
  }

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${points[points.length - 1].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} L${points[0].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`;
  const last = points[points.length - 1];
  const ticks = [0, 25, 50, 75, 100];
  const labels = [0, Math.floor((data.length - 1) / 2), data.length - 1];

  return (
    <svg data-chart="trend" viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`正确率走势，最近一次是 ${last.rate}%`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} strokeDasharray={t === 0 ? undefined : '3 4'} />
          <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" className="fill-ink-4 text-[11px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {t}%
          </text>
        </g>
      ))}
      {labels.map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="fill-ink-4 text-[11px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {data[i].label}
        </text>
      ))}
      <path d={area} className="fill-brand opacity-[0.08]" />
      <path d={line} fill="none" className="stroke-brand" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1}>
        <animate attributeName="stroke-dashoffset" from="1" to="0" dur="0.9s" fill="freeze" calcMode="spline" keySplines="0.16 1 0.3 1" keyTimes="0;1" />
      </path>
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === points.length - 1 ? 4.5 : 3} className={cx('stroke-brand', i === points.length - 1 ? 'fill-brand' : 'fill-surface')} strokeWidth={2}>
          <title>{`${p.label}：${p.rate}%`}</title>
        </circle>
      ))}
      <g transform={`translate(${Math.min(last.x, W - 24)}, ${Math.max(last.y - 14, 14)})`}>
        <rect x={-21} y={-13} width={42} height={20} rx={6} className="fill-brand" />
        <text x={0} y={1.5} textAnchor="middle" className="fill-white text-[11px] font-semibold" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {last.rate}%
        </text>
      </g>
    </svg>
  );
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const LEVEL = ['bg-sunken text-ink-4', 'bg-brand-soft text-brand-ink', 'bg-brand-line text-brand-ink', 'bg-brand text-brand-fg'];

/** 学习日历：最近五周，那天做得越多颜色越深 */
export function Heatmap({ data }: { data: DayPoint[] }) {
  const max = Math.max(1, ...data.map((d) => d.answered));
  const [year, month, day] = (data[0]?.key ?? '1970-01-01').split('-').map(Number);
  const firstWeekday = new Date(year, month - 1, day).getDay();
  return (
    <div data-chart="heat">
      <div aria-hidden className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-ink-4">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>周{WEEK[(firstWeekday + i) % 7]}</span>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-7 gap-1.5">
        {data.map((d) => {
          const level = !d.answered ? 0 : d.answered >= max * 0.66 ? 3 : d.answered >= max * 0.33 ? 2 : 1;
          const [, m, dd] = d.key.split('-').map(Number);
          const said = `${m}月${dd}日${d.today ? '（今天）' : ''}，${d.answered ? `做了 ${d.answered} 道题${d.rate !== null ? `，正确率 ${d.rate}%` : ''}` : '没有做题'}`;
          return (
            <span
              key={d.key}
              role="img"
              aria-label={said}
              title={said}
              className={cx('num flex h-9 items-center justify-center rounded-lg text-xs font-medium', LEVEL[level], d.today ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : '')}
            >
              {d.label.split('.')[1]}
            </span>
          );
        })}
      </div>
      <p aria-hidden className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-ink-4">
        少
        {LEVEL.map((look, i) => (
          <span key={i} aria-hidden className={cx('h-3 w-3 rounded', look)} />
        ))}
        多
      </p>
    </div>
  );
}
