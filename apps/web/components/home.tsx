'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { dueRechecks } from '@fakao/core';
import type { StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { journey, starTotals } from '@/lib/journey';
import type { JourneyNode, JourneyStage } from '@/lib/journey';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from '@/lib/library';
import { daysUntil, STATUS_LABEL, totals } from '@/lib/logic';
import { daysToExam, levelOf, recentDays, streakOf, todayStat } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DAILY_GOALS } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { Stars } from './fx';
import { TierSkip } from './tier-skip';
import { Badge, Button, buttonClass, Card, cx, Dialog, Empty, Icon, Page, Segmented } from './ui';

interface HomeProps {
  deck: ContentDeck | null;
  /** 题库正在从服务器取 */
  loading: boolean;
  problem: string;
  saved: Saved | null;
  now: number;
  notice: string;
  profile: Profile;
  settings: Settings;
  /** 引擎接下来要出的那个考点：地图上给它一个「从这里继续」的气泡 */
  currentKpId: string | null;
  freq: Record<string, KpFreq> | null;
  onStart: (opts: StartOptions) => void;
  onContinue: () => void;
  onRecheck: () => void;
  onPractice: (kpId: string) => void;
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

/** 首页：今天的目标和一张闯关地图。一关就是一个考点，消灭一个亮一个 */
export function Home({ deck, loading, problem, saved, now, notice, profile, settings, currentKpId, freq, onStart, onContinue, onRecheck, onPractice }: HomeProps) {
  const [skip, setSkip] = useState<string[]>([]);
  const [openKp, setOpenKp] = useState<string | null>(null);
  const stages = useMemo(() => (deck ? journey(deck, saved?.round ?? null, now) : []), [deck, saved, now]);

  if (!deck) {
    return (
      <Page>
        {loading ? (
          <div className="space-y-4" aria-label="正在取题库">
            <div className="h-44 animate-pulse rounded-3xl bg-slate-200" />
            <div className="h-72 animate-pulse rounded-3xl bg-slate-200/70" />
          </div>
        ) : (
          <>
            {problem ? <p className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-[13px] leading-6 text-rose-900 ring-1 ring-inset ring-rose-200">{problem}</p> : null}
            <Empty
              title="还没有可以闯的题库"
              action={
                <a href={formatRoute({ name: 'import' })} className={buttonClass('primary', 'lg')}>
                  导入我的资料
                </a>
              }
            >
              公共题库要等人工审核通过才会出现在这里。你可以先导入自己的笔记或讲义，生成只有你自己能看到的题库。
            </Empty>
          </>
        )}
      </Page>
    );
  }

  const round = saved?.round ?? null;
  const sum = round ? totals(round) : { total: deck.kps.length, done: 0, left: deck.kps.length };
  const cleared = Boolean(round) && sum.left === 0;
  const due = round ? dueRechecks(round, now) : [];
  const streak = streakOf(profile.days, now);
  const today = todayStat(profile, now);
  const level = levelOf(profile.xp);
  const stars = starTotals(stages);
  const exam = daysToExam(settings.examDate, now);
  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
  const mine = deck.visibility === 'private';
  const recall = deck.questions.some((q) => q.origin?.kind === 'recall');
  const week = recentDays(profile.days, now, 7);
  const opened = openKp ? stages.flatMap((s) => s.nodes).find((n) => n.kp.id === openKp) : undefined;
  const goalDone = today.xp >= settings.dailyGoal;

  return (
    <Page>
      {/* 顶上一行：正在闯哪份题库、连续几天、等级 */}
      <header className="mb-4 flex items-center gap-2">
        <a
          href={formatRoute({ name: 'library' })}
          data-deck-switch
          className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-white px-3 text-sm font-bold text-slate-800 ring-2 ring-inset ring-slate-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <Icon name="book" className="text-indigo-600" />
          <span className="min-w-0 flex-1 truncate">{deck.title}</span>
          <Icon name="down" className="h-4 w-4 text-slate-400" />
        </a>
        <span data-streak={streak.count} title="连续学习的天数" className={cx('flex h-11 shrink-0 items-center gap-1 rounded-2xl px-3 text-sm font-extrabold tabular-nums ring-2 ring-inset', streak.count ? 'bg-orange-50 text-orange-700 ring-orange-200' : 'bg-white text-slate-400 ring-slate-200')}>
          <Icon name="flame" className={cx('h-5 w-5', streak.doneToday ? 'animate-wiggle text-orange-500' : streak.count ? 'text-orange-300' : 'text-slate-300')} />
          {streak.count}
        </span>
        <a href={formatRoute({ name: 'me' })} data-level={level.level} title={`${level.title}，经验值 ${profile.xp}`} className="flex h-11 shrink-0 items-center gap-1 rounded-2xl bg-violet-50 px-3 text-sm font-extrabold tabular-nums text-violet-700 ring-2 ring-inset ring-violet-200 focus-visible:outline-2 focus-visible:outline-indigo-600">
          <Icon name="bolt" className="h-5 w-5 text-violet-500" />
          Lv.{level.level}
        </a>
      </header>

      {/* 今天：目标、还剩几个考点、一个主按钮 */}
      <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-5 text-white shadow-[0_6px_0_0_#3730a3] sm:p-6">
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <span aria-hidden className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-4">
          <div className="relative h-[92px] w-[92px] shrink-0" data-goal={`${today.xp}/${settings.dailyGoal}`}>
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="60" cy="60" r="50" fill="none" strokeWidth="12" className="stroke-white/20" />
              <circle cx="60" cy="60" r="50" fill="none" strokeWidth="12" strokeLinecap="round" strokeDasharray={314.16} strokeDashoffset={314.16 * (1 - Math.min(1, today.xp / settings.dailyGoal))} className={cx('transition-[stroke-dashoffset] duration-700', goalDone ? 'stroke-amber-300' : 'stroke-white')} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {goalDone ? <Icon name="check" className="h-8 w-8 text-amber-300" /> : <span className="text-2xl font-extrabold leading-none tabular-nums">{today.xp}</span>}
              <span className="mt-0.5 text-[10px] font-semibold text-white/80">{goalDone ? '今日达标' : `目标 ${settings.dailyGoal}`}</span>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white/75">{round ? `第 ${round.round} 轮 · 已消灭 ${sum.done} / ${sum.total}` : `${deck.kps.length} 个考点 · ${deck.questions.length} 道题`}</p>
            <h1 className="mt-0.5 text-[26px] font-extrabold leading-8 tracking-tight">
              {cleared ? (
                '这一轮清零了'
              ) : (
                <>
                  还剩{' '}
                  <span data-left className="tabular-nums">
                    {sum.left}
                  </span>{' '}
                  个考点
                </>
              )}
            </h1>
            <p className="mt-1 flex items-center gap-2 text-xs font-semibold text-white/80">
              <span data-stars-total className="inline-flex items-center gap-1">
                <Icon name="star" className="h-4 w-4 text-amber-300" />
                {stars.got} / {stars.max}
              </span>
              {exam !== null && exam >= 0 ? <span data-exam-days>距考试 {exam} 天</span> : null}
            </p>
          </div>
        </div>

        <div className="relative mt-4 flex items-center justify-between gap-1" aria-label="最近七天">
          {week.map((d) => (
            <span key={d.key} className="flex flex-1 flex-col items-center gap-1">
              <span className={cx('flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold', d.stat?.answered ? 'bg-amber-300 text-slate-900' : d.today ? 'bg-white/25 text-white ring-2 ring-white/60' : 'bg-white/10 text-white/60')}>
                {d.stat?.answered ? <Icon name="check" className="h-4 w-4" /> : d.date}
              </span>
              <span className={cx('text-[10px]', d.today ? 'font-bold text-white' : 'text-white/60')}>{d.today ? '今天' : `周${WEEK[d.weekday]}`}</span>
            </span>
          ))}
        </div>

        <div className="relative mt-4">
          {round ? (
            <button type="button" data-cta onClick={onContinue} className={buttonClass('secondary', 'lg', 'w-full text-indigo-700 ring-0 shadow-[0_4px_0_0_#c7d2fe]')}>
              <Icon name="play" className="h-5 w-5" />
              {cleared ? '看战绩，再来一轮' : round.answered ? '继续闯关' : '开始闯关'}
            </button>
          ) : (
            <button type="button" data-cta onClick={() => onStart({ skipTiers: skip })} className={buttonClass('secondary', 'lg', 'w-full text-indigo-700 ring-0 shadow-[0_4px_0_0_#c7d2fe]')}>
              <Icon name="play" className="h-5 w-5" />
              开始闯关
            </button>
          )}
        </div>
      </section>

      {!round ? (
        <details className="mt-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-700">时间紧？可以先不练选学和可放的考点</summary>
          <div className="mt-3">
            <TierSkip deck={deck} value={skip} onChange={setSkip} />
          </div>
        </details>
      ) : null}

      {due.length ? (
        <Card accent="amber" className="mt-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
              <Icon name="clock" className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-extrabold text-slate-900">有 {due.length} 个考点该抽查了</h2>
              <p className="text-sm leading-6 text-slate-600">过了加一颗星，没过回到待消灭。</p>
            </div>
          </div>
          <Button variant="warning" size="lg" className="mt-4 w-full" onClick={onRecheck}>
            开始抽查
          </Button>
        </Card>
      ) : null}

      {pending ? (
        <p data-pending-note className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-[13px] leading-6 text-amber-900 ring-1 ring-inset ring-amber-200">
          {mine
            ? '这份题库是 AI 根据你导入的资料生成的，没有经过人工审核，可能有错。发现哪道题不对，点题目右上角的旗子报错，可以顺手把它删掉。'
            : recall
              ? '这份题库的题目是考生回忆版真题（官方不公布真题，题干可能和原卷有出入）。考点卡和解析由 AI 写，还没有经过人工审核，只供内部试用。发现哪道题不对，点题目右上角的旗子报错。'
              : '这份题库由 AI 按法条起草，还没有经过人工审核，只供内部试用，不要拿它备考。发现哪道题不对，点题目右上角的旗子报错。'}
        </p>
      ) : null}
      {notice ? <p className="mt-4 rounded-2xl bg-indigo-50 px-4 py-3 text-[13px] leading-6 text-indigo-900">{notice}</p> : null}

      {/* 地图 */}
      <div className="mt-6 flex items-center justify-between px-1">
        <h2 className="text-lg font-extrabold text-slate-900">闯关地图</h2>
        <a href={formatRoute({ name: 'kps' })} className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
          <Icon name="list" className="h-4 w-4" />
          列表
        </a>
      </div>
      <div className="mt-2 space-y-6">
        {stages.map((stage, i) => (
          <Stage key={stage.title} stage={stage} index={i} currentKpId={cleared ? null : currentKpId} started={Boolean(round?.answered)} onOpen={setOpenKp} />
        ))}
        <div className="flex flex-col items-center gap-2 pb-2">
          <span data-finish={cleared} className={cx('flex h-20 w-20 items-center justify-center rounded-full', cleared ? 'bg-gradient-to-br from-yellow-300 to-amber-500 text-white shadow-[0_6px_0_0_#b45309]' : 'bg-slate-200 text-slate-400 shadow-[0_6px_0_0_#cbd5e1]')}>
            <Icon name="trophy" className="h-10 w-10" />
          </span>
          <span className={cx('text-sm font-bold', cleared ? 'text-amber-700' : 'text-slate-400')}>{cleared ? '清零了' : '全部消灭，清零'}</span>
        </div>
      </div>

      {opened ? (
        <KpSheet
          node={opened}
          deck={deck}
          now={now}
          nextDue={round?.progress[opened.kp.id]?.recheckDue}
          statusText={STATUS_LABEL[round?.progress[opened.kp.id]?.status ?? 'UNSEEN']}
          freq={freq?.[opened.kp.id] ?? null}
          onClose={() => setOpenKp(null)}
          onPractice={() => {
            setOpenKp(null);
            onPractice(opened.kp.id);
          }}
        />
      ) : null}
    </Page>
  );
}

/* 地图的尺寸：关卡圆的直径、每一关占的高度、左右摆动的步长 */
const NODE = 68;
const ROW = 112;
const SWING = [0, 1, 2, 1, 0, -1, -2, -1];
const STEP = 40;
const STAGE_TINT = ['from-indigo-500 to-violet-500', 'from-emerald-500 to-teal-500', 'from-sky-500 to-indigo-500', 'from-rose-500 to-pink-500', 'from-amber-500 to-orange-500', 'from-fuchsia-500 to-purple-600'];

function Stage({ stage, index, currentKpId, started, onOpen }: { stage: JourneyStage; index: number; currentKpId: string | null; started: boolean; onOpen: (kpId: string) => void }) {
  const xs = stage.nodes.map((_, i) => SWING[i % SWING.length] * STEP);
  const height = stage.nodes.length * ROW;
  const stars = stage.nodes.reduce((n, node) => n + node.stars, 0);
  return (
    <section data-stage={stage.title}>
      <div className={cx('flex items-center gap-3 rounded-2xl bg-gradient-to-r px-4 py-3 text-white shadow-[0_4px_0_0_rgba(15,23,42,0.18)]', STAGE_TINT[index % STAGE_TINT.length])}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">第 {index + 1} 站</p>
          <h3 className="truncate text-base font-extrabold">{stage.title}</h3>
        </div>
        <span className="shrink-0 text-right text-xs font-bold tabular-nums text-white/90">
          <span className="block">
            消灭 {stage.done} / {stage.total}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <Icon name="star" className="h-3.5 w-3.5 text-amber-200" />
            {stars}
          </span>
        </span>
      </div>

      {/* 第一关头上有气泡时多留一点空，别压到站名 */}
      <div className={cx('relative mx-auto w-full max-w-md', stage.nodes[0]?.kp.id === currentKpId ? 'mt-12' : 'mt-5')} style={{ height }}>
        {/* 连着各关的路：走过的（前一关已消灭）是绿色，没走到的是灰色虚线 */}
        <svg aria-hidden className="absolute left-1/2 top-0 overflow-visible" width="1" height={height}>
          {stage.nodes.slice(0, -1).map((node, i) => {
            const y1 = i * ROW + NODE / 2;
            const y2 = (i + 1) * ROW + NODE / 2;
            const mid = (y1 + y2) / 2;
            const walked = node.state === 'done';
            return <path key={node.kp.id} d={`M ${xs[i]} ${y1} C ${xs[i]} ${mid}, ${xs[i + 1]} ${mid}, ${xs[i + 1]} ${y2}`} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={walked ? undefined : '2 18'} className={walked ? 'stroke-emerald-300' : 'stroke-slate-300'} />;
          })}
        </svg>
        {stage.nodes.map((node, i) => (
          <MapNode key={node.kp.id} node={node} x={xs[i]} y={i * ROW} order={i + 1} current={node.kp.id === currentKpId} started={started} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

const NODE_LOOK: Record<JourneyNode['state'], string> = {
  done: 'bg-amber-400 text-white shadow-[0_6px_0_0_#b45309]',
  weak: 'bg-rose-500 text-white shadow-[0_6px_0_0_#be123c]',
  open: 'bg-indigo-500 text-white shadow-[0_6px_0_0_#3730a3]',
  new: 'bg-white text-slate-500 shadow-[0_6px_0_0_#cbd5e1] ring-2 ring-inset ring-slate-200',
  skipped: 'bg-slate-100 text-slate-300 shadow-[0_6px_0_0_#e2e8f0]',
};

function MapNode({ node, x, y, order, current, started, onOpen }: { node: JourneyNode; x: number; y: number; order: number; current: boolean; started: boolean; onOpen: (kpId: string) => void }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  /* 打开首页时，地图很长的话把当前这一关滚到屏幕中间（已经在屏幕里就不动） */
  useEffect(() => {
    const el = ref.current;
    if (!current || !started || !el) return;
    const box = el.getBoundingClientRect();
    if (box.top > window.innerHeight * 0.75 || box.bottom < 80) el.scrollIntoView({ block: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const labelRight = x <= 0;
  const look = current && (node.state === 'new' || node.state === 'open') ? 'bg-indigo-600 text-white shadow-[0_6px_0_0_#3730a3]' : NODE_LOOK[node.state];
  return (
    <>
      <div className="absolute" style={{ left: `calc(50% + ${x - NODE / 2}px)`, top: y, width: NODE }}>
        {current ? <span aria-hidden className="absolute left-0 top-0 animate-beat rounded-full bg-indigo-400" style={{ width: NODE, height: NODE }} /> : null}
        {current ? (
          <span aria-hidden className="absolute -top-9 left-1/2 z-10 -translate-x-1/2 animate-bob whitespace-nowrap rounded-xl bg-indigo-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-lg after:absolute after:left-1/2 after:content-[''] after:top-full after:-translate-x-1/2 after:border-[6px] after:border-transparent after:border-t-indigo-600">
            {started ? '从这继续' : '从这开始'}
          </span>
        ) : null}
        <button
          ref={ref}
          type="button"
          data-node={node.kp.id}
          data-state={node.state}
          data-current={current}
          aria-label={`${node.kp.title}，${node.state === 'done' ? `已消灭，${node.stars} 颗星` : node.state === 'weak' ? '答错过，等回马枪' : node.state === 'open' ? `进行中，${node.passes} / ${node.need}` : node.state === 'skipped' ? '这一轮不练' : '还没闯'}`}
          onClick={() => onOpen(node.kp.id)}
          className={cx('relative flex items-center justify-center rounded-full transition-transform duration-100 active:translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600', look)}
          style={{ width: NODE, height: NODE }}
        >
          {node.state === 'done' ? (
            <Icon name="check" className="h-9 w-9" />
          ) : node.state === 'weak' ? (
            <span className="text-3xl font-black leading-none">!</span>
          ) : node.state === 'open' ? (
            <span className="text-lg font-extrabold tabular-nums">
              {node.passes}/{node.need}
            </span>
          ) : node.state === 'skipped' ? (
            <Icon name="close" className="h-7 w-7" />
          ) : (
            <span className="text-2xl font-extrabold tabular-nums">{order}</span>
          )}
          {node.due ? (
            <span data-due className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-slate-900 ring-[3px] ring-[#f3f5fb]">
              <Icon name="clock" className="h-4 w-4" />
            </span>
          ) : null}
        </button>
        <span className="mt-2.5 flex h-4 justify-center">{node.state === 'done' ? <Stars count={node.stars} size="sm" /> : null}</span>
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={() => onOpen(node.kp.id)}
        className={cx('absolute flex items-center', labelRight ? 'text-left' : 'justify-end text-right')}
        style={labelRight ? { left: `calc(50% + ${x + NODE / 2 + 10}px)`, right: 0, top: y, height: NODE } : { right: `calc(50% - ${x - NODE / 2 - 10}px)`, left: 0, top: y, height: NODE }}
      >
        <span className={cx('line-clamp-2 text-[13px] font-semibold leading-5', node.state === 'skipped' ? 'text-slate-400' : node.state === 'new' && !current ? 'text-slate-500' : 'text-slate-800')}>{node.kp.title}</span>
      </button>
    </>
  );
}

/** 点地图上的一关：看这一关的情况，可以直接挑战它 */
function KpSheet({ node, deck, now, nextDue, statusText, freq, onClose, onPractice }: { node: JourneyNode; deck: ContentDeck; now: number; nextDue: number | undefined; statusText: string; freq: KpFreq | null; onClose: () => void; onPractice: () => void }) {
  const tier = deck.tiers.find((t) => t.id === node.kp.tier);
  const questions = deck.questions.filter((q) => q.primaryKpId === node.kp.id).length;
  const recheck = node.state !== 'done' ? '' : node.due ? '现在该抽查了' : nextDue != null ? `${daysUntil(nextDue, now)} 天后抽查` : '';
  return (
    <Dialog title={node.kp.title} onClose={onClose}>
      <div data-kp-sheet={node.kp.id}>
        <div className="flex flex-wrap items-center gap-2">
          {tier ? <Badge>{tier.label}</Badge> : null}
          <Badge tone={node.state === 'done' ? 'emerald' : node.state === 'weak' ? 'rose' : node.state === 'open' ? 'indigo' : 'slate'}>{node.state === 'done' && node.stars >= 2 ? '真掌握' : statusText}</Badge>
          {freq?.count ? <Badge tone="amber">近三年考过 {freq.count} 题</Badge> : null}
          <span className="ml-auto">
            <Stars count={node.stars} />
          </span>
        </div>
        <p className="mt-3 rounded-2xl bg-indigo-50 px-4 py-3 text-[15px] leading-7 text-slate-800">{node.kp.summary}</p>
        <p className="mt-3 text-sm leading-6 text-slate-500">
          {questions} 道题，确定地答对 {node.need} 道算消灭{node.errors ? `；累计答错 ${node.errors} 次` : ''}
          {recheck ? `；${recheck}` : ''}。
        </p>
        <div className="mt-5 flex flex-col gap-3">
          <Button size="lg" data-practice onClick={onPractice}>
            <Icon name="play" className="h-5 w-5" />
            {node.state === 'done' ? '再练一遍' : '挑战这一关'}
          </Button>
          <a href={formatRoute({ name: 'kp', id: node.kp.id })} className={buttonClass('secondary', 'md')}>
            看导图和原文
          </a>
        </div>
      </div>
    </Dialog>
  );
}

/** 第一次打开：三句话说清怎么玩，选一个每日目标 */
export function Welcome({ goal, onGoal, onDone }: { goal: number; onGoal: (goal: number) => void; onDone: () => void }) {
  const points: { icon: 'target' | 'book' | 'star'; title: string; text: string }[] = [
    { icon: 'target', title: '一关一个考点', text: '答对，而且不是蒙的，才算过。不确定就点「蒙的」。' },
    { icon: 'book', title: '错了当场看懂', text: '弹出这个考点的结论和导图，标出你错在哪一节。' },
    { icon: 'star', title: '消灭一个少一个', text: '消灭的考点不再出现，隔天抽查，过了加星。' },
  ];
  const hint = ['轻松', '标准', '冲刺'];
  return (
    <main data-welcome className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-10">
      <span aria-hidden className="flex h-16 w-16 animate-pop items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-[0_5px_0_0_#3730a3]">
        <Icon name="check" className="h-9 w-9" />
      </span>
      <h1 className="mt-5 text-3xl font-extrabold leading-10 tracking-tight text-slate-900">法考消盲</h1>
      <p className="mt-1 text-[15px] leading-7 text-slate-600">只盯该拿分的考点，一关一关消灭，清零为止。</p>
      <ul className="mt-6 space-y-3">
        {points.map((p) => (
          <li key={p.title} className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Icon name={p.icon} className="h-6 w-6" />
            </span>
            <span>
              <span className="block text-[15px] font-extrabold text-slate-900">{p.title}</span>
              <span className="block text-sm leading-6 text-slate-600">{p.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <h2 className="mt-7 text-base font-extrabold text-slate-900">每天想学多少？</h2>
      <p className="mb-3 text-sm text-slate-500">答对一题 10 经验值，消灭一个考点再加 20。以后可以在「我的」里改。</p>
      <Segmented label="每日目标" value={goal} options={DAILY_GOALS.map((g, i) => ({ value: g, label: `${g}`, hint: hint[i] }))} onChange={onGoal} />
      <div className="mt-auto pt-8">
        <Button size="lg" className="w-full" onClick={onDone}>
          开始闯关
        </Button>
      </div>
    </main>
  );
}
