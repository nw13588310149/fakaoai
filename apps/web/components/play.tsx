'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { RoundState, StartOptions } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { daysUntil, mistakes, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { BADGES, levelOf, recentDays, streakOf, todayStat } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import type { Saved } from '@/lib/progress-store';
import { REPORT_REASONS } from '@/lib/view';
import type { Feedback, PlayView, QuestionReason, Report, RunKind, RunStats } from '@/lib/view';
import { BadgeMedal, Combo, Confetti, CountUp, GainChips, Stars } from './fx';
import { KpBody, KpCard, OptionList, Stem } from './question';
import { TierSkip } from './tier-skip';
import { Tutor } from './tutor';
import { ActionBar, Badge, Button, Card, cx, Dialog, Icon, Page, ProgressBar } from './ui';

interface PlayProps {
  deck: ContentDeck;
  index: DeckIndex;
  saved: Saved;
  now: number;
  view: PlayView;
  selected: string[];
  /** 这一局的战绩和现在的连对数 */
  run: RunStats;
  combo: number;
  sessionSize: number;
  profile: Profile;
  dailyGoal: number;
  onToggle: (id: string) => void;
  onSubmit: (guessed: boolean) => void;
  onContinue: () => void;
  /** 再来一局（正常闯关） */
  onAgain: () => void;
  onNextRound: (opts: StartOptions) => void;
  onExit: () => void;
  onReport: (report: Report) => void;
}

