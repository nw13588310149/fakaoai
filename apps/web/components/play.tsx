'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { RoundState, StartOptions } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { daysUntil, mistakes, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { kindOf, REPORT_REASONS } from '@/lib/view';
import type { Feedback, PlayView, QuestionReason, Report } from '@/lib/view';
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
  sessionSize: number;
  onToggle: (id: string) => void;
  onSubmit: (guessed: boolean) => void;
  onContinue: () => void;
  onAgain: () => void;
  onNextRound: (opts: StartOptions) => void;
  onExit: () => void;
  onReport: (report: Report) => void;
}

/** 刷题和抽查：占满整屏，不显示导航，只留题目、进度和退出 */
export function Play({ deck, index, saved, now, view, selected, sessionSize, onToggle, onSubmit, onContinue, onAgain, onNextRound, onExit, onReport }: PlayProps) {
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
  if (view.name === 'sessionEnd') return <SessionEndView why={view.why} left={sum.left} sessionSize={sessionSize} onAgain={onAgain} onExit={onExit} />;
  if (view.name === 'cleared') return <ClearedView round={saved.round} deck={deck} index={index} onNext={onNextRound} onExit={onExit} />;

  const question = index.question.get(view.name === 'question' ? view.questionId : view.fb.questionId);
  if (!question) {
    return (
      <Page>
        <Card className="mt-6 text-center">
          <p className="text-[15px] leading-7 text-slate-600">这道题已经不在题库里了。</p>
          <Button className="mt-4" onClick={onExit}>
            回到今天
          </Button>
        </Card>
      </Page>
    );
  }

  const mine = deck.visibility === 'private';
  const top = (
    <TopBar done={sum.done} total={sum.total} left={sum.left} label={kindOf(view) === 'recheck' ? '抽查' : undefined} onExit={onExit} onReport={() => setReporting(true)} />
  );

  return (
    <>
      {view.name === 'question' ? (
        <QuestionView top={top} question={question} reason={view.reason} selected={selected} onToggle={onToggle} onSubmit={onSubmit} />
      ) : (
        <FeedbackView top={top} fb={view.fb} question={question} index={index} now={now} mine={mine} onContinue={onContinue} />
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
        <p role="status" data-toast className="fixed left-1/2 top-4 z-50 w-max max-w-[90vw] -translate-x-1/2 animate-rise rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </p>
      ) : null}
    </>
  );
}

function TopBar({ done, total, left, label, onExit, onReport }: { done: number; total: number; left: number; label?: string; onExit: () => void; onReport: () => void }) {
  const round = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600';
  return (
    <header className="mb-4 flex items-center gap-2">
      <button type="button" onClick={onExit} className={cx(round, '-ml-2')} aria-label="退出，回到今天" title="退出，回到今天">
        <Icon name="close" />
      </button>
      <div className="min-w-0 flex-1">
        <ProgressBar done={done} total={total} />
      </div>
      <span data-left className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
        {label ?? `还剩 ${left} 个考点`}
      </span>
      <button type="button" onClick={onReport} className={cx(round, '-mr-2')} aria-label="这道题有问题，报错" title="这道题有问题，报错">
        <Icon name="flag" />
      </button>
    </header>
  );
}

const LEAD: Record<QuestionReason, string | undefined> = {
  retry: '回马枪：这个考点你刚才错过，换一道题再来。',
  verify: '复核：再对一道，这个考点才算掌握。',
  recheck: '抽查：之前消灭的考点，还记得吗？',
  new: undefined,
  squeeze: undefined,
};

