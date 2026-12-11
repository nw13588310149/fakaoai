'use client';

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { dueRechecks } from '@fakao/core';
import type { StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { journey } from '@/lib/journey';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from '@/lib/library';
import { indexDeck, totals } from '@/lib/logic';
import { streakOf, todayStat } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DAILY_GOALS } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { boardLabel } from '@/lib/focus';
import type { BoardStat, SubjectStat, Suggestion } from '@/lib/focus';
import { agoText, fixedToday, greeting, minutesFor, percent, recommend, stageTitleOf, todayTasks, WRONG_PER_DAY } from '@/lib/today';
import type { TodayTask } from '@/lib/today';
import type { WrongEntry } from '@/lib/wrong-book';
import { CountUp } from './fx';
import { TierSkip } from './tier-skip';
import { Badge, Button, buttonClass, Card, cx, Empty, FOCUS, Icon, Logo, MoreLink, Notice, Page, ProgressBar, Ring, SectionTitle, Segmented, Skeleton, Wordmark } from './ui';
import type { IconName } from './ui';

interface HomeProps {
  /** 今日方向：所有板块（题库）的进度、建议先练哪个 */
  boards: BoardStat[];
  suggestion: Suggestion | null;
  /** 当前板块里的科目（只有一个时不显示第二排）、建议先练的科目、今天选的科目（null = 整个板块） */
  subjects: SubjectStat[];
  subjectHint: { subject: string; label: string } | null;
  focus: string | null;
  onFocus: (subject: string | null) => void;
  onBoard: (deckId: string) => void;
  deck: ContentDeck | null;
  loading: boolean;
  problem: string;
  saved: Saved | null;
  now: number;
  notice: string;
  profile: Profile;
  settings: Settings;
  /** 从服务器读取的全国统一法考倒计时（天）；暂未公布或已过为 null/负值 */
  examDays: number | null;
  /** 引擎接下来要出哪个考点 */
  currentKpId: string | null;
  freq: Record<string, KpFreq> | null;
  wrongBook: WrongEntry[];
  onStart: (opts: StartOptions) => void;
  onContinue: () => void;
  /** 学习计划一句话（节奏、每天几个考点、约几道题）；还没定是 null */
  planLine?: string | null;
  onRecheck: () => void;
  onPractice: (kpId: string) => void;
  /** 把这几道错题连着重做一遍 */
  onWrongReview: (questionIds: string[]) => void;
}

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const dateText = (now: number): string => {
  const d = new Date(now);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 周${WEEKDAY[d.getDay()]}`;
};

const TASK_ICON: Record<TodayTask['id'], IconName> = { practice: 'practice', recheck: 'review', wrong: 'wrong', goal: 'target' };

/**
 * 今日（首页）。只有一个核心行动：开始（或继续）今日练习。其余都是围着它的：今天的任务、学到哪了、接下来该补什么。
 * 页面上每个数都来自引擎记的进度和学习档案，没有占位数据。
 */
export function Home({ boards, suggestion, subjects, subjectHint, focus, onFocus, onBoard, deck, loading, problem, saved, now, notice, profile, settings, examDays, currentKpId, freq, wrongBook, onStart, onContinue, planLine, onRecheck, onPractice, onWrongReview }: HomeProps) {
  const [skip, setSkip] = useState<string[]>([]);
  const stages = useMemo(() => (deck ? journey(deck, saved?.round ?? null, now) : []), [deck, saved, now]);
  const index = useMemo(() => (deck ? indexDeck(deck) : null), [deck]);
  const streak = streakOf(profile.days, now);
  const exam = examDays;

  /* 连续天数：窄屏上显示在问候语右边（宽屏在右边的学习进度里）。标志、搜索、提醒、账号都在顶部栏里 */
  const streakChip = (
    <span data-streak={streak.count} className={cx('num inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold lg:hidden', streak.count ? 'bg-gold-soft text-gold-ink' : 'bg-sunken text-ink-3')}>
      <Icon name="flame" filled={streak.count > 0} className={cx('h-3.5 w-3.5', streak.count ? 'text-gold' : '')} />
      {streak.count} 天
    </span>
  );

  if (!deck || !index) {
    return (
      <Page wide>
        {loading ? (
          <div className="grid gap-4 lg:grid-cols-12" aria-label="正在取题库">
            <Skeleton className="h-64 lg:col-span-8" />
            <Skeleton className="h-64 lg:col-span-4" />
            <Skeleton className="h-40 lg:col-span-12" />
          </div>
        ) : (
          <>
            {problem ? (
              <Notice tone="bad" className="mb-4">
                {problem}
              </Notice>
            ) : null}
            <Empty
              title="还没有可以练的题库"
              icon="practice"
              action={
                <a href={formatRoute({ name: 'import' })} className={buttonClass('primary', 'lg')}>
                  <Icon name="upload" className="h-4 w-4" />
                  导入我的资料
                </a>
              }
            >
              公共题库要等人工审核通过才开放。你可以先导入自己的讲义或笔记，生成一份只有自己能看到的题库。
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
  const today = todayStat(profile, now);
  const nodes = stages.flatMap((s) => s.nodes);
  const next = currentKpId ? nodes.find((n) => n.kp.id === currentKpId) : undefined;
  const known = wrongBook.filter((e) => index.question.has(e.q));
  const openWrong = known.filter((e) => e.fixedAt === undefined);
  const tasks = todayTasks({ answered: today.answered, sessionSize: settings.sessionSize, due: due.length, openWrong: openWrong.length, fixedToday: fixedToday(known, now), xp: today.xp, goal: settings.dailyGoal });
  const tasksDone = tasks.filter((t) => t.done).length;
  /* 今天选了某个科目：推荐也只在这个科目里挑 */
  const inFocus = focus && subjects.length > 1 ? nodes.filter((n) => stageTitleOf(deck, n.kp) === focus) : nodes;
  const picks = cleared ? [] : recommend(inFocus, freq, currentKpId, 3);
  const rate = percent(profile.totals.correct, profile.totals.answered);
  const mastery = percent(sum.done, sum.total);
  const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
  const mine = deck.visibility === 'private';
  const recall = deck.questions.some((q) => q.origin?.kind === 'recall');
  const mock = deck.questions.some((q) => q.origin?.kind === 'mock');
  const started = Boolean(round?.answered) || today.answered > 0;

  const start = (): void => (round ? onContinue() : onStart({ skipTiers: skip }));
  const ctaLabel = cleared ? '看这一轮的总结' : started ? '继续今日练习' : '开始今日练习';
  const headline = cleared ? '这一轮的考点全部掌握了' : next ? next.kp.title : '从第一个考点开始';
  const taskAction: Record<TodayTask['id'], (() => void) | null> = {
    practice: start,
    recheck: onRecheck,
    wrong: openWrong.length ? () => onWrongReview(openWrong.slice(0, WRONG_PER_DAY).map((e) => e.q)) : null,
    goal: null,
  };

  return (
    <Page wide>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 lg:mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-9 tracking-tight text-ink lg:text-[28px]">{greeting(now)}</h1>
          <p className="mt-0.5 text-sm leading-6 text-ink-3">
            {dateText(now)}
            {exam !== null && exam >= 0 ? (
              <>
                {' · '}
                <span data-exam-days>
                  距法考还有 <strong className="num font-bold text-brand-ink">{exam}</strong> 天
                </span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex max-w-full items-center gap-2">
          <a href={formatRoute({ name: 'library' })} data-deck-switch className={cx('group inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink', FOCUS)}>
            <Icon name="layers" className="h-4 w-4 text-ink-4" />
            <span className="truncate">{deck.title}</span>
            <Icon name="next" className="h-3.5 w-3.5 text-ink-4 transition-transform group-hover:translate-x-0.5" />
          </a>
          {streakChip}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="space-y-4 lg:col-span-8 lg:space-y-5">
          {/* 核心行动：今日练习 */}
          <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-7" data-hero>
            <img
              src="/assets/v1/hero-study-card.jpg"
              alt=""
              aria-hidden
              className="hero-editorial-art pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[52%] animate-hero-reveal object-cover object-right sm:block"
            />
            <div className="relative max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">今日练习</Badge>
                <span className="num text-[13px] text-ink-3" data-round={round?.round ?? 1}>
                  第 {round?.round ?? 1} 轮 · 还剩 <strong className="font-bold text-ink" data-left>{sum.left}</strong> 个考点
                </span>
              </div>
              <FocusPicker deckId={deck.id} boards={boards} suggestion={suggestion} subjects={subjects} subjectHint={subjectHint} focus={focus} onFocus={onFocus} onBoard={onBoard} />
              <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[13px] text-ink-2" data-plan-line>
                <span>{planLine ? `学习计划：${planLine}` : '还没有学习计划，开始前先定一下每天练多少'}</span>
                <a href={formatRoute({ name: 'setup' })} className={cx('font-medium text-brand-ink underline-offset-2 hover:underline', FOCUS)} data-plan-edit>
                  {planLine ? '调整计划' : '制定计划'}
                </a>
              </p>
              <p className="mt-4 text-[13px] text-ink-3">{cleared ? '可以开始下一轮了' : next ? `${started ? '接着练' : '第一个考点'} · ${stageTitleOf(deck, next.kp)}` : deck.title}</p>
              <h2 className="mt-1 max-w-xl text-[22px] font-bold leading-8 tracking-tight text-ink sm:text-[26px] sm:leading-9">{headline}</h2>
              <p className="mt-1.5 text-sm leading-6 text-ink-3">
                {cleared ? '下一轮按答错次数排，错得多的先练，也可以只练错过的。' : `一组 ${settings.sessionSize} 题，约 ${minutesFor(settings.sessionSize)} 分钟。答错当场看解析，掌握的考点不再出。`}
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button size="xl" data-cta className="w-full sm:w-auto sm:min-w-56" onClick={start}>
                  <Icon name="play" filled className="h-4 w-4" />
                  {ctaLabel}
                </Button>
                <a href={formatRoute({ name: 'practice' })} className={buttonClass('secondary', 'xl', 'w-full sm:w-auto')}>
                  自由刷题
                </a>
              </div>
              {!round ? (
                <details className="group mt-4">
                  <summary className={cx('inline-flex min-h-10 cursor-pointer select-none items-center gap-1 rounded-lg text-[13px] font-medium text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden', FOCUS)}>
                    <Icon name="sliders" className="h-4 w-4" />
                    时间紧？可以先跳过不常考的档
                    <Icon name="down" className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-3">
                    <TierSkip deck={deck} value={skip} onChange={setSkip} />
                  </div>
                </details>
              ) : null}
            </div>
          </section>

          {/* 今日任务 */}
          <Card pad={false} data-tasks={`${tasksDone}/${tasks.length}`}>
            <div className="px-5 pt-5 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-ink">
                  今日任务 <span className="num text-brand">{tasks.length}</span> 项
                </h2>
                <span className="num text-[13px] text-ink-3">
                  {tasksDone}/{tasks.length} 已完成
                </span>
              </div>
              <ProgressBar done={tasksDone} total={tasks.length} thick className="mt-3" label="今日任务进度" />
            </div>
            <ul className="mt-2 divide-y divide-line">
              {tasks.map((t) => {
                const act = t.done ? null : taskAction[t.id];
                const body = (
                  <>
                    <span aria-hidden className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] duration-200', t.done ? 'animate-pop border-ok bg-ok text-white' : 'border-line-strong text-transparent group-hover:border-brand/50')}>
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block text-[15px] leading-6', t.done ? 'text-ink-3' : 'font-medium text-ink')}>{t.title}</span>
                    </span>
                    <span className={cx('num shrink-0 text-[13px]', t.done ? 'font-medium text-ok-ink' : 'text-ink-3')}>{t.done ? '已完成' : t.detail}</span>
                    {act ? <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" /> : <span className="w-4 shrink-0" />}
                  </>
                );
                return (
                  <li key={t.id} data-task={t.id} data-done={t.done}>
                    {act ? (
                      <button type="button" onClick={act} aria-label={`${t.title}，${t.detail}`} className="group flex min-h-14 w-full cursor-pointer items-center gap-3 px-5 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-6">
                        {body}
                      </button>
                    ) : (
                      <div className="flex min-h-14 items-center gap-3 px-5 sm:px-6">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* 为你推荐 */}
          {picks.length ? (
            <section aria-label="为你推荐" data-recommend={picks.length}>
              <SectionTitle title="为你推荐" action={<MoreLink href={formatRoute({ name: 'kps' })}>全部考点</MoreLink>} />
              <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {picks.map((p) => (
                  <li key={p.kp.id} className="group flex items-center gap-3.5 border-b border-line px-4 py-3.5 transition-colors last:border-b-0 hover:bg-sunken/50 sm:px-5">
                    <span aria-hidden className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105', p.reason === 'weak' ? 'bg-brand-soft text-brand' : 'bg-sunken text-ink-2')}>
                      <Icon name={p.reason === 'weak' ? 'crosshair' : p.reason === 'verify' ? 'checkCircle' : p.reason === 'frequent' ? 'trend' : 'book'} />
                    </span>
                    <a href={formatRoute({ name: 'kp', id: p.kp.id })} className={cx('min-w-0 flex-1 rounded-lg', FOCUS)}>
                      <span className="block truncate text-[15px] font-semibold leading-6 text-ink hover:text-brand-ink">{p.kp.title}</span>
                      <span className="block truncate text-[13px] leading-5 text-ink-3">
                        {stageTitleOf(deck, p.kp)} · <span className={p.reason === 'weak' ? 'font-medium text-brand-ink' : ''}>{p.label}</span>
                      </span>
                    </a>
                    <Button size="sm" variant="outline" data-practice-kp={p.kp.id} onClick={() => onPractice(p.kp.id)}>
                      练这个
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="space-y-4 lg:col-span-4 lg:space-y-5">
          {/* 学习进度 */}
          <Card data-progress>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-ink">学习进度</h2>
              <MoreLink href={formatRoute({ name: 'me', section: 'record' })}>学习记录</MoreLink>
            </div>
            <div className="mt-4 flex items-center gap-5 lg:flex-col lg:gap-5">
              <Ring done={sum.done} total={sum.total} size={116} stroke={11}>
                <span className="num text-[26px] font-bold leading-8 text-ink">
                  <CountUp to={mastery} />%
                </span>
                <span className="text-xs text-ink-3">掌握度</span>
              </Ring>
              <dl className="min-w-0 flex-1 space-y-2.5 lg:w-full">
                <Fact icon="book" label="已做题目" value={profile.totals.answered} unit="题" />
                <Fact icon="check" label="正确率" value={profile.totals.answered ? `${rate}%` : '—'} />
                <Fact icon="target" label="已掌握考点" value={sum.done} unit={`/ ${sum.total} 个`} />
                <Fact icon="flame" label="连续学习" value={streak.count} unit="天" />
              </dl>
            </div>
            <a href={formatRoute({ name: 'me', section: 'plan' })} className={cx('group mt-4 flex items-center gap-2 rounded-xl bg-sunken px-3.5 py-2.5 text-[13px] text-ink-2 transition-colors hover:bg-line', FOCUS)}>
              <Icon name="calendarCheck" className="h-4 w-4 text-ink-3" />
              <span className="min-w-0 flex-1 truncate">{exam !== null && exam >= 0 ? `距法考还有 ${exam} 天，看看赶不赶得上` : '看看学习计划，算算每天要学多少'}</span>
              <Icon name="next" className="h-4 w-4 text-ink-4 transition-transform group-hover:translate-x-0.5" />
            </a>
          </Card>

          {/* 最近错题 */}
          {openWrong.length ? (
            <Card pad={false} data-recent-wrong={openWrong.length}>
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <h2 className="text-base font-bold text-ink">最近错题</h2>
                <MoreLink href={formatRoute({ name: 'review' })}>全部 {openWrong.length} 道</MoreLink>
              </div>
              <ul className="mt-2 divide-y divide-line">
                {openWrong.slice(0, 3).map((e) => {
                  const q = index.question.get(e.q);
                  const kp = index.kp.get(e.kp);
                  if (!q) return null;
                  return (
                    <li key={e.q}>
                      <a href={formatRoute({ name: 'review' })} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
                        <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
                          <Icon name="close" className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 text-sm font-medium leading-6 text-ink">{q.stem}</span>
                          <span className="block truncate text-xs leading-5 text-ink-3">
                            {kp?.title ?? ''} · {agoText(e.at, now)}
                          </span>
                        </span>
                        <Icon name="next" className="mt-1 h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      {pending || notice ? (
        <div className="mt-5 space-y-3">
          {notice ? <Notice tone="info">{notice}</Notice> : null}
          {pending ? (
            <Notice tone="warn" data-pending-note>
              {mine
                ? '这份题库是 AI 按你导入的资料生成的，没有经过人工审核，可能有错。发现题目不对，点答题页右上角的旗子可以报错或者删掉。'
                : recall
                  ? '这份题库来自考生回忆版真题（官方不公布真题，题干可能和原卷有出入）。考点卡和解析由 AI 生成，还没有经过人工审核，现在只供内部试用。'
                  : mock
                    ? '这份题库是各机构公开发布的模拟题/模考卷，不是真题：题干、选项、答案、解析都照录原文，答案是机构给的。每道题右上角的标记写着机构和期次，点开能核对原文。还没有经过人工复核，现在只供内部试用。'
                    : '这份样本题库由 AI 按法条起草，还没有经过人工审核，现在只供内部试用，不要当成备考的唯一依据。发现问题请点题目右上角的旗子报错。'}
            </Notice>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

/** 一个可选的方向：选中的实心，建议先练的带个小标 */
function FocusChip({ active, label, meta, tag, onClick, data }: { active: boolean; label: string; meta?: string; tag?: string; onClick: () => void; data: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      data-focus-chip={data}
      onClick={onClick}
      className={cx(
        'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors',
        active ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
        FOCUS,
      )}
    >
      {label}
      {meta ? <span className={cx('num text-xs font-normal', active ? 'text-white/80' : 'text-ink-4')}>{meta}</span> : null}
      {tag ? <span className={cx('rounded-full px-1.5 text-[11px] font-semibold leading-5', active ? 'bg-white/20 text-white' : 'bg-gold-soft text-gold-ink')}>{tag}</span> : null}
    </button>
  );
}

/**
 * 今天练什么：第一排是板块（换题库），板块里有几个科目时第二排选科目（只在这些考点里出题）。
 * 下面一句是平台的建议和理由；建议只是建议，考生选什么就练什么。
 */
export function FocusPicker({ deckId, boards, suggestion, subjects, subjectHint, focus, onFocus, onBoard }: { deckId: string; boards: BoardStat[]; suggestion: Suggestion | null; subjects: SubjectStat[]; subjectHint: { subject: string; label: string } | null; focus: string | null; onFocus: (subject: string | null) => void; onBoard: (deckId: string) => void }) {
  const row = 'flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible';
  const suggested = suggestion ? boards.find((b) => b.id === suggestion.deckId) : undefined;
  return (
    <div className="mt-4" data-focus={focus ?? ''}>
      <p className="text-[13px] font-medium text-ink-2">今天练什么</p>
      {boards.length > 1 ? (
        <div role="radiogroup" aria-label="选板块" className={cx('mt-2', row)}>
          {boards.map((b) => (
            <FocusChip key={b.id} data={b.id} active={b.id === deckId} label={boardLabel(b.title)} meta={b.left ? `剩 ${b.left}` : '清零'} tag={suggestion?.deckId === b.id && b.id !== deckId ? '建议' : undefined} onClick={() => (b.id === deckId ? undefined : onBoard(b.id))} />
          ))}
        </div>
      ) : null}
      {subjects.length > 1 ? (
        <div role="radiogroup" aria-label="选科目" className={cx('mt-2', row)}>
          <FocusChip data="" active={!focus} label="整个板块" onClick={() => onFocus(null)} />
          {subjects.map((s) => (
            <FocusChip key={s.title} data={s.title} active={focus === s.title} label={s.title} meta={s.left ? `剩 ${s.left}` : '清零'} tag={subjectHint?.subject === s.title && focus !== s.title ? '建议' : undefined} onClick={() => onFocus(s.title)} />
          ))}
        </div>
      ) : null}
      {suggested && suggested.id !== deckId ? (
        <p className="mt-1.5 text-xs leading-5 text-ink-3" data-suggest={suggestion?.reason}>
          建议先练 <button type="button" onClick={() => onBoard(suggested.id)} className={cx('cursor-pointer rounded font-semibold text-brand-ink underline-offset-2 hover:underline', FOCUS)}>{boardLabel(suggested.title)}</button>：{suggestion?.label}
        </p>
      ) : subjectHint && focus !== subjectHint.subject ? (
        <p className="mt-1.5 text-xs leading-5 text-ink-3" data-suggest="subject">
          建议先练 <button type="button" onClick={() => onFocus(subjectHint.subject)} className={cx('cursor-pointer rounded font-semibold text-brand-ink underline-offset-2 hover:underline', FOCUS)}>{subjectHint.subject}</button>：{subjectHint.label}
        </p>
      ) : suggested ? (
        <p className="mt-1.5 text-xs leading-5 text-ink-3" data-suggest={suggestion?.reason}>今天就练这个：{suggestion?.label}</p>
      ) : null}
    </div>
  );
}

function Fact({ icon, label, value, unit }: { icon: IconName; label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon name={icon} className="h-4 w-4 text-ink-4" />
      <dt className="min-w-0 flex-1 truncate text-sm text-ink-2">{label}</dt>
      <dd className="num shrink-0 text-[15px] font-bold text-ink">
        {value}
        {unit ? <span className="ml-1 text-xs font-normal text-ink-3">{unit}</span> : null}
      </dd>
    </div>
  );
}

const GOAL_HINT = ['轻松 · 约 5 分钟', '标准 · 约 10 分钟', '冲刺 · 约 20 分钟'];

/**
 * 第一次打开：说清楚怎么用，定每日目标，并展示服务端统一维护的法考倒计时。
 * 在别的设备上用过的人可以从这里去登录页：userName = 已经登录的昵称，showLogin = 显示「已有账号？登录」。
 */
export function Welcome({ goal, onGoal, onDone, examDate, examDays, userName, showLogin }: { goal: number; onGoal: (goal: number) => void; onDone: () => void; examDate: string | null; examDays: number | null; userName?: string | null; showLogin?: boolean }) {
  const points: { icon: IconName; title: string; text: string }[] = [
    { icon: 'target', title: '只盯考点，不刷题海', text: '一个考点确定地答对够数才算掌握，掌握的不再出。拿不准就点「没把握」，蒙对不算。' },
    { icon: 'listChecks', title: '答错当场看懂', text: '每个选项为什么对、为什么错，错在考点的哪一节，附法条原文；还不懂可以接着问 AI。' },
    { icon: 'review', title: '隔天抽查，防止忘', text: '掌握的考点过 1、3、7、15、30 天再考一次，答错了就回到待掌握。' },
  ];
  return (
    <main data-welcome className="mx-auto flex min-h-dvh w-full max-w-xl items-center px-4 py-8 sm:px-6">
      <div className="w-full animate-rise overflow-clip rounded-3xl border border-line bg-surface shadow-raise">
        <div className="relative flex items-center overflow-hidden border-b border-line bg-paper px-6 py-5 sm:px-9 sm:py-6">
          <img
            src="/assets/v1/hero-study-card.jpg"
            alt=""
            aria-hidden
            className="hero-editorial-art pointer-events-none absolute inset-0 h-full w-full animate-hero-reveal object-cover object-[100%_76%]"
          />
          <div className="relative flex items-center gap-3">
            <Logo size={44} />
            <Wordmark size="md" sub />
          </div>
        </div>
        <div className="p-6 sm:p-9">
        <h1 className="text-balance text-[26px] font-bold leading-9 tracking-tight text-ink sm:text-[30px] sm:leading-10">把时间花在真正重要的考点上</h1>
        <p className="mt-1.5 text-sm leading-6 text-ink-3">花半分钟定好节奏，然后就可以开始练了。</p>

        <ul className="mt-6 space-y-4">
          {points.map((p, i) => (
            <li key={p.title} className="flex animate-rise items-start gap-3.5" style={{ animationDelay: `${80 + i * 60}ms` }}>
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon name={p.icon} className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-6 text-ink">{p.title}</p>
                <p className="mt-0.5 text-[13px] leading-6 text-ink-3">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-7 border-t border-line pt-6">
          <h2 className="text-[15px] font-semibold text-ink">每天学多少</h2>
          <p className="mb-2.5 mt-0.5 text-xs leading-5 text-ink-3">按经验值算：答对一题 10，掌握一个考点再加 20。以后可以在「我的」里改。</p>
          <Segmented label="每日目标" value={goal} options={DAILY_GOALS.map((g, i) => ({ value: g, label: `${g} 经验`, hint: GOAL_HINT[i] }))} onChange={onGoal} />

          {examDate && examDays !== null && examDays >= 0 ? (
            <div className="mt-5 flex items-center gap-3 rounded-xl border border-line bg-paper px-4 py-3" data-welcome-exam={examDays}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Icon name="calendarCheck" className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold leading-5 text-ink">
                  距全国法考还有 <span className="num text-brand-ink">{examDays}</span> 天
                </p>
                <p className="num mt-0.5 text-xs leading-5 text-ink-3">统一参考日期 {examDate} · 以司法部年度公告为准</p>
              </div>
            </div>
          ) : null}
        </div>

        {/* 手机上内容比一屏长：开始按钮贴在屏幕底部，不用先往下翻才找得到下一步 */}
        <div className="sticky bottom-0 -mx-6 mt-7 border-t border-line bg-surface/95 px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-sm sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <Button size="xl" className="w-full" data-welcome-start onClick={onDone}>
            开始备考
            <Icon name="arrowRight" className="h-5 w-5" />
          </Button>
          <p className="mt-2.5 text-center text-xs leading-5 text-ink-3" data-welcome-user>
            {userName ? `已登录：${userName}。` : ''}学习记录会自动同步到账号，换设备登录接着练。
            {showLogin ? (
              <a href="/login" data-welcome-login className="ml-1 rounded font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                换个账号
              </a>
            ) : null}
          </p>
        </div>
        </div>
      </div>
    </main>
  );
}