/** 闯关和抽查：占满整屏，不显示导航，只留题目、这一局的进度和退出 */
export function Play({ deck, index, saved, now, view, selected, run, combo, sessionSize, profile, dailyGoal, onToggle, onSubmit, onContinue, onAgain, onNextRound, onExit, onReport }: PlayProps) {
  const [reporting, setReporting] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /* 电脑上的快捷键：数字键选选项，回车交卷或继续。焦点在别的按钮上、或者开着弹窗时不抢 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reporting || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select')) return;
      const onOtherControl = Boolean(target?.closest('button, a, summary')) && !target?.closest('[data-option]');
      if (view.name === 'question') {
        const question = index.question.get(view.questionId);
        if (!question) return;
        const n = Number(e.key);
        if (Number.isInteger(n) && n >= 1 && n <= question.options.length) {
          e.preventDefault();
          onToggle(question.options[n - 1].id);
        } else if (e.key === 'Enter' && !onOtherControl && selected.length) {
          e.preventDefault();
          onSubmit(false);
        }
      } else if (view.name === 'feedback' && e.key === 'Enter' && !onOtherControl) {
        e.preventDefault();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sum = totals(saved.round);
  if (view.name === 'summary') return <SummaryView why={view.why} run={run} left={sum.left} sessionSize={sessionSize} profile={profile} dailyGoal={dailyGoal} now={now} onAgain={onAgain} onExit={onExit} />;
  if (view.name === 'cleared') return <ClearedView round={saved.round} deck={deck} index={index} run={run} profile={profile} now={now} onNext={onNextRound} onExit={onExit} />;

  const question = index.question.get(view.name === 'question' ? view.questionId : view.fb.questionId);
  if (!question) {
    return (
      <Page>
        <Card className="mt-6 text-center">
          <p className="text-[15px] leading-7 text-slate-600">这道题已经不在题库里了。</p>
          <Button className="mt-4" onClick={onExit}>
            回到地图
          </Button>
        </Card>
      </Page>
    );
  }

  const mine = deck.visibility === 'private';
  const kind: RunKind = view.name === 'question' ? view.kind : view.fb.kind;
  const top = <TopBar run={run} kind={kind} sessionSize={sessionSize} left={sum.left} combo={view.name === 'feedback' ? view.fb.combo : combo} onExit={onExit} onReport={() => setReporting(true)} />;

  return (
    <>
      {view.name === 'question' ? (
        <QuestionView top={top} question={question} reason={view.reason} selected={selected} onToggle={onToggle} onSubmit={onSubmit} />
      ) : (
        <FeedbackView top={top} fb={view.fb} question={question} index={index} deckId={deck.id} now={now} mine={mine} onContinue={onContinue} />
      )}
      {reporting ? (
        <ReportDialog
          mine={mine}
          onClose={() => setReporting(false)}
          onSubmit={(reason, note, remove) => {
            setReporting(false);
            setToast(remove ? '这道题已经从你的题库里删掉了。' : '收到了，谢谢。我们会核对这道题。');
            onReport({ questionId: question.id, kpId: question.primaryKpId, reason, note, remove });
          }}
        />
      ) : null}
      {toast ? (
        <p role="status" data-toast className="fixed left-1/2 top-4 z-50 w-max max-w-[90vw] -translate-x-1/2 animate-rise rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg">
          {toast}
        </p>
      ) : null}
    </>
  );
}

const SEGMENT = { right: 'bg-emerald-400', guess: 'bg-amber-300', wrong: 'bg-rose-400' };

/** 顶上：退出、这一局的进度（一题一格，对绿错红蒙黄）、报错；下面一行是还剩几个考点、连对、这一局拿到的经验值 */
function TopBar({ run, kind, sessionSize, left, combo, onExit, onReport }: { run: RunStats; kind: RunKind; sessionSize: number; left: number; combo: number; onExit: () => void; onReport: () => void }) {
  const round = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600';
  const segments = kind === 'round' ? Math.max(sessionSize, run.results.length) : Math.max(run.results.length + 1, 3);
  return (
    <header className="mb-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onExit} className={cx(round, '-ml-2')} aria-label="退出，回到地图" title="退出，回到地图">
          <Icon name="close" className="h-6 w-6" />
        </button>
        <ol className="flex min-w-0 flex-1 items-center gap-1" data-run={run.results.join(',')} aria-label={`这一局答了 ${run.results.length} 道`}>
          {Array.from({ length: segments }, (_, i) => (
            <li key={i} className={cx('h-3.5 flex-1 rounded-full transition-colors duration-300', run.results[i] ? SEGMENT[run.results[i]] : i === run.results.length ? 'bg-indigo-300' : 'bg-slate-200')} />
          ))}
        </ol>
        <button type="button" onClick={onReport} className={cx(round, '-mr-2')} aria-label="这道题有问题，报错" title="这道题有问题，报错">
          <Icon name="flag" />
        </button>
      </div>
      <div className="mt-2 flex min-h-8 items-center gap-2">
        <span data-left className="text-sm font-bold text-slate-600">
          {kind === 'recheck' ? '抽查' : kind === 'practice' ? '挑战这一关' : `还剩 ${left} 个考点`}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <Combo count={combo} />
          <span data-run-xp={run.xp} className="inline-flex h-8 items-center gap-1 rounded-full bg-violet-100 px-2.5 text-sm font-extrabold tabular-nums text-violet-800">
            <Icon name="bolt" className="h-4 w-4" />
            {run.xp}
          </span>
        </span>
      </div>
    </header>
  );
}

const LEAD: Record<QuestionReason, string | undefined> = {
  retry: '回马枪：这个考点你刚才错过，换一道题再来。',
  verify: '复核：再对一道，这个考点才算消灭。',
  recheck: '抽查：之前消灭的考点，还记得吗？',
  practice: undefined,
  new: undefined,
  squeeze: undefined,
};

function QuestionView({ top, question, reason, selected, onToggle, onSubmit }: { top: ReactNode; question: ContentQuestion; reason: QuestionReason; selected: string[]; onToggle: (id: string) => void; onSubmit: (guessed: boolean) => void }) {
  const hint = reason === 'recheck' ? '抽查时蒙对也算没过：不确定就点「蒙的」。' : '不确定就点「蒙的」：蒙对不算过关，也不记错。';
  return (
    <>
      <Page withBar>
        {top}
        <Card className="animate-rise" key={question.id}>
          <Stem question={question} lead={LEAD[reason]} />
          <div className="mt-5">
            <OptionList question={question} selected={selected} onToggle={onToggle} />
          </div>
        </Card>
      </Page>
      <ActionBar>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="lg" className="flex-1" disabled={!selected.length} onClick={() => onSubmit(true)}>
            蒙的
          </Button>
          <Button size="lg" className="flex-[2]" disabled={!selected.length} onClick={() => onSubmit(false)}>
            有把握
          </Button>
        </div>
        <p className="mt-3 text-center text-xs leading-5 text-slate-500">{hint}</p>
      </ActionBar>
    </>
  );
}

type Tone = 'right' | 'wrong' | 'guess';

function headline(fb: Feedback, now: number): { tone: Tone; title: string; detail: string; mastered: boolean; star: boolean } {
  if (fb.kind === 'recheck') {
    if (fb.recheck?.ok) {
      const days = fb.recheck.nextDue ? daysUntil(fb.recheck.nextDue, now) : 0;
      return { tone: 'right', title: '抽查通过，加一颗星', detail: `这个考点算真掌握了。下一次抽查在 ${days} 天后。`, mastered: false, star: true };
    }
    if (fb.correct) return { tone: 'guess', title: '蒙对了，抽查不算过', detail: '这个考点回到待消灭的列表里，重新来。先把它看懂。', mastered: false, star: false };
    return { tone: 'wrong', title: '抽查没过', detail: '这个考点回到待消灭的列表里。先把它看懂。', mastered: false, star: false };
  }
  if (!fb.correct) {
    const parked = fb.events.some((e) => e.kind === 'parked');
    return { tone: 'wrong', title: '答错了，先看懂它', detail: parked ? '这个考点这一局已经错了两次，先放下，下一局再来。' : '看每个选项的解析和考点卡，过几题会换一道题再考你。', mastered: false, star: false };
  }
  if (fb.guessed) return { tone: 'guess', title: '蒙对了，不算过关', detail: '不记错，过几题换一道题再考你。', mastered: false, star: false };
  for (const e of fb.events) {
    if (e.kind === 'mastered') {
      return { tone: 'right', title: '考点消灭！', detail: e.remaining > 0 ? `本轮还剩 ${e.remaining} 个考点。明天抽查，过了再加一颗星。` : '本轮的考点全部消灭了。', mastered: true, star: true };
    }
    if (e.kind === 'verifying') {
      return { tone: 'right', title: fb.combo >= 3 ? `连对 ${fb.combo} 题！` : '答对了', detail: `这个考点要确定地答对 ${e.need} 道才算消灭，现在 ${e.passes} 道。`, mastered: false, star: false };
    }
  }
  return { tone: 'right', title: fb.combo >= 3 ? `连对 ${fb.combo} 题！` : '答对了', detail: '', mastered: false, star: false };
}

const RESULT_TEXT: Record<Tone, { title: string; detail: string; icon: string }> = {
  right: { title: 'text-emerald-700', detail: 'text-emerald-800/80', icon: 'bg-emerald-500 text-white' },
  wrong: { title: 'text-rose-700', detail: 'text-rose-800/80', icon: 'bg-rose-500 text-white' },
  guess: { title: 'text-amber-800', detail: 'text-amber-900/80', icon: 'bg-amber-400 text-slate-900' },
};

function FeedbackView({ top, fb, question, index, deckId, now, mine, onContinue }: { top: ReactNode; fb: Feedback; question: ContentQuestion; index: DeckIndex; deckId: string; now: number; mine: boolean; onContinue: () => void }) {
  const head = headline(fb, now);
  /* 要不要展开急救卡：答错，或者抽查没过 */
  const rescue = !fb.correct || (fb.kind === 'recheck' && !fb.recheck?.ok);
  const groups = fb.groups.length ? fb.groups : [{ kpId: fb.kpId, nodeIds: [] }];
  const cards = groups.flatMap((g, i) => {
    const kp = index.kp.get(g.kpId);
    return kp ? [<KpCard key={g.kpId} kp={kp} nodeIds={g.nodeIds} index={index} title={i === 0 ? '错在这个考点' : '这道题还牵涉到'} />] : [];
  });
  const primary = index.kp.get(fb.kpId);
  const text = RESULT_TEXT[head.tone];

  return (
    <>
      <Page withBar wide={rescue}>
        <div className={cx(rescue ? '' : 'mx-auto max-w-2xl')}>{top}</div>
        {/* 手机上从上到下：题目和对错 → 考点卡 → 追问。电脑上左边是题目和追问，右边是考点卡 */}
        <div className={cx('mx-auto grid gap-4', rescue ? 'lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start' : 'max-w-2xl')}>
          <Card className={cx(fb.correct ? '' : 'animate-shake', rescue ? 'lg:col-start-1 lg:row-start-1' : '')}>
            <Stem question={question} />
            <div className="mt-5">
              <OptionList question={question} selected={fb.selected} misjudgedIds={fb.misjudgedIds} index={index} />
            </div>
          </Card>
          {rescue ? <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">{cards}</div> : null}
          <div className={cx('space-y-4', rescue ? 'lg:col-start-1 lg:row-start-2' : '')}>
            {!rescue && primary ? (
              <details className="rounded-3xl border border-slate-200/80 bg-white">
                <summary className="cursor-pointer select-none px-5 py-4 text-sm font-semibold text-slate-700">看看这个考点的结论和导图：{primary.title}</summary>
                <div className="border-t border-slate-200 p-5 sm:p-6">
                  <KpBody kp={primary} nodeIds={[]} index={index} />
                </div>
              </details>
            ) : null}
            <Tutor key={fb.questionId} deckId={deckId} questionId={fb.questionId} selected={fb.selected} guessed={fb.guessed} wrong={rescue} context={mine && primary ? { kp: primary, question } : undefined} />
          </div>
        </div>
      </Page>

      <ActionBar wide={rescue} tone={head.tone}>
        <div className="flex items-start gap-3" role="status" data-result={head.tone}>
          <span className={cx('flex h-11 w-11 shrink-0 animate-pop items-center justify-center rounded-full', text.icon)}>
            {head.tone === 'right' ? <Icon name="check" className="h-7 w-7" /> : head.tone === 'wrong' ? <Icon name="close" className="h-7 w-7" /> : <span className="text-2xl font-black leading-none">?</span>}
          </span>
          <div className="min-w-0 flex-1">
            <p data-result-title className={cx('text-lg font-extrabold leading-7', text.title)}>
              {head.title}
            </p>
            {head.detail ? <p className={cx('text-sm leading-6', text.detail)}>{head.detail}</p> : null}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <GainChips gain={fb.gain} />
              {head.star ? <Stars count={fb.stars} pop /> : null}
            </div>
          </div>
          {head.mastered ? (
            <span data-mastered aria-hidden className="mr-1 mt-1 shrink-0 animate-stamp rounded-xl border-4 border-emerald-600 px-2 py-0.5 text-xl font-black tracking-widest text-emerald-600">
              消灭
            </span>
          ) : null}
        </div>
        <div className="mt-3 sm:mx-auto sm:max-w-sm">
          <Button variant={head.tone === 'right' ? 'success' : head.tone === 'wrong' ? 'danger' : 'warning'} size="lg" className="w-full" data-continue onClick={onContinue}>
            {rescue ? '看懂了，继续' : '继续'}
          </Button>
        </div>
      </ActionBar>
      {head.mastered ? <Confetti pieces={70} /> : null}
    </>
  );
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

/** 经验值和等级：数字滚上去，等级条从开局时的位置涨到现在；升级了就说一声 */
function XpCard({ run, profile }: { run: RunStats; profile: Profile }) {
  const before = levelOf(run.xpBefore);
  const after = levelOf(profile.xp);
  const up = after.level > before.level;
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGrown(true), 150);
    return () => window.clearTimeout(timer);
  }, []);
  const shown = grown ? after.progress : up ? 0 : before.progress;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
          <Icon name="bolt" className="h-7 w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-2xl font-extrabold leading-8 tabular-nums text-slate-900" data-summary-xp={run.xp}>
            +<CountUp to={run.xp} /> 经验值
          </p>
          <p className="text-sm text-slate-500">
            Lv.{after.level} {after.title} · 再拿 {Math.max(0, after.next - profile.xp)} 升级
          </p>
        </div>
        {up ? (
          <span data-level-up className="shrink-0 animate-pop rounded-full bg-gradient-to-r from-violet-500 to-indigo-600 px-3 py-1.5 text-sm font-extrabold text-white">
            升级了
          </span>
        ) : null}
      </div>
      <div className="mt-3">
        <ProgressBar done={Math.round(shown * 1000)} total={1000} thick />
      </div>
    </Card>
  );
}

