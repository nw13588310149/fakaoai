'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { dueRechecks } from '@fakao/core';
import type { RoundState, StartOptions } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { daysUntil, mistakes, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { BADGES, levelOf, recentDays, streakOf, todayStat } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import type { Saved } from '@/lib/progress-store';
import { readPlayClock, writePlayClock } from '@/lib/play-session';
import { formatRoute } from '@/lib/route';
import { clockText, durationText, percent, stageTitleOf } from '@/lib/today';
import { REPORT_REASONS } from '@/lib/view';
import type { Feedback, PlayView, QuestionReason, Report, RunKind, RunStats } from '@/lib/view';
import { BadgeMedal, Combo, Confetti, CountUp, GainChips, SealStamp, Stars } from './fx';
import { KpBody, OptionAnalysis, OptionList, Stem } from './question';
import { TierSkip } from './tier-skip';
import { Tutor } from './tutor';
import { NOTE_TEXT_MAX } from '@/lib/notes';
import { ActionBar, Badge, Button, buttonClass, Card, cx, Dialog, Icon, IconButton, inputClass, ProgressBar, Tabs } from './ui';

interface PlayProps {
  deck: ContentDeck;
  index: DeckIndex;
  saved: Saved;
  now: number;
  view: PlayView;
  selected: string[];
  run: RunStats;
  combo: number;
  sessionSize: number;
  profile: Profile;
  dailyGoal: number;
  /** 现在这道题收藏了没有 */
  fav: boolean;
  onFav: (questionId: string) => void;
  /** 举一反三：把同考点的这几道题连着练一遍 */
  onVariant: (questionIds: string[]) => void;
  /** 这道题上记的笔记（没有是空串），和保存笔记（写空就是删掉） */
  note: string;
  onNote: (text: string) => void;
  onToggle: (id: string) => void;
  onSubmit: (guessed: boolean) => void;
  onContinue: () => void;
  onAgain: () => void;
  onNextRound: (opts: StartOptions) => void;
  onExit: () => void;
  onReport: (report: Report) => void;
}

/** 这道题这一轮是不是已经确定地答对过 */
const passedIn = (saved: Saved, q: ContentQuestion): boolean => Boolean(saved.round.progress[q.primaryKpId]?.passedQuestionIds.includes(q.id));

const KIND_TITLE: Record<RunKind, string> = { round: '今日练习', recheck: '到期抽查', practice: '专项练习' };

/**
 * 答题页：整屏，不显示全局导航。三步：答题 → 反馈与解析（电脑上左题右解，手机上题目在上、解析分页签）→ 结算。
 * 过没过、考点算不算掌握都是引擎定的，这里只管显示和计时。
 */
export function Play({ deck, index, saved, now, view, selected, run, combo, sessionSize, profile, dailyGoal, fav, onFav, onVariant, note, onNote, onToggle, onSubmit, onContinue, onAgain, onNextRound, onExit, onReport }: PlayProps) {
  const [reporting, setReporting] = useState(false);
  const [toast, setToast] = useState('');
  const [, setBeat] = useState(0);
  /* 这道题用了多久、这一组一共用了多久（只是给考生看的，不参与任何判定） */
  const [spent, setSpent] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const questionStart = useRef(Date.now());
  const sessionStart = useRef(Date.now());

  const step = view.name === 'question' ? `q:${view.questionId}:${run.results.length}` : view.name === 'feedback' ? `f:${view.fb.questionId}:${run.results.length}` : view.name;
  /* 刷新后接着计时：一组的开始时间记在战绩里；这道题的开始时间、交卷时的用时按步骤记在 sessionStorage，同一步就接着算 */
  if (run.startedAt) sessionStart.current = run.startedAt;
  useEffect(() => {
    const at = Date.now();
    const clock = readPlayClock();
    if (view.name === 'question') {
      if (run.results.length === 0 && !run.startedAt) sessionStart.current = at;
      questionStart.current = clock.q?.step === step ? clock.q.at : at;
      writePlayClock({ q: { step, at: questionStart.current } });
    } else if (view.name === 'feedback') {
      const used = clock.f?.step === step ? clock.f.spent : at - questionStart.current;
      setSpent(used);
      writePlayClock({ ...clock, f: { step, spent: used } });
    } else {
      setElapsed(at - sessionStart.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /* 换题、交卷后刚点的按钮被卸载，焦点会掉回 body：把焦点放到这一步的内容上，键盘和读屏用户不用从页面顶上重新找 */
  const stage = useRef<HTMLDivElement | null>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body && document.contains(active)) return;
    stage.current?.focus({ preventScroll: true });
  }, [step]);

  /* 顶上的计时每秒跳一下 */
  const ticking = view.name === 'question' || view.name === 'feedback';
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setBeat((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /* 键盘：数字键或字母键选选项，回车提交、继续 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reporting || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select')) return;
      if (document.querySelector('[role="dialog"]')) return;
      const onOtherControl = Boolean(target?.closest('button, a, summary')) && !target?.closest('[data-option]');
      if (view.name === 'question') {
        const question = index.question.get(view.questionId);
        if (!question) return;
        const n = Number(e.key);
        const byLetter = e.key.length === 1 ? question.options.find((o) => o.id.toLowerCase() === e.key.toLowerCase()) : undefined;
        if (Number.isInteger(n) && n >= 1 && n <= question.options.length) {
          e.preventDefault();
          onToggle(question.options[n - 1].id);
        } else if (byLetter) {
          e.preventDefault();
          onToggle(byLetter.id);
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
  if (view.name === 'summary') return <SummaryView why={view.why} run={run} left={sum.left} sessionSize={sessionSize} profile={profile} dailyGoal={dailyGoal} now={now} elapsed={elapsed} onAgain={onAgain} onExit={onExit} />;
  if (view.name === 'cleared') return <ClearedView round={saved.round} deck={deck} index={index} run={run} profile={profile} now={now} onNext={onNextRound} onExit={onExit} />;

  const question = index.question.get(view.name === 'question' ? view.questionId : view.fb.questionId);
  if (!question) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 pt-10">
        <Card className="text-center">
          <p className="text-[15px] leading-7 text-ink-2">这道题已经不在题库里了。</p>
          <Button className="mt-4" onClick={onExit}>
            回到今日
          </Button>
        </Card>
      </main>
    );
  }

  const mine = deck.visibility === 'private';
  const kind: RunKind = view.name === 'question' ? view.kind : view.fb.kind;
  const answering = view.name === 'question';
  const current = run.results.length + (answering ? 1 : 0);
  const dueLeft = kind === 'recheck' ? dueRechecks(saved.round, now).length : 0;
  const total = kind === 'round' ? Math.max(sessionSize, current) : kind === 'recheck' ? Math.max(current, run.results.length + dueLeft) : Math.max(run.total ?? 1, current);
  const kp = index.kp.get(question.primaryKpId);

  return (
    <div className="min-h-dvh" data-play={view.name}>
      <TopBar
        title={run.title ?? KIND_TITLE[kind]}
        sub={kp ? stageTitleOf(deck, kp) : ''}
        current={current}
        total={total}
        clock={clockText(Date.now() - sessionStart.current)}
        questionClock={clockText(answering ? Date.now() - questionStart.current : spent)}
        combo={view.name === 'feedback' ? view.fb.combo : combo}
        results={run.results}
        left={kind === 'round' ? sum.left : null}
        fav={fav}
        onFav={() => {
          setToast(fav ? '已取消收藏。' : '收藏好了，在「我的 → 收藏」里能找到。');
          onFav(question.id);
        }}
        onExit={onExit}
        onReport={() => setReporting(true)}
      />
      <div ref={stage} tabIndex={-1} className="outline-none" aria-label={answering ? `第 ${current} 题` : '答题结果与解析'}>
      {view.name === 'question' ? (
        <QuestionView key={step} question={question} reason={view.reason} selected={selected} onToggle={onToggle} onSubmit={onSubmit} />
      ) : (
        <FeedbackView
          key={step}
          fb={view.fb}
          question={question}
          index={index}
          deckId={deck.id}
          now={now}
          mine={mine}
          spent={spent}
          siblings={deck.questions
            .filter((q) => q.primaryKpId === view.fb.kpId && q.id !== view.fb.questionId)
            .sort((a, b) => Number(passedIn(saved, a)) - Number(passedIn(saved, b)))
            .slice(0, 3)}
          onVariant={onVariant}
          note={note}
          onNote={onNote}
          onContinue={onContinue}
        />
      )}
      </div>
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
        <p role="status" data-toast className="fixed left-1/2 top-[68px] z-50 w-max max-w-[90vw] -translate-x-1/2 animate-rise rounded-full bg-inverse px-4 py-2 text-[13px] font-medium text-inverse-fg shadow-pop">
          {toast}
        </p>
      ) : null}
    </div>
  );
}

/** 顶条：退出、这一组的名字、第几题、计时、收藏、报错。答题时只留这一条，没有全局导航 */
function TopBar({
  title,
  sub,
  current,
  total,
  clock,
  questionClock,
  combo,
  results,
  left,
  fav,
  onFav,
  onExit,
  onReport,
}: {
  title: string;
  sub: string;
  current: number;
  total: number;
  /** 这一组一共用了多久 */
  clock: string;
  /** 这道题用了多久：答题时一直走，交卷后停在这道题的用时 */
  questionClock: string;
  combo: number;
  results: RunStats['results'];
  left: number | null;
  fav: boolean;
  onFav: () => void;
  onExit: () => void;
  onReport: () => void;
}) {
  const count = (
    <span className="num shrink-0 text-sm font-semibold text-ink-3" data-count={`${current}/${total}`}>
      <span className="text-brand">{current}</span>/{total}
    </span>
  );
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur-sm" data-run={results.join(',')}>
      <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center gap-1 px-1.5 sm:px-4 lg:px-6">
        <IconButton label="退出，回到今日" icon="close" data-exit onClick={onExit} />
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink lg:flex-none">
          {title}
          {sub ? <span className="font-normal text-ink-3"> · {sub}</span> : null}
        </p>
        <div className="hidden min-w-0 flex-1 items-center justify-center gap-3 lg:flex">
          {count}
          <div className="w-56">
            <ProgressBar done={current} total={total} label="这一组的进度" />
          </div>
          {left !== null ? (
            <span className="num text-xs text-ink-4" data-left>
              这一轮还剩 {left} 个考点
            </span>
          ) : null}
        </div>
        <span className="px-1 lg:hidden">{count}</span>
        <span className="hidden sm:block">
          <Combo count={combo} />
        </span>
        {/* 计时：手机上也显示。主数字是这道题的用时，宽屏再带上这一组的总用时 */}
        <span className="num inline-flex shrink-0 items-center gap-1 px-1 text-[13px] text-ink-3 sm:px-2" title={`这道题 ${questionClock}，这一组一共 ${clock}`} data-clock={questionClock}>
          <Icon name="timer" className="h-4 w-4" />
          <span aria-label={`这道题已用 ${questionClock}`}>{questionClock}</span>
          <span className="hidden text-ink-4 sm:inline" aria-label={`这一组已用 ${clock}`} data-session-clock>
            · 共 {clock}
          </span>
        </span>
        <IconButton label={fav ? '取消收藏' : '收藏这道题'} icon="star" active={fav} data-fav={fav} className={fav ? 'text-gold' : ''} onClick={onFav} />
        <IconButton label="这道题有问题，报错" icon="flag" data-report onClick={onReport} />
      </div>
      <ProgressBar done={current} total={total} className="h-[3px] rounded-none lg:hidden" />
    </header>
  );
}

const TYPE_SHORT: Record<ContentQuestion['type'], string> = { single: '单选', multi: '多选', indefinite: '不定项', judge: '判断' };

const LEAD: Record<QuestionReason, string | undefined> = {
  retry: '这个考点你刚才答错过，换一道题再来。',
  verify: '再确定地答对这一道，这个考点就掌握了。',
  recheck: '抽查：这个考点你之前掌握了，看看还记不记得。',
  practice: undefined,
  new: undefined,
  squeeze: undefined,
};

function QuestionView({ question, reason, selected, onToggle, onSubmit }: { question: ContentQuestion; reason: QuestionReason; selected: string[]; onToggle: (id: string) => void; onSubmit: (guessed: boolean) => void }) {
  const hint = reason === 'recheck' ? '抽查时蒙对也算没过：拿不准就点「没把握」。' : '拿不准就点「没把握」：蒙对不算掌握，也不记错。';
  return (
    <>
      <main className="mx-auto w-full max-w-3xl px-4 pb-44 pt-5 sm:px-6 lg:pt-8">
        <Card className="animate-rise" data-question={question.id}>
          <Stem question={question} lead={LEAD[reason]} />
          <div className="mt-5">
            <OptionList question={question} selected={selected} onToggle={onToggle} />
          </div>
        </Card>
        <p className="mt-3 hidden items-center justify-center gap-1.5 text-xs text-ink-4 lg:flex">
          <Icon name="keyboard" className="h-3.5 w-3.5" />
          数字键或字母键选择，回车提交
        </p>
      </main>
      <ActionBar width="mid">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="lg" className="flex-1" disabled={!selected.length} data-guess onClick={() => onSubmit(true)}>
            没把握
          </Button>
          <Button size="lg" className="flex-[2]" disabled={!selected.length} data-submit onClick={() => onSubmit(false)}>
            提交答案
          </Button>
        </div>
        <p className="mt-2 text-center text-xs leading-5 text-ink-3">{hint}</p>
      </ActionBar>
    </>
  );
}

type Tone = 'right' | 'wrong' | 'guess';

function headline(fb: Feedback, now: number): { tone: Tone; title: string; detail: string; mastered: boolean; star: boolean } {
  if (fb.kind === 'recheck') {
    if (fb.recheck?.ok) {
      const days = fb.recheck.nextDue ? daysUntil(fb.recheck.nextDue, now) : 0;
      return { tone: 'right', title: '抽查通过', detail: days > 0 ? `记住了。下一次抽查在 ${days} 天后。` : '记住了。', mastered: false, star: true };
    }
    if (fb.correct) return { tone: 'guess', title: '蒙对了，抽查不算通过', detail: '这个考点回到待掌握，先把解析看懂。', mastered: false, star: false };
    return { tone: 'wrong', title: '抽查没通过', detail: '这个考点回到待掌握，趁现在把它弄懂。', mastered: false, star: false };
  }
  if (!fb.correct) {
    const parked = fb.events.some((e) => e.kind === 'parked');
    return { tone: 'wrong', title: '回答错误', detail: parked ? '这个考点这一组已经错了两次，先放一放，下一组再练。' : '先把解析看懂。隔几题会换一道同考点的题再考你。', mastered: false, star: false };
  }
  if (fb.guessed) return { tone: 'guess', title: '蒙对了，不算掌握', detail: '没把握的题不记错，隔几题换一道再确认。', mastered: false, star: false };
  for (const e of fb.events) {
    if (e.kind === 'mastered') return { tone: 'right', title: '回答正确，考点已掌握', detail: e.remaining > 0 ? `这一轮还剩 ${e.remaining} 个考点。明天会抽查它。` : '这一轮的考点全部掌握了。', mastered: true, star: true };
    if (e.kind === 'verifying') return { tone: 'right', title: '回答正确', detail: `这个考点要确定地答对 ${e.need} 道，现在 ${e.passes}/${e.need}。`, mastered: false, star: false };
  }
  return { tone: 'right', title: '回答正确', detail: '', mastered: false, star: false };
}

const RESULT_LOOK: Record<Tone, { box: string; title: string; dot: string }> = {
  right: { box: 'border-ok-line bg-ok-soft', title: 'text-ok-ink', dot: 'bg-ok' },
  wrong: { box: 'border-bad-line bg-bad-soft', title: 'text-bad-ink', dot: 'bg-bad' },
  guess: { box: 'border-warn-line bg-warn-soft', title: 'text-warn-ink', dot: 'bg-warn' },
};

function ResultIcon({ tone, className }: { tone: Tone; className?: string }) {
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-full text-white', RESULT_LOOK[tone].dot, className)}>
      {tone === 'right' ? <Icon name="check" /> : tone === 'wrong' ? <Icon name="close" /> : <span className="text-lg font-bold leading-none">?</span>}
    </span>
  );
}

/** 我的笔记：记在这道题上，写完点保存；写空再保存就是删掉 */
function NoteCard({ note, onNote }: { note: string; onNote: (text: string) => void }) {
  const [draft, setDraft] = useState(note);
  const [done, setDone] = useState('');
  const dirty = draft.trim() !== note.trim();
  return (
    <Card data-note-card={note ? 'has' : 'none'}>
      <PanelTitle icon="edit">我的笔记</PanelTitle>
      <textarea
        rows={3}
        maxLength={NOTE_TEXT_MAX}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setDone('');
        }}
        placeholder="这道题错在哪、要记住什么，写给以后的自己"
        aria-label="我的笔记"
        className={cx(inputClass, 'resize-y')}
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          size="sm"
          variant="secondary"
          disabled={!dirty}
          data-note-save
          onClick={() => {
            onNote(draft);
            setDone(draft.trim() ? '保存了，在「我的 → 我的收藏 → 笔记」里能看到。' : '这条笔记删掉了。');
          }}
        >
          保存笔记
        </Button>
        <span className="text-xs leading-5 text-ink-3" aria-live="polite" data-note-done>
          {done}
        </span>
      </div>
    </Card>
  );
}

function PanelTitle({ icon, children, aside }: { icon: 'listChecks' | 'target' | 'sparkle' | 'refresh' | 'edit'; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Icon name={icon} className="h-[18px] w-[18px] text-brand" />
      <h3 className="text-[15px] font-bold text-ink">{children}</h3>
      {aside ? <span className="ml-auto">{aside}</span> : null}
    </div>
  );
}

function FeedbackView({
  fb,
  question,
  index,
  deckId,
  now,
  mine,
  spent,
  siblings,
  onVariant,
  note,
  onNote,
  onContinue,
}: {
  fb: Feedback;
  question: ContentQuestion;
  index: DeckIndex;
  deckId: string;
  now: number;
  mine: boolean;
  spent: number;
  /** 同一个考点的其他题（最多三道，没做对过的在前） */
  siblings: ContentQuestion[];
  onVariant: (questionIds: string[]) => void;
  note: string;
  onNote: (text: string) => void;
  onContinue: () => void;
}) {
  const head = headline(fb, now);
  const look = RESULT_LOOK[head.tone];
  const [tab, setTab] = useState<'why' | 'kp' | 'ask'>('why');
  const panels = useRef<HTMLDivElement | null>(null);
  const rescue = !fb.correct || (fb.kind === 'recheck' && !fb.recheck?.ok);
  const groups = fb.groups.length ? fb.groups : [{ kpId: fb.kpId, nodeIds: [] as string[] }];
  const primary = index.kp.get(fb.kpId);
  const answerText = question.options
    .filter((o) => o.correct)
    .map((o) => o.id)
    .join('、');
  const aiWritten = question.review.aiGenerated || question.review.status !== 'approved';
  const show = (id: typeof tab): string => cx(tab === id ? '' : 'hidden', 'lg:block');

  return (
    <>
      <main className="mx-auto grid w-full max-w-[1120px] gap-4 px-4 pb-32 pt-5 sm:px-6 lg:grid-cols-2 lg:items-start lg:gap-5 lg:px-6 lg:pt-8">
        <Card className={cx('scroll-thin lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-180px)] lg:overflow-y-auto', fb.correct ? '' : 'animate-shake')} data-question={question.id}>
          <Stem question={question} />
          <div className="mt-5">
            <OptionList question={question} selected={fb.selected} misjudgedIds={fb.misjudgedIds} />
          </div>
        </Card>

        <div className="min-w-0 space-y-4 lg:animate-slide">
          <section role="status" data-result={head.tone} className={cx('animate-rise rounded-2xl border px-4 py-4 sm:px-5 lg:animate-none', look.box)}>
            <div className="flex items-start gap-3">
              <ResultIcon tone={head.tone} className="h-10 w-10 animate-pop" />
              <div className="min-w-0 flex-1">
                <p data-result-title className={cx('text-lg font-bold leading-7', look.title)}>
                  {head.title}
                </p>
                {head.detail ? <p className="mt-0.5 text-sm leading-6 text-ink-2">{head.detail}</p> : null}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
                  <span>
                    正确答案 <strong className="font-bold text-ok-ink">{answerText}</strong>
                  </span>
                  <span>
                    你选的 <strong className={cx('font-bold', fb.correct ? 'text-ok-ink' : 'text-bad-ink')}>{fb.selected.join('、') || '没选'}</strong>
                  </span>
                  {spent >= 800 ? <span className="num">用时 {durationText(spent)}</span> : null}
                  <GainChips gain={fb.gain} />
                  {head.star ? <Stars count={fb.stars} size="sm" pop /> : null}
                </div>
              </div>
            </div>
          </section>

          <div ref={panels} className="scroll-mt-20 lg:hidden">
            <Tabs
              label="解析"
              tone="brand"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'why', label: '解析' },
                { id: 'kp', label: '考点' },
                { id: 'ask', label: '问 AI' },
              ]}
            />
          </div>

          <Card className={show('why')}>
            <PanelTitle icon="listChecks" aside={aiWritten ? <Badge tone="warn">{question.review.aiGenerated ? 'AI 生成' : '待审'}</Badge> : <Badge tone="ok">已审核</Badge>}>
              逐项解析
            </PanelTitle>
            <OptionAnalysis question={question} selected={fb.selected} misjudgedIds={fb.misjudgedIds} index={index} />
          </Card>

          <div className={cx('space-y-4', show('kp'))}>
            {groups.map((g, i) => {
              const kp = index.kp.get(g.kpId);
              if (!kp) return null;
              return (
                <Card key={g.kpId}>
                  <PanelTitle icon="target">{rescue ? (i === 0 ? '失分考点' : '关联考点') : '这道题的考点'}</PanelTitle>
                  <KpBody kp={kp} nodeIds={g.nodeIds} index={index} />
                </Card>
              );
            })}

            <Card data-variants={siblings.length}>
              <PanelTitle icon="refresh">举一反三</PanelTitle>
              {siblings.length ? (
                <>
                  <p className="text-[13px] leading-6 text-ink-3">同一个考点还有 {siblings.length} 道题，换个问法再练一遍。</p>
                  <ol className="mt-2 divide-y divide-line">
                    {siblings.map((q, i) => (
                      <li key={q.id} className="flex items-center gap-3 py-2.5">
                        <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-xs font-semibold text-brand-ink">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-ink">{q.stem}</span>
                        <Badge>{TYPE_SHORT[q.type]}</Badge>
                      </li>
                    ))}
                  </ol>
                  <Button variant="outline" className="mt-3 w-full sm:w-auto" data-variant-start onClick={() => onVariant(siblings.map((q) => q.id))}>
                    <Icon name="play" filled className="h-3.5 w-3.5" />
                    练这 {siblings.length} 道
                  </Button>
                  <p className="mt-2 text-xs leading-5 text-ink-4">会先离开现在这一组；进度都记着，练完可以接着做今日练习。</p>
                </>
              ) : (
                <p className="text-[13px] leading-6 text-ink-3">这个考点在题库里只有这一道题。可以在「问 AI」里点「换个情形还成立吗？」，让它换个情形讲一遍。</p>
              )}
            </Card>

            <NoteCard note={note} onNote={onNote} />
          </div>

          <Card className={show('ask')}>
            <Tutor key={fb.questionId} deckId={deckId} questionId={fb.questionId} selected={fb.selected} guessed={fb.guessed} wrong={rescue} context={mine && primary ? { kp: primary, question } : undefined} />
          </Card>
        </div>
      </main>

      <ActionBar width="wide">
        <div className="flex items-center gap-3">
          <p className="hidden min-w-0 flex-1 items-center gap-2.5 text-sm text-ink-2 lg:flex">
            <ResultIcon tone={head.tone} className="h-7 w-7 [&_svg]:h-4 [&_svg]:w-4" />
            <span className={cx('font-semibold', look.title)}>{head.title}</span>
            <span className="text-ink-4">按回车继续</span>
          </p>
          <Button
            variant="secondary"
            size="lg"
            className="flex-1 lg:hidden"
            data-ask
            onClick={() => {
              setTab('ask');
              window.requestAnimationFrame(() => panels.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
            }}
          >
            <Icon name="sparkle" className="h-4 w-4" />
            问 AI
          </Button>
          <Button size="lg" className="flex-[2] lg:w-56 lg:flex-none" data-continue onClick={onContinue}>
            {rescue ? '看懂了，下一题' : '下一题'}
            <Icon name="next" className="h-4 w-4" />
          </Button>
        </div>
      </ActionBar>

      {head.mastered ? <SealStamp text="已掌握" /> : null}
    </>
  );
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const DOT: Record<RunStats['results'][number], { box: string; label: string }> = {
  right: { box: 'bg-ok text-white', label: '答对' },
  guess: { box: 'bg-warn text-white', label: '蒙对' },
  wrong: { box: 'bg-bad text-white', label: '答错' },
};

