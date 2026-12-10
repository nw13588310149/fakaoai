'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { buildPaper, examMinutes, examSizes, gradePaper, pointsOf } from '@/lib/exam';
import type { ExamRecord } from '@/lib/exam';
import type { DeckIndex } from '@/lib/logic';
import { formatRoute } from '@/lib/route';
import { clockText, percent, stageTitleOf } from '@/lib/today';
import { KpBody, OptionAnalysis, OptionList, Stem } from './question';
import { Badge, Button, buttonClass, Card, cx, Dialog, Empty, Icon, IconButton, Notice, Page, PageTitle, ProgressBar, Segmented, Stat } from './ui';

interface ExamProps {
  deck: ContentDeck | null;
  index: DeckIndex | null;
  /** 这份题库的考试记录，新的在前 */
  history: ExamRecord[];
  /** 交卷：把这次的记录交给上层存起来，答错的题记进错题本 */
  onFinish: (record: ExamRecord) => void;
}

/** 正在考的这一场：存在浏览器的会话存储里，刷新页面能接着考 */
interface Running {
  deckId: string;
  ids: string[];
  answers: Record<string, string[]>;
  marks: string[];
  at: number;
  startedAt: number;
  minutes: number;
}

const RUN_KEY = 'fakao:exam-run';
function loadRunning(deckId: string, now: number): Running | null {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(RUN_KEY) ?? 'null') as Running | null;
    if (!raw || raw.deckId !== deckId || !Array.isArray(raw.ids) || !raw.ids.length) return null;
    /* 时间早就到了的（比如第二天才回来）不接着考 */
    return now - raw.startedAt > raw.minutes * 60_000 + 5 * 60_000 ? null : raw;
  } catch {
    return null;
  }
}
function saveRunning(run: Running | null): void {
  try {
    if (run) window.sessionStorage.setItem(RUN_KEY, JSON.stringify(run));
    else window.sessionStorage.removeItem(RUN_KEY);
  } catch {
    /* 存不上就是刷新后不能接着考，不影响这一场 */
  }
}

