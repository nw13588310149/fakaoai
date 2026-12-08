'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { dueRechecks, grade, nextQuestion, startRound, startSession, submitAnswer, submitRecheck } from '@fakao/core';
import type { DeckProblem, StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { applyBackup, deletePrivateDeck, listPrivateDecks, makeBackup, parseBackup, savePrivateDeck } from '@/lib/deck-store';
import { buildDemo } from '@/lib/demo';
import { DAY, fitRound, indexDeck, misjudgedByKp, pickRecheckQuestion, removeQuestion } from '@/lib/logic';
import { DEFAULT_SETTINGS, loadActiveDeckId, loadSettings, localProgressStore, saveActiveDeckId, saveSettings } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
/* 只引入类型：lib/library.ts 要读服务器上的文件 */
import type { KpFreq } from '@/lib/library';
import { formatRoute, parseRoute, tabOf } from '@/lib/route';
import type { Route } from '@/lib/route';
import { kindOf } from '@/lib/view';
import type { PlayView, Report } from '@/lib/view';
import { ImportWizard } from './import-wizard';
import { Kps } from './kps';
import { LawPage } from './law';
import { Library } from './library';
import { Me } from './me';
import { Play } from './play';
import { Shell } from './shell';
import { Today } from './today';
import { Page } from './ui';

const REBUILT = '题库更新过，这一轮按新的题库重新排了，累计的错误次数还在。';
/* 导入备份后页面会重新加载：结果先记在这里，加载完再显示一次 */
const FLASH_KEY = 'fakao:flash';
const TITLES: Record<Route['name'], string> = { today: '今天', kps: '考点', kp: '考点', library: '资料', import: '导入资料', law: '法条库', me: '我的', play: '刷题', recheck: '抽查' };

/** 读回一份题库存着的进度。重新打开就算新的一局：上一局放下的考点回到队列 */
function openSaved(deck: ContentDeck): { saved: Saved | null; rebuilt: boolean } {
  const loaded = localProgressStore.load(deck.id);
  if (!loaded) return { saved: null, rebuilt: false };
  const fit = fitRound(loaded.round, deck);
  const saved: Saved = { ...loaded, round: startSession(fit.round) };
  localProgressStore.save(saved);
  return { saved, rebuilt: fit.rebuilt };
}

/**
 * 整个应用的根：管着题库（公共的和自己导入的）、正在刷的那份的进度、设置，和现在在哪一页。
 * 刷题规则全部在 @fakao/core：这里只问引擎「下一步是什么」、把结果交给页面、把状态存到本地。
 * 公共题库由服务端筛好了再传进来（见 lib/deck.ts）：这个组件和它引用的文件不要直接导入题库文件，否则没审过的题会被打进浏览器的代码里。
 */
export function App({ deck: publicDeck, errors, preview, kpFreq }: { deck: ContentDeck; errors: DeckProblem[]; preview: boolean; kpFreq: Record<string, KpFreq> | null }) {
  const publicOk = errors.length === 0 && publicDeck.kps.length > 0;
  const [ready, setReady] = useState(false);
  /* 演示状态（地址带 ?demo=）不读写本地数据 */
  const [demo, setDemo] = useState(false);
  const [route, setRoute] = useState<Route>({ name: 'today' });
  const [privateDecks, setPrivateDecks] = useState<ContentDeck[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /* 刷题页现在是哪一步；不在刷题页时是 null */
  const [play, setPlay] = useState<PlayView | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [answered, setAnswered] = useState(0);
  const [notice, setNotice] = useState('');
  /* 从法条库挑好、要拿去「导入资料」出题的那段条文 */
  const [seed, setSeed] = useState<{ title: string; text: string; n: number } | null>(null);
  const lastTab = useRef<string | null>(null);

  const decks = useMemo(() => [...(publicOk ? [publicDeck] : []), ...privateDecks], [publicOk, publicDeck, privateDecks]);
  const deck = decks.find((d) => d.id === activeId) ?? decks[0] ?? null;
  const index = useMemo(() => (deck ? indexDeck(deck) : null), [deck]);

  useEffect(() => {
    const name = preview ? new URLSearchParams(window.location.search).get('demo') : null;
    const built = name && publicOk ? buildDemo(name, publicDeck, Date.now()) : null;
    const initial = parseRoute(window.location.hash);
    if (built) {
      setDemo(true);
      setActiveId(publicDeck.id);
      setSaved(built.saved);
      setSelected(built.selected);
      if (built.view) {
        const target: Route = { name: kindOf(built.view) === 'recheck' ? 'recheck' : 'play' };
        window.history.replaceState(null, '', formatRoute(target));
        setPlay(built.view);
        setRoute(target);
      } else {
        setRoute(initial);
      }
    } else {
      const mine = listPrivateDecks();
      setPrivateDecks(mine);
      setSettings(loadSettings());
      const all = [...(publicOk ? [publicDeck] : []), ...mine];
      const wanted = loadActiveDeckId();
      const current = all.find((d) => d.id === wanted) ?? all[0];
      let message = '';
      if (current) {
        setActiveId(current.id);
        const opened = openSaved(current);
        setSaved(opened.saved);
        if (opened.rebuilt) message = REBUILT;
      }
      try {
        const flash = window.sessionStorage.getItem(FLASH_KEY);
        if (flash) {
          message = flash;
          window.sessionStorage.removeItem(FLASH_KEY);
        }
      } catch {
        /* 读不到就不显示 */
      }
      setNotice(message);
      setRoute(initial);
    }
    setReady(true);
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [publicDeck, publicOk, preview]);

  const go = (next: Route) => {
    setRoute(next);
    const hash = formatRoute(next);
    if (window.location.hash !== hash) window.location.hash = hash;
  };

  const persist = (next: Saved | null) => {
    setSaved(next);
    if (demo || !deck) return;
    if (next) localProgressStore.save(next);
    else localProgressStore.clear(deck.id);
  };

  /** 问引擎下一步：出题、这一局结束、还是这一轮清零 */
  const advance = (d: ContentDeck, current: Saved, count: number) => {
    setSelected([]);
    const next = nextQuestion(current.round, d);
    if (next.done) {
      setPlay(next.why === 'round' ? { name: 'cleared' } : { name: 'sessionEnd', why: 'parked' });
      return;
    }
    if (count >= settings.sessionSize) {
      setPlay({ name: 'sessionEnd', why: 'length' });
      return;
    }
    setPlay({ name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason });
  };

  /** 抽查：到期的考点一个一个来。没有到期的了返回 false */
  const openRecheck = (d: ContentDeck, current: Saved): boolean => {
    setSelected([]);
    const due = dueRechecks(current.round, Date.now() + current.clockOffset);
    if (!due.length) {
      setPlay(null);
      return false;
    }
    const kpId = due[0];
    const question = pickRecheckQuestion(d, kpId, current.round.progress[kpId].recheckStage ?? 0);
    setPlay({ name: 'question', kind: 'recheck', questionId: question.id, kpId, reason: 'recheck' });
    return true;
  };

  const beginSession = (d: ContentDeck, current: Saved) => {
    const next: Saved = { ...current, round: startSession(current.round) };
    persist(next);
    setAnswered(0);
    advance(d, next, 0);
  };

  /* 地址和刷题的步骤对齐：离开刷题页就放下这一步；直接打开 #/play、#/recheck（刷新、前进后退）就问引擎该出什么 */
  useEffect(() => {
    if (!ready) return;
    /* 从法条库带来的条文只用一次：离开导入页就放下，下次进来是空的 */
    if (seed && route.name !== 'import') setSeed(null);
    if (route.name !== 'play' && route.name !== 'recheck') {
      if (play) {
        setPlay(null);
        setSelected([]);
      }
      return;
    }
    if (play && kindOf(play) === (route.name === 'recheck' ? 'recheck' : 'round')) return;
    if (!deck || !saved) {
      go({ name: 'today' });
      return;
    }
    if (route.name === 'play') advance(deck, saved, answered);
    else if (!openRecheck(deck, saved)) go({ name: 'today' });
  });

  useEffect(() => {
    if (!ready) return;
    /* 电脑上考点列表和详情并排：点列表里的考点时不要把列表滚回顶上 */
    const tab = tabOf(route);
    const sideBySide = tab === 'kps' && lastTab.current === 'kps' && window.innerWidth >= 1024;
    lastTab.current = tab;
    if (!sideBySide) window.scrollTo(0, 0);
  }, [ready, route, play]);

  const startNewRound = (opts: StartOptions) => {
    if (!deck) return;
    const round = startSession(startRound(deck, deck.tiers, saved?.round, opts));
    const next: Saved = { v: 1, deckId: deck.id, round, clockOffset: saved?.clockOffset ?? 0 };
    persist(next);
    setAnswered(0);
    setNotice('');
    advance(deck, next, 0);
    go({ name: 'play' });
  };

  const continuePlay = () => {
    if (!deck || !saved) return;
    /* 上一局已经做满了：从「今天」再进来就直接开新的一局 */
    if (answered >= settings.sessionSize) beginSession(deck, saved);
    else advance(deck, saved, answered);
    go({ name: 'play' });
  };

  const startRecheck = () => {
    if (deck && saved && openRecheck(deck, saved)) go({ name: 'recheck' });
  };

  const toggle = (id: string) => {
    if (play?.name !== 'question' || !index) return;
    const question = index.question.get(play.questionId);
    if (!question) return;
    const single = question.type === 'single' || question.type === 'judge';
    setSelected((prev) => {
      if (single) return prev.includes(id) ? [] : [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const submit = (guessed: boolean) => {
    if (!deck || !index || !saved || play?.name !== 'question' || !selected.length) return;
    const question = index.question.get(play.questionId);
    if (!question) return;
    const now = Date.now() + saved.clockOffset;

    if (play.kind === 'round') {
      const result = submitAnswer(saved.round, deck, deck.tiers, { questionId: question.id, selected, guessed, now });
      persist({ ...saved, round: result.state });
      setAnswered((n) => n + 1);
      setPlay({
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
    const result = submitRecheck(saved.round, play.kpId, ok, now);
    persist({ ...saved, round: result.state });
    setPlay({
      name: 'feedback',
      fb: {
        kind: 'recheck',
        questionId: question.id,
        kpId: play.kpId,
        selected,
        guessed,
        correct: graded.correct,
        misjudgedIds: graded.misjudged.map((o) => o.id),
        groups: misjudgedByKp(question, graded.misjudged),
        events: result.events,
        recheck: { ok, nextDue: result.state.progress[play.kpId]?.recheckDue },
      },
    });
  };

  const afterFeedback = () => {
    if (!deck || !saved || play?.name !== 'feedback') return;
    if (play.fb.kind === 'recheck') {
      if (!openRecheck(deck, saved)) go({ name: 'today' });
    } else {
      advance(deck, saved, answered);
    }
  };

  /** 换一份题库来刷 */
  const activate = (target: ContentDeck) => {
    setActiveId(target.id);
    if (!demo) saveActiveDeckId(target.id);
    const opened = demo ? { saved: null, rebuilt: false } : openSaved(target);
    setSaved(opened.saved);
    setAnswered(0);
    setPlay(null);
    setSelected([]);
    setNotice(opened.rebuilt ? REBUILT : '');
  };

  const removeDeck = (id: string) => {
    if (!demo) deletePrivateDeck(id);
    const rest = privateDecks.filter((d) => d.id !== id);
    setPrivateDecks(rest);
    if (deck?.id !== id) return;
    const fallback = publicOk ? publicDeck : rest[0];
    if (fallback) {
      activate(fallback);
    } else {
      setActiveId(null);
      setSaved(null);
      setPlay(null);
    }
  };

  /** 导入完成：存下这份题库，换到它，回「今天」。存不下返回 false */
  const addDeck = (created: ContentDeck): boolean => {
    if (!demo && !savePrivateDeck(created)) return false;
    setPrivateDecks((prev) => [...prev.filter((d) => d.id !== created.id), created]);
    activate(created);
    go({ name: 'today' });
    return true;
  };

  /** 报错：记一笔；自己的题库可以顺手把这道题删掉，然后接着出下一道 */
  const report = (r: Report) => {
    if (!deck) return;
    const mine = deck.visibility === 'private';
    void fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deckId: deck.id, private: mine, questionId: r.questionId, kpId: r.kpId, reason: r.reason, note: r.note }),
    }).catch(() => undefined);
    if (!mine || !r.remove) return;

    const trimmed = removeQuestion(deck, r.questionId);
    if (!trimmed.kps.length) {
      removeDeck(deck.id);
      setNotice('那份题库里的题都删完了，题库也一起删掉了。');
      go({ name: 'today' });
      return;
    }
    if (!demo) savePrivateDeck(trimmed);
    setPrivateDecks((prev) => prev.map((d) => (d.id === trimmed.id ? trimmed : d)));
    if (!saved) return;
    const fitted: Saved = { ...saved, round: fitRound(saved.round, trimmed).round };
    persist(fitted);
    if (!play) return;
    if (kindOf(play) === 'recheck') {
      if (!openRecheck(trimmed, fitted)) go({ name: 'today' });
    } else {
      advance(trimmed, fitted, answered);
    }
  };

  const updateSettings = (next: Settings) => {
    setSettings(next);
    if (!demo) saveSettings(next);
  };

  const resetProgress = () => {
    persist(null);
    setAnswered(0);
    setNotice('');
    setPlay(null);
  };

  const exportBackup = () => {
    const backup = makeBackup(
      new Date(),
      settings,
      deck?.id ?? null,
      decks.map((d) => d.id),
    );
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `fakao-backup-${backup.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importBackup = async (file: File): Promise<string> => {
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      return '这个文件读不出来，不是备份文件。';
    }
    const backup = parseBackup(raw);
    if (!backup) return '这个文件不是法考消盲的备份。';
    const result = applyBackup(backup);
    try {
      window.sessionStorage.setItem(FLASH_KEY, `备份导入好了：${result.decks} 份自己的题库，${result.progress} 份进度。`);
    } catch {
      /* 记不下就不显示结果，数据已经写进去了 */
    }
    window.location.hash = formatRoute({ name: 'today' });
    window.location.reload();
    return '导入好了，正在重新打开……';
  };

  const loading = (
    <Page>
      <div className="mt-10 h-44 animate-pulse rounded-2xl bg-slate-200" aria-label="正在读取进度" />
    </Page>
  );
  /* 标题跟着页面变：React 会把 <title> 放进 <head> */
  const framed = (content: ReactNode) => (
    <>
      <title>{`${TITLES[route.name]} · 法考消盲`}</title>
      {content}
    </>
  );
  if (!ready) return framed(loading);

  const now = Date.now() + (saved?.clockOffset ?? 0);

  if (route.name === 'play' || route.name === 'recheck') {
    if (!deck || !index || !saved || !play) return framed(loading);
    return framed(
      <Play
        deck={deck}
        index={index}
        saved={saved}
        now={now}
        view={play}
        selected={selected}
        sessionSize={settings.sessionSize}
        onToggle={toggle}
        onSubmit={submit}
        onContinue={afterFeedback}
        onAgain={() => beginSession(deck, saved)}
        onNextRound={startNewRound}
        onExit={() => go({ name: 'today' })}
        onReport={report}
      />,
    );
  }

  const problem = errors.length ? `公共题库有 ${errors.length} 处错误，暂时不能刷。第一处：${errors[0].where}，${errors[0].message}` : '';
  let page;
  switch (route.name) {
    case 'kps':
    case 'kp':
      page = <Kps deck={deck} index={index} saved={saved} now={now} selectedId={route.name === 'kp' ? route.id : null} freq={deck === publicDeck ? kpFreq : null} />;
      break;
    case 'library':
      page = (
        <Library
          decks={decks}
          activeId={deck?.id ?? null}
          progressOf={(id) => (id === deck?.id ? saved : demo ? null : localProgressStore.load(id))}
          onSwitch={(id) => {
            const target = decks.find((d) => d.id === id);
            if (target) activate(target);
          }}
          onDelete={removeDeck}
        />
      );
      break;
    case 'import':
      page = (
        <ImportWizard
          key={seed?.n ?? 0}
          seed={seed}
          onDone={(created) => {
            const ok = addDeck(created);
            if (ok) setSeed(null);
            return ok;
          }}
        />
      );
      break;
    case 'law':
      page = (
        <LawPage
          lawId={route.id ?? null}
          onUse={(picked) => {
            setSeed({ ...picked, n: Date.now() });
            go({ name: 'import' });
          }}
        />
      );
      break;
    case 'me':
      page = (
        <Me
          deck={deck}
          saved={saved}
          settings={settings}
          preview={preview}
          demo={demo}
          onSettings={updateSettings}
          onReset={resetProgress}
          onFastForward={() => saved && persist({ ...saved, clockOffset: saved.clockOffset + DAY })}
          onExport={exportBackup}
          onImport={importBackup}
        />
      );
      break;
    default:
      page = <Today deck={deck} index={index} saved={saved} now={now} notice={notice} problem={problem} onStart={startNewRound} onContinue={continuePlay} onRecheck={startRecheck} />;
  }

  return framed(
    <Shell route={route} deckTitle={deck?.title ?? ''} preview={preview} due={saved ? dueRechecks(saved.round, now).length : 0}>
      {page}
    </Shell>,
  );
}