function Tile({ label, value, tone = 'ink' }: { label: string; value: ReactNode; tone?: 'ink' | 'ok' | 'brand' }) {
  const color = { ink: 'text-ink', ok: 'text-ok-ink', brand: 'text-brand-ink' }[tone];
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-4 text-center shadow-card">
      <p className={cx('num text-2xl font-bold leading-8 tracking-tight', color)}>{value}</p>
      <p className="mt-0.5 text-xs text-ink-3">{label}</p>
    </div>
  );
}

/** 结算页和清零页顶上只有一个关闭按钮 */
function PlainBar({ onExit }: { onExit: () => void }) {
  return (
    <header className="mx-auto flex h-14 w-full max-w-2xl items-center px-1.5 sm:px-4">
      <IconButton label="关闭，回到今日" icon="close" data-exit onClick={onExit} />
    </header>
  );
}

function NewBadges({ ids }: { ids: string[] }) {
  const fresh = BADGES.filter((b) => ids.includes(b.id));
  if (!fresh.length) return null;
  return (
    <Card>
      <h2 className="text-[15px] font-bold text-ink">新拿到的成就</h2>
      <ul className="mt-3 space-y-3">
        {fresh.map((b) => (
          <li key={b.id} className="flex items-center gap-3">
            <BadgeMedal badge={b} got pop />
            <span>
              <span className="block text-[15px] font-semibold text-ink">{b.title}</span>
              <span className="block text-[13px] text-ink-3">{b.how.replace(/消灭/g, '掌握')}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** 练习结算（设计包里没有原稿，按同一套规范推导） */
function SummaryView({ why, run, left, sessionSize, profile, dailyGoal, now, elapsed, onAgain, onExit }: { why: 'length' | 'parked' | 'done' | 'scope'; run: RunStats; left: number; sessionSize: number; profile: Profile; dailyGoal: number; now: number; elapsed: number; onAgain: () => void; onExit: () => void }) {
  const total = run.results.length;
  const right = run.results.filter((r) => r === 'right').length;
  const wrong = run.results.filter((r) => r === 'wrong').length;
  const perfect = total >= 3 && right === total;
  const before = levelOf(run.xpBefore);
  const level = levelOf(profile.xp);
  const levelUp = level.level > before.level;
  const today = todayStat(profile, now);
  const goalHit = today.xp >= dailyGoal && today.xp - run.xp < dailyGoal;
  const streak = streakOf(profile.days, now);
  const week = recentDays(profile.days, now, 7);
  const title = run.kind === 'recheck' ? '抽查完成' : perfect ? '全对，漂亮' : run.mastered ? `这一组掌握了 ${run.mastered} 个考点` : '这一组做完了';
  const detail =
    run.kind === 'recheck'
      ? `抽查了 ${total} 个考点，通过 ${right} 个。没通过的回到待掌握。`
      : run.kind === 'practice'
        ? `练了 ${total} 道题。`
        : why === 'parked'
          ? '剩下的考点这一组都错了两次，先放一放，下一组再练。'
          : why === 'scope'
            ? '今天选的这个科目，这一轮的考点都掌握了。回今日页换个方向接着练。'
            : `一组 ${sessionSize} 道题做完了。`;
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGrown(true), 200);
    return () => window.clearTimeout(timer);
  }, []);
  const bar = grown ? level.progress : levelUp ? 0 : before.progress;

  return (
    <div className="min-h-dvh" data-play="summary">
      <PlainBar onExit={onExit} />
      {perfect || goalHit || levelUp ? <Confetti pieces={70} /> : null}
      <main className="mx-auto w-full max-w-2xl animate-rise space-y-4 px-4 pb-12 sm:px-6" data-summary data-goal-hit={goalHit}>
        <header className="pb-2 pt-2 text-center">
          {perfect || run.mastered ? (
            <span className="mx-auto block h-20 w-20 animate-pop overflow-hidden rounded-full border border-brand-line bg-paper shadow-raise">
              <img src="/assets/v1/cleared-seal-art.jpg" alt="" aria-hidden className="editorial-paper-art h-full w-full scale-[1.22] object-cover" />
            </span>
          ) : (
            <span className="mx-auto flex h-16 w-16 animate-pop items-center justify-center rounded-full bg-inverse text-inverse-fg">
              <Icon name="check" className="h-8 w-8" />
            </span>
          )}
          <h1 className="mt-4 text-2xl font-bold leading-9 tracking-tight text-ink">{title}</h1>
          <p className="mx-auto mt-1 max-w-[26em] text-sm leading-6 text-ink-3">{detail}</p>
        </header>

        <div className="grid grid-cols-3 gap-3">
          <Tile label={run.kind === 'recheck' ? '通过' : '确定地答对'} value={`${right}/${total}`} tone="ok" />
          <Tile label="正确率" value={`${percent(right, total)}%`} />
          <Tile label="用时" value={elapsed >= 1000 ? clockText(elapsed) : '—'} />
        </div>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-bold text-ink">这一组的每一题</h2>
            {run.kind !== 'recheck' ? (
              <span className="num text-xs text-ink-3">
                这一轮还剩 <strong className="font-bold text-ink">{left}</strong> 个考点
              </span>
            ) : null}
          </div>
          <ol className="mt-3 flex flex-wrap gap-2" aria-label="每道题的结果">
            {run.results.map((r, i) => (
              <li key={i} title={`第 ${i + 1} 题：${DOT[r].label}`} className={cx('num flex h-8 w-8 animate-pop items-center justify-center rounded-full text-xs font-semibold', DOT[r].box)} style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
                {r === 'right' ? <Icon name="check" className="h-4 w-4" /> : r === 'wrong' ? <Icon name="close" className="h-4 w-4" /> : '?'}
                <span className="sr-only">{DOT[r].label}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs leading-5 text-ink-3">
            {wrong ? `答错的 ${wrong} 道已经记进错题本，以后确定地答对就算订正。` : '这一组没有答错的题。'}
            {run.mastered && run.kind !== 'recheck' ? ` 掌握了 ${run.mastered} 个考点，明天起会抽查。` : ''}
          </p>
        </Card>

        <Card>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-soft text-gold">
              <Icon name="bolt" filled />
            </span>
            <div className="min-w-0 flex-1">
              <p className="num text-lg font-bold leading-7 text-ink" data-summary-xp={run.xp}>
                经验 +<CountUp to={run.xp} />
              </p>
              <p className="num text-[13px] text-ink-3">
                Lv.{level.level} {level.title} · 再拿 {Math.max(0, level.next - profile.xp)} 升级
              </p>
            </div>
            {levelUp ? (
              <span data-level-up className="shrink-0 animate-pop">
                <Badge tone="gold">升到 Lv.{level.level}</Badge>
              </span>
            ) : null}
          </div>
          <ProgressBar done={Math.round(bar * 1000)} total={1000} tone="gold" className="mt-3" />
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 text-[13px]">
            <span className="font-medium text-ink" data-summary-streak={streak.count}>
              连续学习 {streak.count} 天
            </span>
            <span className={cx('num', today.xp >= dailyGoal ? 'font-medium text-ok-ink' : 'text-ink-3')}>{today.xp >= dailyGoal ? `今日目标已达成（${today.xp}/${dailyGoal}）` : `今日目标 ${today.xp}/${dailyGoal}`}</span>
          </div>
          <div className="mt-3 flex justify-between gap-1">
            {week.map((d) => (
              <span key={d.key} className="flex flex-1 flex-col items-center gap-1">
                <span className={cx('num flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium', d.stat?.answered ? 'bg-ok-soft text-ok-ink' : 'bg-sunken text-ink-4', d.today ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : '')}>
                  {d.stat?.answered ? <Icon name="check" className="h-4 w-4" /> : d.date}
                </span>
                <span className={cx('text-[11px]', d.today ? 'font-semibold text-brand-ink' : 'text-ink-4')}>{d.today ? '今天' : `周${WEEK[d.weekday]}`}</span>
              </span>
            ))}
          </div>
        </Card>

        <NewBadges ids={run.badges} />

        <div className="flex flex-col gap-3 pt-2">
          <Button size="lg" data-again onClick={onAgain}>
            {run.kind === 'round' ? '再来一组' : '接着做今日练习'}
            <Icon name="next" className="h-4 w-4" />
          </Button>
          {wrong ? (
            <a href={formatRoute({ name: 'review' })} className={buttonClass('secondary', 'lg')}>
              去看错题
            </a>
          ) : null}
          <Button size="lg" variant="ghost" data-home onClick={onExit}>
            回到今日
          </Button>
        </div>
      </main>
    </div>
  );
}

/** 这一轮的考点全部掌握了：盖章、看错得最多的、选下一轮怎么练 */
function ClearedView({ round, deck, index, run, profile, now, onNext, onExit }: { round: RoundState; deck: ContentDeck; index: DeckIndex; run: RunStats; profile: Profile; now: number; onNext: (opts: StartOptions) => void; onExit: () => void }) {
  const wrong = mistakes(round, deck);
  const [scope, setScope] = useState<'all' | 'wrongOnly'>('all');
  const [skip, setSkip] = useState<string[]>([]);
  const streak = streakOf(profile.days, now);
  const choice = (value: 'all' | 'wrongOnly', label: string, disabled = false) => (
    <label
      className={cx(
        'flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors',
        disabled ? 'cursor-not-allowed border-line bg-sunken text-ink-4' : 'cursor-pointer',
        !disabled && scope === value ? 'border-brand bg-brand-soft text-brand-ink' : '',
        !disabled && scope !== value ? 'border-line bg-surface text-ink hover:border-line-strong' : '',
      )}
    >
      <input type="radio" name="scope" className="h-4 w-4 accent-[var(--color-brand)]" checked={scope === value} disabled={disabled} onChange={() => setScope(value)} />
      {label}
    </label>
  );

  return (
    <div className="min-h-dvh" data-play="cleared">
      <PlainBar onExit={onExit} />
      <Confetti pieces={140} />
      <SealStamp text="全部掌握" sub={`第 ${round.round} 轮`} />
      <main className="mx-auto w-full max-w-2xl animate-rise space-y-4 px-4 pb-12 sm:px-6" data-cleared>
        <header className="pb-2 pt-2 text-center">
          <span className="mx-auto block h-24 w-24 animate-pop overflow-hidden rounded-full border border-brand-line bg-paper shadow-raise">
            <img src="/assets/v1/cleared-seal-art.jpg" alt="" aria-hidden className="editorial-paper-art h-full w-full scale-[1.22] object-cover" />
          </span>
          <p className="mt-4 text-[13px] font-semibold text-brand-ink">第 {round.round} 轮</p>
          <h1 className="mt-0.5 text-[28px] font-bold leading-10 tracking-tight text-ink">这一轮的考点全部掌握了</h1>
          <p className="mx-auto mt-1 max-w-[26em] text-sm leading-6 text-ink-3">这一轮一共做了 {round.answered} 道题。掌握的考点从明天起会按 1、3、7、15、30 天的间隔抽查。</p>
        </header>

        <div className="grid grid-cols-3 gap-3">
          <Tile label="掌握的考点" value={Object.values(round.progress).filter((p) => p.status === 'MASTERED').length} tone="ok" />
          <Tile label="这一组的经验" value={`+${run.xp}`} />
          <Tile label="连续学习（天）" value={streak.count} />
        </div>

        <NewBadges ids={run.badges} />

        <Card>
          <h2 className="text-[15px] font-bold text-ink">这一轮错得最多的考点</h2>
          {wrong.length ? (
            <ul className="mt-2 divide-y divide-line">
              {wrong.slice(0, 8).map(({ kp, errors }) => (
                <li key={kp.id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1 truncate text-[15px] leading-6 text-ink">{kp.title}</span>
                  <Badge>{index.tier.get(kp.tier)?.label ?? kp.tier}</Badge>
                  <Badge tone="bad">错 {errors} 次</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm leading-6 text-ink-3">到现在一个考点都没有答错过。</p>
          )}
        </Card>

        <Card>
          <h2 className="text-[15px] font-bold text-ink">下一轮怎么练</h2>
          <p className="mt-1 text-[13px] leading-6 text-ink-3">下一轮按答错次数从多到少排，错得多的先练。经验、等级和成就都留着。</p>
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
            <Button size="lg" data-next-round onClick={() => onNext({ scope, skipTiers: scope === 'all' ? skip : [], sort: 'errors' })}>
              开始第 {round.round + 1} 轮
              <Icon name="next" className="h-4 w-4" />
            </Button>
            <Button size="lg" variant="ghost" data-home onClick={onExit}>
              回到今日
            </Button>
          </div>
        </Card>
      </main>
    </div>
  );
}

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
            <label key={r.id} className={cx('flex h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 text-[15px] transition-colors', reason === r.id ? 'border-brand bg-brand-soft font-medium text-brand-ink' : 'border-line bg-surface text-ink hover:border-line-strong')}>
              <input type="radio" name="reason" className="h-4 w-4 accent-[var(--color-brand)]" checked={reason === r.id} onChange={() => setReason(r.id)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="mt-4 block">
          <span className="text-sm font-semibold text-ink">补充说明（选填）</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} placeholder="比如：B 项按第一百四十五条应该是对的" className={cx(inputClass, 'mt-1.5')} />
        </label>
        {mine ? (
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-[15px] leading-6 text-ink">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-brand)]" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            <span>
              把这道题从我的题库里删掉
              <span className="block text-xs leading-5 text-ink-3">删掉以后不能恢复；这个考点的题都删完了，考点也会一起去掉。</span>
            </span>
          </label>
        ) : null}
        <p className="mt-4 text-xs leading-5 text-ink-3">{mine ? '这是你自己的题库；报错只提交题号、原因和说明，不带题目原文。' : '报错会发给我们核对（题号、原因和你的说明）。'}</p>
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
