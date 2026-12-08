'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import type { RoundState, StartOptions } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { daysUntil, mistakes } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { SESSION_SIZE } from '@/lib/view';
import type { Feedback, QuestionReason } from '@/lib/view';
import { KpBody, KpCard, OptionList, Stem } from './question';
import { Tutor } from './tutor';
import { ActionBar, Badge, Button, Card, cx, Page, ProgressBar } from './ui';

export function TopBar({ done, total, left, label, onHome }: { done: number; total: number; left: number; label?: string; onHome: () => void }) {
  return (
    <header className="mb-4 flex items-center gap-3">
      <button
        type="button"
        onClick={onHome}
        className="-ml-2 flex h-10 shrink-0 items-center rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        首页
      </button>
      <div className="min-w-0 flex-1">
        <ProgressBar done={done} total={total} />
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{label ?? `还剩 ${left} 个考点`}</span>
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

export function QuestionView({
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
        <Card>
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

function headline(fb: Feedback, now: number): { tone: Tone; title: string; detail: string } {
  if (fb.kind === 'recheck') {
    if (fb.recheck?.ok) {
      const days = fb.recheck.nextDue ? daysUntil(fb.recheck.nextDue, now) : 0;
      return { tone: 'emerald', title: '抽查通过', detail: `这个考点算真掌握了。下一次抽查在 ${days} 天后。` };
    }
    if (fb.correct) return { tone: 'amber', title: '蒙对了，抽查不算过', detail: '这个考点回到待消灭的列表里，重新来。先把它看懂。' };
    return { tone: 'rose', title: '抽查没过', detail: '这个考点回到待消灭的列表里。先把它看懂。' };
  }
  if (!fb.correct) {
    const parked = fb.events.some((e) => e.kind === 'parked');
    return {
      tone: 'rose',
      title: '答错了',
      detail: parked ? '这个考点这一局已经错了两次，先放下，下一局再来。先把它看懂。' : '先把下面这个考点看懂，过几题会换一道题再考你。',
    };
  }
  if (fb.guessed) return { tone: 'amber', title: '蒙对了，不算过关', detail: '不记错，过几题换一道题再考你。' };
  for (const e of fb.events) {
    if (e.kind === 'mastered') {
      return {
        tone: 'emerald',
        title: '答对了，这个考点消灭了',
        detail: e.remaining > 0 ? `本轮还剩 ${e.remaining} 个考点。明天会抽查一次，过了才算真掌握。` : '本轮的考点全部消灭了。',
      };
    }
    if (e.kind === 'verifying') {
      return { tone: 'emerald', title: '答对了', detail: `这个考点要确定地答对 ${e.need} 道才算掌握，现在 ${e.passes} 道。过几题再考你一道。` };
    }
  }
  return { tone: 'emerald', title: '答对了', detail: '' };
}

const BANNER: Record<Tone, string> = {
  emerald: 'bg-emerald-600 text-white',
  rose: 'bg-rose-600 text-white',
  amber: 'bg-amber-500 text-slate-950',
};

export function FeedbackView({
  top,
  fb,
  question,
  index,
  now,
  onContinue,
}: {
  top: ReactNode;
  fb: Feedback;
  question: ContentQuestion;
  index: DeckIndex;
  now: number;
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
          <div className={cx('rounded-2xl px-5 py-4', BANNER[head.tone])} role="status">
            <p className="text-lg font-bold leading-7">{head.title}</p>
            {head.detail ? <p className="mt-1 text-sm leading-6 opacity-95">{head.detail}</p> : null}
          </div>

          <div className={cx('mt-4 grid gap-4', rescue ? 'lg:grid-cols-2 lg:items-start' : '')}>
            {rescue ? <div className="space-y-4 lg:order-2">{cards}</div> : null}
            <div className={cx('space-y-4', rescue ? 'lg:order-1' : '')}>
              <Card>
                <Stem question={question} />
                <div className="mt-5">
                  <OptionList question={question} selected={fb.selected} misjudgedIds={fb.misjudgedIds} />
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
              <Tutor key={fb.questionId} questionId={fb.questionId} selected={fb.selected} guessed={fb.guessed} wrong={rescue} />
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

export function SessionEndView({ why, left, onAgain, onHome }: { why: 'parked' | 'length'; left: number; onAgain: () => void; onHome: () => void }) {
  return (
    <Page>
      <Card className="mt-6 text-center">
        <h1 className="text-2xl font-bold leading-9 text-slate-900">这一局先到这里</h1>
        <p className="mx-auto mt-3 max-w-[28em] text-[15px] leading-7 text-slate-600">
          {why === 'length' ? `这一局做了 ${SESSION_SIZE} 道题。歇一下，或者接着来。` : '剩下的考点这一局都错了两次，先放下。开新的一局再来。'}
        </p>
        <p className="mt-4 text-sm text-slate-500">
          本轮还剩 <span className="text-lg font-bold tabular-nums text-slate-900">{left}</span> 个考点
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button size="lg" onClick={onAgain}>
            再来一局
          </Button>
          <Button size="lg" variant="secondary" onClick={onHome}>
            回首页
          </Button>
        </div>
      </Card>
    </Page>
  );
}

/** 开一轮之前选：这一轮先不练哪几档（只列允许跳过、而且题库里有考点的档） */
export function TierSkip({ deck, value, onChange }: { deck: ContentDeck; value: string[]; onChange: (next: string[]) => void }) {
  const tiers = deck.tiers.filter((t) => t.skippable && deck.kps.some((k) => k.tier === t.id));
  if (!tiers.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-900">这一轮先不练</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {tiers.map((t) => {
          const on = value.includes(t.id);
          const count = deck.kps.filter((k) => k.tier === t.id).length;
          return (
            <label
              key={t.id}
              className={cx(
                'flex h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm ring-1 ring-inset',
                on ? 'bg-indigo-50 font-medium text-indigo-800 ring-indigo-300' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
              )}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-indigo-600"
                checked={on}
                onChange={() => onChange(on ? value.filter((id) => id !== t.id) : [...value, t.id])}
              />
              {t.label}档（{count} 个考点）
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ClearedView({
  round,
  deck,
  index,
  onNext,
  onHome,
}: {
  round: RoundState;
  deck: ContentDeck;
  index: DeckIndex;
  onNext: (opts: StartOptions) => void;
  onHome: () => void;
}) {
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
      <header className="mt-4 rounded-2xl bg-emerald-600 px-6 py-7 text-white">
        <p className="text-sm font-medium opacity-90">第 {round.round} 轮</p>
        <h1 className="mt-1 text-3xl font-bold leading-10">清零了</h1>
        <p className="mt-2 text-[15px] leading-7 opacity-95">
          这一轮一共做了 {round.answered} 道题。已消灭的考点从明天起会抽查，过了才算真掌握。
        </p>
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
          <Button size="lg" variant="secondary" onClick={onHome}>
            回首页
          </Button>
        </div>
      </Card>
    </Page>
  );
}