const dateText = (at: number): string => {
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * 模拟考试：选题量 → 倒计时答题（交卷前不显示答案，有答题卡、能标记、能来回翻）→ 交卷看成绩和错题。
 * 不经过刷题引擎，不改变考点的掌握进度；答错的题交卷后记进错题本，没答的不记。
 */
export function Exam({ deck, index, history, onFinish }: ExamProps) {
  const sizes = useMemo(() => examSizes(deck?.questions.length ?? 0), [deck]);
  const [size, setSize] = useState(0);
  const [running, setRunning] = useState<Running | null>(null);
  const [shown, setShown] = useState<ExamRecord | null>(null);
  const subjectOf = useMemo(() => (deck && index ? (q: ContentQuestion): string => stageTitleOf(deck, index.kp.get(q.primaryKpId) ?? deck.kps[0]) : () => ''), [deck, index]);

  /* 刷新以后：有没考完的就接着考 */
  useEffect(() => {
    if (deck) setRunning(loadRunning(deck.id, Date.now()));
  }, [deck]);

  if (!deck || !index) {
    return (
      <Page>
        <PageTitle title="模拟考试" back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }} />
        <Empty title="还没有题库" icon="clipboard">
          先到「刷题」里选一份题库。
        </Empty>
      </Page>
    );
  }

  const chosen = sizes.includes(size) ? size : (sizes[sizes.length > 1 ? 1 : 0] ?? 0);
  const mine = history.filter((r) => r.deckId === deck.id);
  const pending = deck.questions.some((q) => q.review.status !== 'approved');

  const start = () => {
    const now = Date.now();
    const ids = buildPaper(deck, chosen, now % 2147483647, subjectOf);
    if (!ids.length) return;
    const next: Running = { deckId: deck.id, ids, answers: {}, marks: [], at: 0, startedAt: now, minutes: examMinutes(ids.length) };
    saveRunning(next);
    setRunning(next);
  };

  const finish = (run: Running) => {
    const now = Date.now();
    const result = gradePaper(deck, run.ids, run.answers, subjectOf);
    const record: ExamRecord = { id: `e-${run.startedAt.toString(36)}`, deckId: deck.id, deckTitle: deck.title, at: now, minutes: run.minutes, usedMs: Math.min(now - run.startedAt, run.minutes * 60_000), ...result };
    saveRunning(null);
    setRunning(null);
    setShown(record);
    onFinish(record);
    window.scrollTo(0, 0);
  };

  if (running) {
    return (
      <ExamRun
        deck={deck}
        index={index}
        run={running}
        onChange={(next) => {
          saveRunning(next);
          setRunning(next);
        }}
        onSubmit={() => finish(running)}
        onQuit={() => {
          saveRunning(null);
          setRunning(null);
        }}
      />
    );
  }

  if (shown) return <ExamResultView record={shown} deck={deck} index={index} onBack={() => setShown(null)} />;

  return (
    <Page width="normal">
      <PageTitle title="模拟考试" sub="按考场的方式做一套：限时、交卷前不看答案、按客观题的方式计分。" back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }} />

      <Card data-exam-setup>
        <div className="flex items-start gap-4">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Icon name="clipboard" className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-7 text-ink">客观题模拟 · {deck.title}</h2>
            <p className="num mt-0.5 text-[13px] leading-6 text-ink-3">
              {chosen} 道题 · {examMinutes(chosen)} 分钟 · 单选 1 分，多选和不定项 2 分
            </p>
          </div>
        </div>

        {sizes.length > 1 ? (
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-ink">做多少题</p>
            <Segmented label="做多少题" value={chosen} options={sizes.map((s) => ({ value: s, label: `${s} 题`, hint: `${examMinutes(s)} 分钟` }))} onChange={setSize} />
          </div>
        ) : null}

        <ul className="mt-5 space-y-1.5 text-[13px] leading-6 text-ink-2">
          <li className="flex gap-2">
            <Icon name="check" className="mt-1 h-4 w-4 text-ink-4" />
            各科按题库里的题量比例抽题，可以来回翻、可以标记，时间到了自动交卷。
          </li>
          <li className="flex gap-2">
            <Icon name="check" className="mt-1 h-4 w-4 text-ink-4" />
            不影响考点的掌握进度；答错的题交卷后记进错题本，没答的不记。
          </li>
          <li className="flex gap-2">
            <Icon name="info" className="mt-1 h-4 w-4 text-ink-4" />
            题库现在只有 {deck.questions.length} 道题，组不出真实考试那样两卷各 100 题；时间按每题 1.8 分钟折算。
          </li>
        </ul>
        {pending ? (
          <Notice tone="warn" className="mt-4">
            这份题库里还有没经过人工审核的题，成绩只能当参考。
          </Notice>
        ) : null}

        <Button size="lg" className="mt-5 w-full sm:w-auto sm:min-w-48" disabled={!chosen} data-exam-start onClick={start}>
          开始考试
        </Button>
      </Card>

      <section className="mt-6" aria-label="历史考试记录">
        <h2 className="mb-3 text-base font-bold text-ink">历史考试记录</h2>
        {mine.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-exam-history={mine.length}>
            {mine.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => setShown(r)} className="group flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">模拟考试（第 {mine.length - i} 次）</span>
                    <span className="num block text-xs text-ink-3">
                      {dateText(r.at)} · {r.count} 题
                    </span>
                  </span>
                  <span className="num shrink-0 text-right">
                    <span className="block text-base font-bold text-ink">
                      {r.score}
                      <span className="text-xs font-normal text-ink-3"> / {r.full} 分</span>
                    </span>
                    <span className="block text-xs text-ink-3">
                      正确率 <span className="font-semibold text-ok-ink">{percent(r.right, r.count)}%</span>
                    </span>
                  </span>
                  <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <p className="text-sm leading-6 text-ink-3">还没有考过。考完的成绩会记在这里，最多留最近 30 次。</p>
          </Card>
        )}
      </section>
    </Page>
  );
}