/** 连续天数和今天的目标 */
function StreakCard({ profile, dailyGoal, now }: { profile: Profile; dailyGoal: number; now: number }) {
  const streak = streakOf(profile.days, now);
  const today = todayStat(profile, now);
  const week = recentDays(profile.days, now, 7);
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100">
          <Icon name="flame" className="h-7 w-7 animate-wiggle text-orange-500" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold leading-7 text-slate-900" data-summary-streak={streak.count}>
            连续学习 {streak.count} 天
          </p>
          <p className="text-sm text-slate-500">{today.xp >= dailyGoal ? `今天的目标达成了（${today.xp} / ${dailyGoal}）` : `今天 ${today.xp} / ${dailyGoal}，还差 ${dailyGoal - today.xp}`}</p>
        </div>
      </div>
      <div className="mt-3 flex justify-between gap-1">
        {week.map((d) => (
          <span key={d.key} className="flex flex-1 flex-col items-center gap-1">
            <span className={cx('flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold', d.stat?.answered ? 'bg-orange-400 text-white' : 'bg-slate-100 text-slate-400', d.today ? 'animate-pop ring-2 ring-orange-300 ring-offset-2' : '')}>
              {d.stat?.answered ? <Icon name="check" className="h-4 w-4" /> : d.date}
            </span>
            <span className={cx('text-[10px]', d.today ? 'font-bold text-slate-700' : 'text-slate-400')}>{d.today ? '今天' : `周${WEEK[d.weekday]}`}</span>
          </span>
        ))}
      </div>
    </Card>
  );
}

