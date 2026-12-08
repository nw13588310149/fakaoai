'use client';

import { useEffect, useMemo, useState } from 'react';
import { dueRechecks, grade, nextQuestion, startRound, startSession, submitAnswer, submitRecheck } from '@fakao/core';
import type { DeckProblem, StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { buildDemo } from '@/lib/demo';
import { DAY, fitRound, indexDeck, misjudgedByKp, pickRecheckQuestion, totals } from '@/lib/logic';
import { localProgressStore } from '@/lib/progress-store';
import type { Saved } from '@/lib/progress-store';
import { SESSION_SIZE } from '@/lib/view';
import type { View } from '@/lib/view';
import { HomeView } from './home-view';
import { ClearedView, FeedbackView, QuestionView, SessionEndView, TopBar } from './play-views';
import { Card, Page } from './ui';

/**
 * 刷题的主流程。规则全部在 @fakao/core：这里只负责问引擎「下一步是什么」、把结果显示出来、把状态存到本地。
 * 题库由服务端筛好了再传进来（见 lib/deck.ts）：这个组件和它引用的文件不要直接导入题库文件，否则没审过的题会被打进浏览器的代码里。
 */
export function Trainer({ deck, errors, preview }: { deck: ContentDeck; errors: DeckProblem[]; preview: boolean }) {
  const index = useMemo(() => indexDeck(deck), [deck]);
  const [ready, setReady] = useState(false);
  /* 演示状态（地址带 ?demo=）不读写本地进度 */
  const [demo, setDemo] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [view, setView] = useState<View>({ name: 'home' });
  const [selected, setSelected] = useState<string[]>([]);
  const [answeredInSession, setAnsweredInSession] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const name = preview ? new URLSearchParams(window.location.search).get('demo') : null;
    const built = name ? buildDemo(name, deck, Date.now()) : null;
    if (built) {
      setDemo(true);
      setSaved(built.saved);
      setView(built.view);
      setSelected(built.selected);
    } else {
      const loaded = localProgressStore.load(deck.id);
      if (loaded) {
        const fit = fitRound(loaded.round, deck);
        /* 重新打开就算新的一局：上一局放下的考点回到队列 */
        const next: Saved = { ...loaded, round: startSession(fit.round) };
        setSaved(next);
        localProgressStore.save(next);
        if (fit.rebuilt) setNotice('题库更新过，这一轮按新的题库重新排了，累计的错误次数还在。');
      }
    }
    setReady(true);
  }, [deck, preview]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const persist = (next: Saved | null) => {
    setSaved(next);
    if (demo) return;
    if (next) localProgressStore.save(next);
    else localProgressStore.clear(deck.id);
  };

  /** 问引擎下一步：出题、这一局结束、还是这一轮清零 */
  const advance = (current: Saved, answered: number) => {
    setSelected([]);
    const next = nextQuestion(current.round, deck);
    if (next.done) {
      setView(next.why === 'round' ? { name: 'cleared' } : { name: 'sessionEnd', why: 'parked' });
      return;
    }
    if (answered >= SESSION_SIZE) {
      setView({ name: 'sessionEnd', why: 'length' });
      return;
    }
    setView({ name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason });
  };

  const startNewRound = (opts: StartOptions) => {
    const round = startSession(startRound(deck, deck.tiers, saved?.round, opts));
    const next: Saved = { v: 1, deckId: deck.id, round, clockOffset: saved?.clockOffset ?? 0 };
    persist(next);
    setAnsweredInSession(0);
    setNotice('');
    advance(next, 0);
  };

  const newSession = () => {
    if (!saved) return;
    const next: Saved = { ...saved, round: startSession(saved.round) };
    persist(next);
    setAnsweredInSession(0);
    advance(next, 0);
  };

  /** 抽查：到期的考点一个一个来，查完回首页 */
  const openRecheck = (current: Saved) => {
    setSelected([]);
    const due = dueRechecks(current.round, Date.now() + current.clockOffset);
    if (!due.length) {
      setView({ name: 'home' });
      return;
    }
    const kpId = due[0];
    const question = pickRecheckQuestion(deck, kpId, current.round.progress[kpId].recheckStage ?? 0);
    setView({ name: 'question', kind: 'recheck', questionId: question.id, kpId, reason: 'recheck' });
  };

  const toggle = (id: string) => {
    if (view.name !== 'question') return;
    const question = index.question.get(view.questionId);
    if (!question) return;
    const single = question.type === 'single' || question.type === 'judge';
    setSelected((prev) => {
      if (single) return prev.includes(id) ? [] : [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const submit = (guessed: boolean) => {
    if (!saved || view.name !== 'question' || !selected.length) return;
    const question = index.question.get(view.questionId);
    if (!question) return;
    const now = Date.now() + saved.clockOffset;

    if (view.kind === 'round') {
      const result = submitAnswer(saved.round, deck, deck.tiers, { questionId: question.id, selected, guessed, now });
      persist({ ...saved, round: result.state });
      setAnsweredInSession((n) => n + 1);
      setView({
        name: 'feedback',
        fb: {
          kind: 'round',
          questionId: question.id,
          kpId: question.primaryKpId,
          selected,
          guessed,
          correct: result.correct,
          misjudgedIds: result.misjudged.map((o) => o.id),
          groups: misjudgedByKp(question, result.misjudged),
          events: result.events,
        },
      });
      return;
    }

    /* 抽查：确定地答对才算过，答错和蒙对都算没过 */
    const graded = grade(question, selected);
    const ok = graded.correct && !guessed;
    const result = submitRecheck(saved.round, view.kpId, ok, now);
    persist({ ...saved, round: result.state });
    setView({
      name: 'feedback',
      fb: {
        kind: 'recheck',
        questionId: question.id,
        kpId: view.kpId,
        selected,
        guessed,
        correct: graded.correct,
        misjudgedIds: graded.misjudged.map((o) => o.id),
        groups: misjudgedByKp(question, graded.misjudged),
        events: result.events,
        recheck: { ok, nextDue: result.state.progress[view.kpId]?.recheckDue },
      },
    });
  };

  const afterFeedback = () => {
    if (!saved || view.name !== 'feedback') return;
    if (view.fb.kind === 'recheck') openRecheck(saved);
    else advance(saved, answeredInSession);
  };

  const goHome = () => {
    setSelected([]);
    setView({ name: 'home' });
  };

  const reset = () => {
    if (!window.confirm('清空这份题库的全部进度？累计的错误次数和抽查记录都会删掉，不能恢复。')) return;
    persist(null);
    setNotice('');
    setAnsweredInSession(0);
    goHome();
  };

  /* 电脑上的快捷键：数字键选选项，回车交卷或继续。焦点在别的按钮上时不抢，让按钮自己响应 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select')) return;
      const onOtherControl = Boolean(target?.closest('button, a, summary')) && !target?.closest('[data-option]');
      if (view.name === 'question') {
        const question = index.question.get(view.questionId);
        if (!question) return;
        const n = Number(e.key);
        if (Number.isInteger(n) && n >= 1 && n <= question.options.length) {
          e.preventDefault();
          toggle(question.options[n - 1].id);
        } else if (e.key === 'Enter' && !onOtherControl && selected.length) {
          e.preventDefault();
          submit(false);
        }
      } else if (view.name === 'feedback' && e.key === 'Enter' && !onOtherControl) {
        e.preventDefault();
        afterFeedback();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (errors.length) {
    return (
      <Page>
        <Card className="mt-6">
          <h1 className="text-lg font-bold text-rose-700">题库有错误，暂时不能刷</h1>
          <ul className="mt-3 space-y-1 text-sm leading-6 text-slate-700">
            {errors.slice(0, 20).map((p, i) => (
              <li key={i}>
                {p.where}：{p.message}
              </li>
            ))}
          </ul>
        </Card>
      </Page>
    );
  }
  if (!deck.kps.length) {
    return (
      <Page>
        <Card className="mt-6">
          <h1 className="text-lg font-bold text-slate-900">题库还在审核</h1>
          <p className="mt-2 text-[15px] leading-7 text-slate-600">审核通过的内容才会出现在这里，现在还没有可以刷的题。</p>
        </Card>
      </Page>
    );
  }
  if (!ready) {
    return (
      <Page>
        <div className="mt-10 h-44 animate-pulse rounded-2xl bg-slate-200" aria-label="正在读取进度" />
      </Page>
    );
  }

  const now = Date.now() + (saved?.clockOffset ?? 0);
  const home = (
    <HomeView
      deck={deck}
      index={index}
      saved={saved}
      now={now}
      preview={preview}
      notice={notice}
      onStart={startNewRound}
      onContinue={() => saved && advance(saved, answeredInSession)}
      onShowCleared={() => setView({ name: 'cleared' })}
      onRecheck={() => saved && openRecheck(saved)}
      onReset={reset}
      onFastForward={() => saved && persist({ ...saved, clockOffset: saved.clockOffset + DAY })}
    />
  );

  if (!saved || view.name === 'home') return home;

  const sum = totals(saved.round);

  if (view.name === 'question' || view.name === 'feedback') {
    const kind = view.name === 'question' ? view.kind : view.fb.kind;
    const question = index.question.get(view.name === 'question' ? view.questionId : view.fb.questionId);
    if (!question) return home;
    const top = <TopBar done={sum.done} total={sum.total} left={sum.left} label={kind === 'recheck' ? '抽查' : undefined} onHome={goHome} />;
    if (view.name === 'question') {
      return <QuestionView top={top} question={question} reason={view.reason} selected={selected} onToggle={toggle} onSubmit={submit} />;
    }
    return <FeedbackView top={top} fb={view.fb} question={question} index={index} now={now} onContinue={afterFeedback} />;
  }

  if (view.name === 'sessionEnd') return <SessionEndView why={view.why} left={sum.left} onAgain={newSession} onHome={goHome} />;

  return <ClearedView round={saved.round} deck={deck} index={index} onNext={startNewRound} onHome={goHome} />;
}