function QuestionView({
  top,
  question,
  reason,
  selected,
  onToggle,
  onSubmit,
}: {
  top: ReactNode;
  question: ContentQuestion;
  reason: QuestionReason;
  selected: string[];
  onToggle: (id: string) => void;
  onSubmit: (guessed: boolean) => void;
}) {
  const hint =
    reason === 'recheck'
      ? '抽查时蒙对也算没过：不确定就点「蒙的」，这个考点会回到待消灭的列表里。'
      : '不确定就点「蒙的」：蒙对不算过关，也不记错，过几题换一道再考你。';
  return (
    <>
      <Page withBar>
        {top}
        <Card className="animate-rise">
          <Stem question={question} lead={LEAD[reason]} />
          <div className="mt-5">
            <OptionList question={question} selected={selected} onToggle={onToggle} />
          </div>
        </Card>
      </Page>
      <ActionBar hint={hint}>
        <Button variant="secondary" size="lg" className="flex-1" disabled={!selected.length} onClick={() => onSubmit(true)}>
          蒙的
        </Button>
        <Button size="lg" className="flex-[2]" disabled={!selected.length} onClick={() => onSubmit(false)}>
          确定
        </Button>
      </ActionBar>
    </>
  );
}

type Tone = 'emerald' | 'rose' | 'amber';

function headline(fb: Feedback, now: number): { tone: Tone; title: string; detail: string; mastered: boolean } {
  if (fb.kind === 'recheck') {
    if (fb.recheck?.ok) {
      const days = fb.recheck.nextDue ? daysUntil(fb.recheck.nextDue, now) : 0;
      return { tone: 'emerald', title: '抽查通过', detail: `这个考点算真掌握了。下一次抽查在 ${days} 天后。`, mastered: true };
    }
    if (fb.correct) return { tone: 'amber', title: '蒙对了，抽查不算过', detail: '这个考点回到待消灭的列表里，重新来。先把它看懂。', mastered: false };
    return { tone: 'rose', title: '抽查没过', detail: '这个考点回到待消灭的列表里。先把它看懂。', mastered: false };
  }
  if (!fb.correct) {
    const parked = fb.events.some((e) => e.kind === 'parked');
    return {
      tone: 'rose',
      title: '答错了',
      detail: parked ? '这个考点这一局已经错了两次，先放下，下一局再来。先把它看懂。' : '先把下面这个考点看懂，过几题会换一道题再考你。',
      mastered: false,
    };
  }
  if (fb.guessed) return { tone: 'amber', title: '蒙对了，不算过关', detail: '不记错，过几题换一道题再考你。', mastered: false };
  for (const e of fb.events) {
    if (e.kind === 'mastered') {
      return {
        tone: 'emerald',
        title: '答对了，这个考点消灭了',
        detail: e.remaining > 0 ? `本轮还剩 ${e.remaining} 个考点。明天会抽查一次，过了才算真掌握。` : '本轮的考点全部消灭了。',
        mastered: true,
      };
    }
    if (e.kind === 'verifying') {
      return { tone: 'emerald', title: '答对了', detail: `这个考点要确定地答对 ${e.need} 道才算掌握，现在 ${e.passes} 道。过几题再考你一道。`, mastered: false };
    }
  }
  return { tone: 'emerald', title: '答对了', detail: '', mastered: false };
}

const BANNER: Record<Tone, string> = {
  emerald: 'bg-emerald-600 text-white',
  rose: 'bg-rose-600 text-white',
  amber: 'bg-amber-500 text-slate-950',
};