/** 考试中：整屏盖住导航。顶上是倒计时和交卷，中间是题，旁边（手机上在弹层里）是答题卡 */
function ExamRun({ deck, index, run, onChange, onSubmit, onQuit }: { deck: ContentDeck; index: DeckIndex; run: Running; onChange: (next: Running) => void; onSubmit: () => void; onQuit: () => void }) {
  const [, setBeat] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState<'submit' | 'quit' | null>(null);
  const submitted = useRef(false);
  const total = run.ids.length;
  const question = index.question.get(run.ids[run.at]);
  const selected = question ? (run.answers[question.id] ?? []) : [];
  const answered = run.ids.filter((id) => run.answers[id]?.length).length;
  const leftMs = run.startedAt + run.minutes * 60_000 - Date.now();

  useEffect(() => {
    const timer = window.setInterval(() => setBeat((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  /* 考场盖住了导航和顶部栏，但它们还在页面里：设成 inert，键盘 Tab 不会跑到看不见的按钮上，读屏也不会读到、点到它们 */
  const room = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const locked: Element[] = [];
    for (let node: Element | null = room.current; node && node !== document.body; node = node.parentElement) {
      for (const sib of Array.from(node.parentElement?.children ?? [])) {
        if (sib !== node && !sib.hasAttribute('inert')) {
          sib.setAttribute('inert', '');
          locked.push(sib);
        }
      }
    }
    return () => locked.forEach((el) => el.removeAttribute('inert'));
  }, []);

  /* 时间到：自动交卷（只交一次） */
  useEffect(() => {
    if (leftMs <= 0 && !submitted.current) {
      submitted.current = true;
      onSubmit();
    }
  });

  const go = (at: number) => onChange({ ...run, at: Math.max(0, Math.min(total - 1, at)) });
  const toggle = (optionId: string) => {
    if (!question) return;
    const one = question.type === 'single' || question.type === 'judge';
    const next = one ? (selected.includes(optionId) ? [] : [optionId]) : selected.includes(optionId) ? selected.filter((x) => x !== optionId) : [...selected, optionId];
    onChange({ ...run, answers: { ...run.answers, [question.id]: next } });
  };
  const mark = () => {
    if (!question) return;
    onChange({ ...run, marks: run.marks.includes(question.id) ? run.marks.filter((id) => id !== question.id) : [...run.marks, question.id] });
  };

  /* 键盘：数字或字母选选项，左右方向键翻题 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !question) return;
      if (document.querySelector('[role="dialog"]')) return;
      const n = Number(e.key);
      const byLetter = e.key.length === 1 ? question.options.find((o) => o.id.toLowerCase() === e.key.toLowerCase()) : undefined;
      if (Number.isInteger(n) && n >= 1 && n <= question.options.length) toggle(question.options[n - 1].id);
      else if (byLetter) toggle(byLetter.id);
      else if (e.key === 'ArrowRight') go(run.at + 1);
      else if (e.key === 'ArrowLeft') go(run.at - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const card = (
    <div data-answer-sheet>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-ink">答题卡</h3>
        <span className="num text-[13px] text-ink-3">
          已答 {answered} / {total}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
        {run.ids.map((id, i) => {
          const done = Boolean(run.answers[id]?.length);
          const flagged = run.marks.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-label={`第 ${i + 1} 题${done ? '，已答' : '，没答'}${flagged ? '，有标记' : ''}`}
                aria-current={i === run.at ? 'true' : undefined}
                onClick={() => {
                  go(i);
                  setSheet(false);
                }}
                className={cx(
                  'num relative flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                  done ? 'border-inverse bg-inverse text-inverse-fg' : 'border-line bg-surface text-ink-2 hover:border-line-strong',
                  i === run.at ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : '',
                )}
              >
                {i + 1}
                {flagged ? <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-surface" /> : null}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded bg-inverse" />
          已答
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded border border-line-strong" />
          没答
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-gold" />
          有标记
        </span>
      </p>
    </div>
  );

  return (
    <div ref={room} className="fixed inset-0 z-40 overflow-y-auto bg-paper" data-exam-run={`${run.at + 1}/${total}`}>
      <header className="sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center gap-1 px-1.5 sm:px-4 lg:px-6">
          <IconButton label="退出考试" icon="close" data-exam-quit onClick={() => setConfirm('quit')} />
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
            模拟考试<span className="font-normal text-ink-3"> · {deck.title}</span>
          </p>
          <span className={cx('num inline-flex items-center gap-1 px-2 text-sm font-semibold', leftMs < 5 * 60_000 ? 'text-brand-ink' : 'text-ink-2')} role="timer" data-exam-left>
            <Icon name="timer" className="h-4 w-4" />
            <span className="sr-only">剩余</span>
            {clockText(Math.max(0, leftMs))}
          </span>
          <Button size="sm" data-exam-submit onClick={() => setConfirm('submit')}>
            交卷
          </Button>
        </div>
        <ProgressBar done={answered} total={total} className="h-[3px] rounded-none" label="已答的题" />
      </header>

      <main className="mx-auto grid w-full max-w-[1120px] gap-5 px-4 pb-32 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:pt-8">
        {question ? (
          <Card key={question.id} className="animate-fade" data-exam-question={question.id}>
            <p className="num mb-3 flex items-center gap-2 text-[13px] text-ink-3">
              第 <span className="font-semibold text-brand">{run.at + 1}</span> / {total} 题 · {pointsOf(question.type)} 分
              {run.marks.includes(question.id) ? <Badge tone="gold">有标记</Badge> : null}
            </p>
            <Stem question={question} />
            <div className="mt-5">
              <OptionList question={question} selected={selected} onToggle={toggle} />
            </div>
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-ink-3">这道题已经不在题库里了，翻到下一题。</p>
          </Card>
        )}
        <Card className="hidden lg:sticky lg:top-[76px] lg:block">{card}</Card>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1120px] items-center gap-2.5 px-4 pt-3 sm:px-6" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
          <Button variant="secondary" size="lg" className="flex-1 sm:flex-none sm:px-8" disabled={run.at === 0} data-exam-prev onClick={() => go(run.at - 1)}>
            <Icon name="back" className="h-4 w-4" />
            上一题
          </Button>
          <Button variant="secondary" size="lg" className="px-4" aria-pressed={question ? run.marks.includes(question.id) : false} data-exam-mark onClick={mark}>
            <Icon name="flag" className={cx('h-4 w-4', question && run.marks.includes(question.id) ? 'text-gold' : '')} filled={Boolean(question && run.marks.includes(question.id))} />
            <span className="hidden sm:inline">标记</span>
          </Button>
          <Button variant="secondary" size="lg" className="px-4 lg:hidden" data-exam-sheet onClick={() => setSheet(true)}>
            <Icon name="grid" className="h-4 w-4" />
            <span className="num">
              {answered}/{total}
            </span>
          </Button>
          {run.at < total - 1 ? (
            <Button size="lg" className="flex-1 sm:ml-auto sm:flex-none sm:px-10" data-exam-next onClick={() => go(run.at + 1)}>
              下一题
              <Icon name="next" className="h-4 w-4" />
            </Button>
          ) : (
            <Button size="lg" className="flex-1 sm:ml-auto sm:flex-none sm:px-10" data-exam-next onClick={() => setConfirm('submit')}>
              交卷
            </Button>
          )}
        </div>
      </div>

      {sheet ? (
        <Dialog title="答题卡" onClose={() => setSheet(false)}>
          {card}
        </Dialog>
      ) : null}

      {confirm ? (
        <Dialog title={confirm === 'submit' ? '现在交卷？' : '退出这场考试？'} onClose={() => setConfirm(null)}>
          <p className="text-[15px] leading-7 text-ink-2">
            {confirm === 'submit' ? (answered < total ? `还有 ${total - answered} 道题没答，没答的按不得分算。交卷后不能再改。` : '题都答完了。交卷后不能再改。') : '退出后这一场不记成绩，答过的也不保留。'}
          </p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirm(null)}>
              接着考
            </Button>
            <Button
              variant={confirm === 'submit' ? 'primary' : 'danger'}
              className="flex-1"
              data-exam-confirm
              onClick={() => {
                const what = confirm;
                setConfirm(null);
                if (what === 'submit') {
                  submitted.current = true;
                  onSubmit();
                } else onQuit();
              }}
            >
              {confirm === 'submit' ? '交卷' : '退出'}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** 成绩：得分、正确率、用时，各科对了多少，没得分的题可以逐道回看 */
function ExamResultView({ record, deck, index, onBack }: { record: ExamRecord; deck: ContentDeck; index: DeckIndex; onBack: () => void }) {
  const [openQ, setOpenQ] = useState<string | null>(null);
  const rate = percent(record.score, record.full);
  const opened = openQ ? index.question.get(openQ) : undefined;
  const openedPick = record.wrong.find((w) => w.q === openQ)?.selected ?? [];
  const openedKp = opened ? index.kp.get(opened.primaryKpId) : undefined;
  const known = record.wrong.filter((w) => index.question.has(w.q));

  return (
    <Page width="normal">
      <button type="button" onClick={onBack} className="-ml-2 mb-1 inline-flex h-10 cursor-pointer items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-ink-3 transition-colors hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" data-exam-back>
        <Icon name="back" className="h-4 w-4" />
        模拟考试
      </button>

      <Card data-exam-result={`${record.score}/${record.full}`}>
        <p className="text-[13px] text-ink-3">
          {record.deckTitle || deck.title} · {dateText(record.at)}
        </p>
        <p className="num mt-2 flex items-baseline gap-2">
          <span className="text-5xl font-bold leading-none tracking-tight text-ink">{record.score}</span>
          <span className="text-base text-ink-3">/ {record.full} 分</span>
          <Badge tone={rate >= 60 ? 'ok' : 'bad'} className="ml-1">
            得分率 {rate}%
          </Badge>
        </p>
        <p className="mt-2 text-[13px] leading-6 text-ink-3">客观题的合格线是总分的 60%（300 分里拿 180 分）。这里的题量和题目都和真实考试不同，得分率只能当参考。</p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Stat label="答对" value={`${record.right}/${record.count}`} tone="ok" />
          <Stat label="没答" value={record.count - record.answered} unit="道" />
          <Stat label="用时" value={clockText(record.usedMs)} />
        </div>
      </Card>

      {record.subjects.length > 1 ? (
        <Card className="mt-4">
          <h2 className="text-base font-bold text-ink">各科对了多少</h2>
          <ul className="mt-3 space-y-3">
            {record.subjects.map((s) => (
              <li key={s.title} className="flex items-center gap-3">
                <span className="w-24 shrink-0 truncate text-sm text-ink sm:w-32">{s.title}</span>
                <ProgressBar done={s.right} total={s.count} tone={s.right === s.count ? 'ok' : 'brand'} thick />
                <span className="num w-12 shrink-0 text-right text-[13px] text-ink-2">
                  {s.right}/{s.count}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section className="mt-6" aria-label="没得分的题">
        <h2 className="mb-3 text-base font-bold text-ink">没得分的题（{known.length}）</h2>
        {known.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-exam-wrong={known.length}>
            {known.map((w) => {
              const q = index.question.get(w.q);
              if (!q) return null;
              const right = q.options
                .filter((o) => o.correct)
                .map((o) => o.id)
                .join('、');
              return (
                <li key={w.q}>
                  <button type="button" onClick={() => setOpenQ(w.q)} className="group flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] font-medium leading-6 text-ink">{q.stem}</span>
                      <span className="mt-1 block text-xs leading-5 text-ink-3">
                        {w.selected.length ? (
                          <>
                            你选的 <strong className="font-semibold text-bad-ink">{w.selected.join('、')}</strong>
                          </>
                        ) : (
                          '没答'
                        )}
                        {' · '}正确答案 <strong className="font-semibold text-ok-ink">{right}</strong>
                      </span>
                    </span>
                    <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <Card>
            <p className="text-sm leading-6 text-ink-3">{record.wrong.length ? '这次没得分的题已经不在题库里了。' : '全部答对了。'}</p>
          </Card>
        )}
      </section>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button size="lg" className="sm:min-w-40" data-exam-again onClick={onBack}>
          再考一次
        </Button>
        {known.some((w) => w.selected.length) ? (
          <a href={formatRoute({ name: 'review' })} className={buttonClass('secondary', 'lg')}>
            去错题本
          </a>
        ) : null}
        <a href={formatRoute({ name: 'practice' })} className={buttonClass('ghost', 'lg')}>
          回到刷题
        </a>
      </div>

      {opened ? (
        <Dialog title="这道题的解析" onClose={() => setOpenQ(null)} wide>
          <Stem question={opened} />
          <div className="mt-4">
            <OptionList question={opened} selected={openedPick} misjudgedIds={opened.options.filter((o) => openedPick.includes(o.id) !== o.correct).map((o) => o.id)} answerOnly={!openedPick.length} />
          </div>
          <h3 className="mb-2 mt-5 text-[15px] font-bold text-ink">逐项解析</h3>
          <OptionAnalysis question={opened} selected={openedPick} misjudgedIds={openedPick.length ? opened.options.filter((o) => openedPick.includes(o.id) !== o.correct).map((o) => o.id) : []} index={index} />
          {openedKp ? (
            <div className="mt-5 border-t border-line pt-5">
              <KpBody kp={openedKp} nodeIds={[]} index={index} />
            </div>
          ) : null}
        </Dialog>
      ) : null}
    </Page>
  );
}