/** 这一局新拿到的成就 */
function NewBadges({ ids }: { ids: string[] }) {
  const fresh = BADGES.filter((b) => ids.includes(b.id));
  if (!fresh.length) return null;
  return (
    <Card accent="amber">
      <h2 className="text-base font-extrabold text-slate-900">新成就</h2>
      <ul className="mt-3 space-y-3">
        {fresh.map((b) => (
          <li key={b.id} className="flex items-center gap-3">
            <BadgeMedal badge={b} got pop />
            <span>
              <span className="block text-[15px] font-extrabold text-slate-900">{b.title}</span>
              <span className="block text-sm text-slate-500">{b.how}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Tile({ label, value, tone }: { label: string; value: ReactNode; tone: string }) {
  return (
    <div className={cx('rounded-2xl px-3 py-3 text-center', tone)}>
      <p className="text-2xl font-extrabold leading-8 tabular-nums">{value}</p>
      <p className="text-xs font-semibold opacity-80">{label}</p>
    </div>
  );
}

function SummaryView({ why, run, left, sessionSize, profile, dailyGoal, now, onAgain, onExit }: { why: 'length' | 'parked' | 'done'; run: RunStats; left: number; sessionSize: number; profile: Profile; dailyGoal: number; now: number; onAgain: () => void; onExit: () => void }) {
  const total = run.results.length;
  const right = run.results.filter((r) => r === 'right').length;
  const perfect = total >= 3 && right === total;
  const levelUp = levelOf(profile.xp).level > levelOf(run.xpBefore).level;
  /* 今天的目标是在这一局里达成的 */
  const todayXp = todayStat(profile, now).xp;
  const goalHit = todayXp >= dailyGoal && todayXp - run.xp < dailyGoal;
  const title = run.kind === 'recheck' ? '抽查做完了' : perfect ? '完美一局' : run.mastered ? `这一局消灭了 ${run.mastered} 个考点` : right * 2 >= total ? '稳住了' : '这一局先到这里';
  const detail =
    run.kind === 'recheck'
      ? `抽查了 ${total} 个考点，通过 ${right} 个。没过的回到了待消灭的列表。`
      : run.kind === 'practice'
        ? `这一关练了 ${total} 道。`
        : why === 'parked'
          ? '剩下的考点这一局都错了两次，先放下。开新的一局再来。'
          : `这一局做了 ${sessionSize} 道题。歇一下，或者接着来。`;
  return (
    <Page>
      {perfect || levelUp || goalHit || run.badges.length ? <Confetti pieces={110} /> : null}
      <div data-summary data-goal-hit={goalHit} className="space-y-4">
        <header className="pt-4 text-center">
          <span className={cx('mx-auto flex h-20 w-20 animate-pop items-center justify-center rounded-full text-white', perfect ? 'bg-gradient-to-br from-yellow-300 to-amber-500 shadow-[0_5px_0_0_#b45309]' : 'bg-gradient-to-br from-indigo-500 to-violet-600 shadow-[0_5px_0_0_#3730a3]')}>
            <Icon name={perfect ? 'trophy' : run.mastered ? 'star' : 'check'} className="h-10 w-10" />
          </span>
          <h1 className="mt-4 text-[26px] font-extrabold leading-9 tracking-tight text-slate-900">{title}</h1>
          <p className="mx-auto mt-1 max-w-[26em] text-[15px] leading-7 text-slate-600">{detail}</p>
          {run.kind !== 'recheck' ? (
            <p className="mt-1 text-sm font-semibold text-slate-500">
              本轮还剩 <span className="text-lg font-extrabold tabular-nums text-slate-900">{left}</span> 个考点
            </p>
          ) : null}
        </header>

        <div className="grid grid-cols-3 gap-3">
          <Tile label={run.kind === 'recheck' ? '通过' : '答对'} value={`${right}/${total}`} tone="bg-emerald-50 text-emerald-800" />
          <Tile label="消灭考点" value={run.mastered} tone="bg-amber-50 text-amber-800" />
          <Tile label="最高连对" value={run.bestCombo} tone="bg-orange-50 text-orange-800" />
        </div>

        <XpCard run={run} profile={profile} />
        <StreakCard profile={profile} dailyGoal={dailyGoal} now={now} />
        <NewBadges ids={run.badges} />

        <div className="flex flex-col gap-3 pt-2">
          <Button size="lg" data-again onClick={onAgain}>
            {run.kind === 'round' ? '再来一局' : '继续闯关'}
          </Button>
          <Button size="lg" variant="secondary" onClick={onExit}>
            回到地图
          </Button>
        </div>
      </div>
    </Page>
  );
}

function ClearedView({ round, deck, index, run, profile, now, onNext, onExit }: { round: RoundState; deck: ContentDeck; index: DeckIndex; run: RunStats; profile: Profile; now: number; onNext: (opts: StartOptions) => void; onExit: () => void }) {
  const wrong = mistakes(round, deck);
  const [scope, setScope] = useState<'all' | 'wrongOnly'>('all');
  const [skip, setSkip] = useState<string[]>([]);
  const streak = streakOf(profile.days, now);
  const choice = (value: 'all' | 'wrongOnly', label: string, disabled = false) => (
    <label
      className={cx(
        'flex min-h-12 items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold ring-2 ring-inset',
        disabled ? 'cursor-not-allowed bg-slate-50 text-slate-400 ring-slate-200' : 'cursor-pointer',
        !disabled && scope === value ? 'bg-indigo-50 text-indigo-800 ring-indigo-500' : '',
        !disabled && scope !== value ? 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50' : '',
      )}
    >
      <input type="radio" name="scope" className="h-4 w-4 accent-indigo-600" checked={scope === value} disabled={disabled} onChange={() => setScope(value)} />
      {label}
    </label>
  );

  return (
    <Page>
      <Confetti pieces={200} />
      <div data-cleared className="space-y-4">
        <header className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-amber-400 via-amber-400 to-orange-500 px-6 py-8 text-center text-white shadow-[0_6px_0_0_#b45309]">
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/15" />
          <span className="relative mx-auto flex h-24 w-24 animate-pop items-center justify-center rounded-full bg-white/25">
            <Icon name="trophy" className="h-14 w-14" />
          </span>
          <p className="relative mt-4 text-sm font-bold text-white/90">第 {round.round} 轮</p>
          <h1 className="relative text-4xl font-extrabold leading-[1.2] tracking-tight">清零了</h1>
          <p className="relative mx-auto mt-2 max-w-[24em] text-[15px] leading-7 text-white/95">这一轮一共做了 {round.answered} 道题。已消灭的考点从明天起会抽查，过了再加一颗星。</p>
        </header>

        <div className="grid grid-cols-3 gap-3">
          <Tile label="消灭考点" value={Object.values(round.progress).filter((p) => p.status === 'MASTERED').length} tone="bg-amber-50 text-amber-800" />
          <Tile label="这一局经验值" value={`+${run.xp}`} tone="bg-violet-50 text-violet-800" />
          <Tile label="连续天数" value={streak.count} tone="bg-orange-50 text-orange-800" />
        </div>

        <NewBadges ids={run.badges} />

        <Card>
          <h2 className="text-base font-extrabold text-slate-900">错过的考点</h2>
          {wrong.length ? (
            <ul className="mt-2 divide-y divide-slate-200">
              {wrong.map(({ kp, errors }) => (
                <li key={kp.id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1 text-[15px] leading-6 text-slate-800">{kp.title}</span>
                  <Badge>{index.tier.get(kp.tier)?.label ?? kp.tier}</Badge>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-rose-700">累计错 {errors} 次</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[15px] leading-7 text-slate-600">到现在一个考点都没有答错过。</p>
          )}
        </Card>

        <Card>
          <h2 className="text-base font-extrabold text-slate-900">再来一轮</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">下一轮按累计答错的次数从多到少排，错得多的先来。地图上的关卡和星星按新的一轮重新算，经验值、等级和成就都保留。</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {choice('all', '全部考点再来一遍')}
            {choice('wrongOnly', `只练错过的（${wrong.length} 个）`, wrong.length === 0)}
          </div>
          {scope === 'all' ? (
            <div className="mt-4">
              <TierSkip deck={deck} value={skip} onChange={setSkip} />
            </div>
          ) : null}
          <div className="mt-6 flex flex-col gap-3">
            <Button size="lg" onClick={() => onNext({ scope, skipTiers: scope === 'all' ? skip : [], sort: 'errors' })}>
              开始第 {round.round + 1} 轮
            </Button>
            <Button size="lg" variant="secondary" onClick={onExit}>
              回到地图
            </Button>
          </div>
        </Card>
      </div>
    </Page>
  );
}

/** 报错：选一个原因，可以补一句说明。自己的题库可以顺手把题删掉 */
function ReportDialog({ mine, onClose, onSubmit }: { mine: boolean; onClose: () => void; onSubmit: (reason: string, note: string, remove: boolean) => void }) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0].id);
  const [note, setNote] = useState('');
  const [remove, setRemove] = useState(mine);
  return (
    <Dialog title="这道题哪里有问题？" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(reason, note.trim(), mine && remove);
        }}
      >
        <fieldset className="space-y-2">
          <legend className="sr-only">原因</legend>
          {REPORT_REASONS.map((r) => (
            <label
              key={r.id}
              className={cx(
                'flex h-12 cursor-pointer items-center gap-3 rounded-2xl px-4 text-[15px] font-semibold ring-2 ring-inset',
                reason === r.id ? 'bg-indigo-50 text-indigo-800 ring-indigo-500' : 'bg-white text-slate-800 ring-slate-200 hover:bg-slate-50',
              )}
            >
              <input type="radio" name="reason" className="h-4 w-4 accent-indigo-600" checked={reason === r.id} onChange={() => setReason(r.id)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="mt-4 block">
          <span className="text-sm font-semibold text-slate-900">补一句说明（可以不写）</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="比如：B 项按第一百四十五条应该是对的"
            className="mt-1.5 block w-full rounded-2xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-[15px] leading-6 text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
        </label>
        {mine ? (
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-[15px] leading-6 text-slate-800">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-indigo-600" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            <span>
              把这道题从我的题库里删掉
              <span className="block text-xs leading-5 text-slate-500">删掉以后不能恢复。一个考点的题都删完了，这个考点也会一起去掉。</span>
            </span>
          </label>
        ) : null}
        <p className="mt-4 text-xs leading-5 text-slate-500">{mine ? '你的题库只在这台设备上。报错只会发送题号、原因和你写的说明，不发送题目内容。' : '报错会发给我们核对，包含题号、原因和你写的说明。'}</p>
        <div className="mt-5 flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" className="flex-[2]">
            提交
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