function FeedbackView({
  top,
  fb,
  question,
  index,
  now,
  mine,
  onContinue,
}: {
  top: ReactNode;
  fb: Feedback;
  question: ContentQuestion;
  index: DeckIndex;
  now: number;
  mine: boolean;
  onContinue: () => void;
}) {
  const head = headline(fb, now);
  /* 要不要展开急救卡：答错，或者抽查没过 */
  const rescue = !fb.correct || (fb.kind === 'recheck' && !fb.recheck?.ok);
  const groups = fb.groups.length ? fb.groups : [{ kpId: fb.kpId, nodeIds: [] }];
  const cards = groups.flatMap((g, i) => {
    const kp = index.kp.get(g.kpId);
    return kp ? [<KpCard key={g.kpId} kp={kp} nodeIds={g.nodeIds} index={index} title={i === 0 ? '错在这个考点' : '这道题还牵涉到'} />] : [];
  });
  const primary = index.kp.get(fb.kpId);

  return (
    <>
      <Page withBar wide={rescue}>
        <div className={cx(rescue ? '' : 'mx-auto max-w-2xl')}>{top}</div>
        <div className={cx('mx-auto', rescue ? '' : 'max-w-2xl')}>
          <div className={cx('flex items-center gap-4 rounded-2xl px-5 py-4', BANNER[head.tone])} role="status">
            {head.mastered ? (
              <span data-mastered aria-hidden className="flex h-11 w-11 shrink-0 animate-pop items-center justify-center rounded-full bg-white/20">
                <Icon name="check" className="h-7 w-7" />
              </span>
            ) : null}
            <div className="min-w-0">
              <p className="text-lg font-bold leading-7">{head.title}</p>
              {head.detail ? <p className="mt-1 text-sm leading-6 opacity-95">{head.detail}</p> : null}
            </div>
          </div>

          <div className={cx('mt-4 grid gap-4', rescue ? 'lg:grid-cols-2 lg:items-start' : '')}>
            {rescue ? <div className="space-y-4 lg:order-2">{cards}</div> : null}
            <div className={cx('space-y-4', rescue ? 'lg:order-1' : '')}>
              <Card>
                <Stem question={question} />
                <div className="mt-5">
                  <OptionList question={question} selected={fb.selected} misjudgedIds={fb.misjudgedIds} index={index} />
                </div>
              </Card>
              {!rescue && primary ? (
                <details className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80">
                  <summary className="cursor-pointer select-none px-5 py-4 text-sm font-medium text-slate-700">看看这个考点的结论和导图：{primary.title}</summary>
                  <div className="border-t border-slate-200 p-5 sm:p-6">
                    <KpBody kp={primary} nodeIds={[]} index={index} />
                  </div>
                </details>
              ) : null}
              <Tutor
                key={fb.questionId}
                questionId={fb.questionId}
                selected={fb.selected}
                guessed={fb.guessed}
                wrong={rescue}
                context={mine && primary ? { kp: primary, question } : undefined}
              />
            </div>
          </div>
        </div>
      </Page>
      <ActionBar wide={rescue}>
        <Button size="lg" className="flex-1 sm:mx-auto sm:max-w-sm" onClick={onContinue}>
          {rescue ? '我懂了，继续' : '下一题'}
        </Button>
      </ActionBar>
    </>
  );
}

function SessionEndView({ why, left, sessionSize, onAgain, onExit }: { why: 'parked' | 'length'; left: number; sessionSize: number; onAgain: () => void; onExit: () => void }) {
  return (
    <Page>
      <Card className="mt-6 text-center">
        <h1 className="text-2xl font-bold leading-9 text-slate-900">这一局先到这里</h1>
        <p className="mx-auto mt-3 max-w-[28em] text-[15px] leading-7 text-slate-600">
          {why === 'length' ? `这一局做了 ${sessionSize} 道题。歇一下，或者接着来。` : '剩下的考点这一局都错了两次，先放下。开新的一局再来。'}
        </p>
        <p className="mt-4 text-sm text-slate-500">
          本轮还剩 <span className="text-lg font-bold tabular-nums text-slate-900">{left}</span> 个考点
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button size="lg" onClick={onAgain}>
            再来一局
          </Button>
          <Button size="lg" variant="secondary" onClick={onExit}>
            回到今天
          </Button>
        </div>
      </Card>
    </Page>
  );
}

function ClearedView({ round, deck, index, onNext, onExit }: { round: RoundState; deck: ContentDeck; index: DeckIndex; onNext: (opts: StartOptions) => void; onExit: () => void }) {
  const wrong = mistakes(round, deck);
  const [scope, setScope] = useState<'all' | 'wrongOnly'>('all');
  const [skip, setSkip] = useState<string[]>([]);
  const choice = (value: 'all' | 'wrongOnly', label: string, disabled = false) => (
    <label
      className={cx(
        'flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-inset',
        disabled ? 'cursor-not-allowed bg-slate-50 text-slate-400 ring-slate-200' : 'cursor-pointer',
        !disabled && scope === value ? 'bg-indigo-50 font-medium text-indigo-800 ring-indigo-300' : '',
        !disabled && scope !== value ? 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50' : '',
      )}
    >
      <input type="radio" name="scope" className="h-4 w-4 accent-indigo-600" checked={scope === value} disabled={disabled} onChange={() => setScope(value)} />
      {label}
    </label>
  );

  return (
    <Page>
      <header className="mt-4 flex items-center gap-4 rounded-2xl bg-emerald-600 px-6 py-7 text-white">
        <span aria-hidden className="flex h-14 w-14 shrink-0 animate-pop items-center justify-center rounded-full bg-white/20">
          <Icon name="check" className="h-9 w-9" />
        </span>
        <div>
          <p className="text-sm font-medium opacity-90">第 {round.round} 轮</p>
          <h1 className="mt-1 text-3xl font-bold leading-10">清零了</h1>
          <p className="mt-2 text-[15px] leading-7 opacity-95">这一轮一共做了 {round.answered} 道题。已消灭的考点从明天起会抽查，过了才算真掌握。</p>
        </div>
      </header>

      <Card className="mt-4">
        <h2 className="text-base font-bold text-slate-900">错过的考点</h2>
        {wrong.length ? (
          <ul className="mt-2 divide-y divide-slate-200">
            {wrong.map(({ kp, errors }) => (
              <li key={kp.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1 text-[15px] leading-6 text-slate-800">{kp.title}</span>
                <Badge>{index.tier.get(kp.tier)?.label ?? kp.tier}</Badge>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-rose-700">累计错 {errors} 次</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] leading-7 text-slate-600">到现在一个考点都没有答错过。</p>
        )}
      </Card>

      <Card className="mt-4">
        <h2 className="text-base font-bold text-slate-900">再来一轮</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">下一轮按累计答错的次数从多到少排，错得多的先来。</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {choice('all', '全部考点再来一遍')}
          {choice('wrongOnly', `只练错过的（${wrong.length} 个）`, wrong.length === 0)}
        </div>
        {scope === 'all' ? (
          <div className="mt-4">
            <TierSkip deck={deck} value={skip} onChange={setSkip} />
          </div>
        ) : null}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={() => onNext({ scope, skipTiers: scope === 'all' ? skip : [], sort: 'errors' })}>
            开始第 {round.round + 1} 轮
          </Button>
          <Button size="lg" variant="secondary" onClick={onExit}>
            回到今天
          </Button>
        </div>
      </Card>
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
                'flex h-12 cursor-pointer items-center gap-3 rounded-xl px-4 text-[15px] ring-1 ring-inset',
                reason === r.id ? 'bg-indigo-50 font-medium text-indigo-800 ring-indigo-300' : 'bg-white text-slate-800 ring-slate-300 hover:bg-slate-50',
              )}
            >
              <input type="radio" name="reason" className="h-4 w-4 accent-indigo-600" checked={reason === r.id} onChange={() => setReason(r.id)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="mt-4 block">
          <span className="text-sm font-medium text-slate-900">补一句说明（可以不写）</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="比如：B 项按第一百四十五条应该是对的"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] leading-6 text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-600/15"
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
        <p className="mt-4 text-xs leading-5 text-slate-500">
          {mine ? '你的题库只在这台设备上。报错只会发送题号、原因和你写的说明，不发送题目内容。' : '报错会发给我们核对，包含题号、原因和你写的说明。'}
        </p>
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
