'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { dueRechecks, nextQuestion, startRound, startSession } from '@fakao/core';
import type { StartOptions } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { applyBackup, deletePrivateDeck, listPrivateDecks, makeBackup, parseBackup, savePrivateDeck } from '@/lib/deck-store';
/* 只引入类型：lib/decks.ts 和 lib/library.ts 只能在服务端用 */
import type { DeckMeta } from '@/lib/decks';
import type { KpFreq } from '@/lib/library';
import { buildDemo } from '@/lib/demo';
import { pickForKp, practiceLimit } from '@/lib/journey';
import { DAY, fitRound, indexDeck, pickRecheckQuestion, removeQuestion } from '@/lib/logic';
import { answer, isPerfect, tally } from '@/lib/play';
import { applyAnswer, applyCount, applyRunEnd, awardBadges, emptyProfile, levelOf, loadProfile, saveProfile, streakOf } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DEFAULT_SETTINGS, loadActiveDeckId, loadSettings, localProgressStore, saveActiveDeckId, saveSettings } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { formatRoute, parseRoute } from '@/lib/route';
import type { Route } from '@/lib/route';
import { feedback } from '@/lib/sfx';
import { newRun, routeKindOf } from '@/lib/view';
import type { PlayView, Report, RunStats } from '@/lib/view';
import { addWrong, loadWrongBook, markFixed, pruneWrong, saveWrongBook } from '@/lib/wrong-book';
import type { WrongEntry } from '@/lib/wrong-book';
import { Home, Welcome } from './home';
import { ImportWizard } from './import-wizard';
import { Kps } from './kps';
import { LawPage } from './law';
import { Library } from './library';
import type { DeckItem } from './library';
import { Me } from './me';
import { Play } from './play';
import { Review } from './review';
import { Shell } from './shell';
import { Page } from './ui';

const REBUILT = '题库更新过，这一轮按新的题库重新排了，累计的错误次数还在。';
const FETCH_FAILED = '题库没取到。检查一下网络，然后刷新页面再试。';
/* 导入备份后页面会重新加载：结果先记在这里，加载完再显示一次 */
const FLASH_KEY = 'fakao:flash';
const TITLES: Record<Route['name'], string> = { today: '闯关', kps: '考点', kp: '考点', review: '复习', library: '资料', import: '导入资料', law: '法条库', me: '我的', play: '闯关', recheck: '抽查' };

/** 从服务器取来的一份公共题库，连同各考点的考频 */
interface Loaded {
  deck: ContentDeck;
  freq: Record<string, KpFreq> | null;
}

async function fetchDeck(id: string): Promise<Loaded | null> {
  try {
    const res = await fetch(`/api/deck?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<Loaded> | null;
    return data?.deck && Array.isArray(data.deck.kps) && data.deck.kps.length ? { deck: data.deck, freq: data.freq ?? null } : null;
  } catch {
    return null;
  }
}

/** 读回一份题库存着的进度。重新打开就算新的一局：上一局放下的考点回到队列 */
function openSaved(deck: ContentDeck): { saved: Saved | null; rebuilt: boolean } {
  const loaded = localProgressStore.load(deck.id);
  if (!loaded) return { saved: null, rebuilt: false };
  const fit = fitRound(loaded.round, deck);
  const saved: Saved = { ...loaded, round: startSession(fit.round) };
  localProgressStore.save(saved);
  return { saved, rebuilt: fit.rebuilt };
}

const isPending = (deck: ContentDeck): boolean => deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');

/**
 * 整个应用的根：管着题库（公共的和自己导入的）、正在闯的那份的进度、学习档案、设置，和现在在哪一页。
 * 刷题规则全部在 @fakao/core：这里只问引擎「下一步是什么」，把结果交给页面，再把激励（经验值、连对、成就）记到档案里。
 * 公共题库不打进页面：页面只拿到清单（catalog），要闯哪一份再向 /api/deck 取，服务端按审核状态筛好才给。
 */
export function App({ catalog, preview }: { catalog: DeckMeta[]; preview: boolean }) {
  const [ready, setReady] = useState(false);
  /* 演示状态（地址带 ?demo=）不读写本地数据 */
  const [demo, setDemo] = useState(false);
  const [route, setRoute] = useState<Route>({ name: 'today' });
  const [privateDecks, setPrivateDecks] = useState<ContentDeck[]>([]);
  const [publicDecks, setPublicDecks] = useState<Record<string, Loaded>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState<Saved | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  /* 档案的最新值：同一次操作里可能连着记两笔（比如报错以后紧接着结算），要读到刚记的那一笔 */
  const profileRef = useRef<Profile>(profile);
  const [wrongBook, setWrongBook] = useState<WrongEntry[]>([]);
  /* 刷题页现在是哪一步；不在刷题页时是 null */
  const [play, setPlay] = useState<PlayView | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  /* 这一局的战绩。闯关的局中途回地图再回来还接着算；结算过（ended）就开新的一局 */
  const [run, setRun] = useState<RunStats | null>(null);
  const [ended, setEnded] = useState(false);
  const [combo, setCombo] = useState(0);
  const [notice, setNotice] = useState('');
  /* 从法条库挑好、要拿去「导入资料」出题的那段条文 */
  const [seed, setSeed] = useState<{ title: string; text: string; n: number } | null>(null);
  /* 最后一次要打开的题库：取题库要时间，中途又换了一份的话，先取回来的那份不要了 */
  const wanted = useRef<string | null>(null);
  /* 专练时只做指定的那一道（从错题本点「再做一遍」） */
  const single = useRef(false);
  const wasKps = useRef(false);

  const deck = privateDecks.find((d) => d.id === activeId) ?? (activeId ? publicDecks[activeId]?.deck : undefined) ?? null;
  const index = useMemo(() => (deck ? indexDeck(deck) : null), [deck]);
  /* 引擎接下来要出哪个考点：地图上给它一个气泡 */
  const currentKpId = useMemo(() => {
    if (!deck) return null;
    if (!saved) return deck.kps[0]?.id ?? null;
    try {
      const next = nextQuestion(saved.round, deck);
      return next.done ? null : next.kpId;
    } catch {
      return null;
    }
  }, [deck, saved]);

  /** 打开一份已经在手上的题库：读回它的进度和错题本 */
  const openDeck = (d: ContentDeck, local: boolean) => {
    const opened = local ? openSaved(d) : { saved: null, rebuilt: false };
    setSaved(opened.saved);
    setWrongBook(
      local
        ? pruneWrong(
            loadWrongBook(d.id),
            new Set(d.questions.map((q) => q.id)),
          )
        : [],
    );
    /* 只在有话要说时改提示：题库可能是过一会儿才取回来的，别把已经显示的提示（比如「备份导入好了」）冲掉 */
    if (opened.rebuilt) setNotice(REBUILT);
  };

  /** 换到一份题库。mine = 手上已经有内容的（自己的题库、取过的公共题库）；没有就向服务器取 */
  const enter = (id: string, mine: ContentDeck | undefined, local: boolean) => {
    wanted.current = id;
    setActiveId(id);
    if (local) saveActiveDeckId(id);
    setSaved(null);
    setWrongBook([]);
    setPlay(null);
    setSelected([]);
    setRun(null);
    setEnded(false);
    setCombo(0);
    setNotice('');
    setProblem('');
    if (mine) {
      setFetching(false);
      openDeck(mine, local);
      return;
    }
    setFetching(true);
    void fetchDeck(id).then((got) => {
      if (wanted.current !== id) return;
      setFetching(false);
      if (!got) {
        setProblem(FETCH_FAILED);
        return;
      }
      setPublicDecks((prev) => ({ ...prev, [id]: got }));
      openDeck(got.deck, local);
    });
  };

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams(window.location.search);
    const name = preview ? params.get('demo') : null;
    const initial = parseRoute(window.location.hash);
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);

    if (name && catalog.length) {
      /* 演示：取一份公共题库，用引擎真的算出那个状态。?deck= 可以指定用哪一份 */
      const id = catalog.find((m) => m.id === params.get('deck'))?.id ?? catalog[0].id;
      setDemo(true);
      setSettings({ ...DEFAULT_SETTINGS, onboarded: name !== 'welcome' });
      void fetchDeck(id).then((got) => {
        if (!alive) return;
        if (got) {
          wanted.current = id;
          setPublicDecks({ [id]: got });
          setActiveId(id);
        } else {
          setProblem(FETCH_FAILED);
        }
        const built = got ? buildDemo(name, got.deck, Date.now()) : null;
        if (built) {
          setSaved(built.saved);
          setSelected(built.selected);
          profileRef.current = built.profile;
          setProfile(built.profile);
          if (built.view) {
            setRun(built.run);
            setEnded(built.view.name === 'summary' || built.view.name === 'cleared');
            window.history.replaceState(null, '', formatRoute({ name: 'play' }));
            setPlay(built.view);
            setRoute({ name: 'play' });
          } else {
            setRoute(initial);
          }
        } else {
          setRoute(initial);
        }
        setReady(true);
      });
    } else {
      const mine = listPrivateDecks();
      setPrivateDecks(mine);
      setSettings(loadSettings());
      profileRef.current = loadProfile();
      setProfile(profileRef.current);
      const ids = [...catalog.map((m) => m.id), ...mine.map((d) => d.id)];
      const stored = loadActiveDeckId();
      const current = stored && ids.includes(stored) ? stored : ids[0];
      if (current) {
        enter(
          current,
          mine.find((d) => d.id === current),
          true,
        );
      }
      try {
        const flash = window.sessionStorage.getItem(FLASH_KEY);
        if (flash) {
          setNotice(flash);
          window.sessionStorage.removeItem(FLASH_KEY);
        }
      } catch {
        /* 读不到就不显示 */
      }
      setRoute(initial);
      setReady(true);
    }
    return () => {
      alive = false;
      window.removeEventListener('hashchange', onHash);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, preview]);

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
  const commitProfile = (next: Profile) => {
    profileRef.current = next;
    setProfile(next);
    if (!demo) saveProfile(next);
  };
  const commitWrong = (deckId: string, next: WrongEntry[]) => {
    setWrongBook(next);
    if (!demo) saveWrongBook(deckId, next);
  };
  const clockOf = (current: Saved | null): number => Date.now() + (current?.clockOffset ?? 0);

  /** 一局结束（结算或者清零）：记一局、发成就、响一声 */
  const finish = (current: RunStats, view: Extract<PlayView, { name: 'summary' | 'cleared' }>, at: number) => {
    let nextRun = current;
    if (current.results.length) {
      const awarded = awardBadges(applyRunEnd(profileRef.current, isPerfect(current), at), at);
      commitProfile(awarded.profile);
      if (awarded.fresh.length) nextRun = { ...current, badges: [...current.badges, ...awarded.fresh.map((b) => b.id)] };
    }
    const levelUp = levelOf(current.xpBefore + current.xp).level > levelOf(current.xpBefore).level;
    if (view.name === 'cleared') feedback('clear', settings);
    else if (levelUp || isPerfect(current) || nextRun.badges.length) feedback('level', settings);
    setRun(nextRun);
    setEnded(true);
    setSelected([]);
    setPlay(view);
  };

  /** 闯关：问引擎下一步——出题、这一局结束、还是这一轮清零 */
  const advance = (d: ContentDeck, current: Saved, stats: RunStats) => {
    setSelected([]);
    const next = nextQuestion(current.round, d);
    if (next.done) {
      finish(stats, next.why === 'round' ? { name: 'cleared' } : { name: 'summary', why: 'parked' }, clockOf(current));
      return;
    }
    if (stats.results.length >= settings.sessionSize) {
      finish(stats, { name: 'summary', why: 'length' }, clockOf(current));
      return;
    }
    setPlay({ name: 'question', kind: 'round', questionId: next.question.id, kpId: next.kpId, reason: next.reason });
  };

  /** 抽查：到期的考点一个一个来。没有到期的了返回 false */
  const openRecheck = (d: ContentDeck, current: Saved): boolean => {
    setSelected([]);
    const due = dueRechecks(current.round, clockOf(current));
    if (!due.length) return false;
    const kpId = due[0];
    const question = pickRecheckQuestion(d, kpId, current.round.progress[kpId].recheckStage ?? 0);
    setPlay({ name: 'question', kind: 'recheck', questionId: question.id, kpId, reason: 'recheck' });
    return true;
  };

  const beginRun = (kind: RunStats['kind'], kpId?: string): RunStats => {
    const fresh = newRun(kind, profileRef.current.xp, kpId);
    setRun(fresh);
    setEnded(false);
    setCombo(0);
    return fresh;
  };

  const beginSession = (d: ContentDeck, current: Saved) => {
    const next: Saved = { ...current, round: startSession(current.round) };
    persist(next);
    advance(d, next, beginRun('round'));
  };

  /** 接着闯：上一局没结算就接着算，结算过了（或者刚做的是抽查、专练）就开新的一局 */
  const resume = (d: ContentDeck, current: Saved) => {
    if (!run || run.kind !== 'round' || ended) beginSession(d, current);
    else advance(d, current, run);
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
      /* 抽查和专练不接着算：离开就结束 */
      if (run && (ended || run.kind !== 'round')) {
        setRun(null);
        setEnded(false);
        setCombo(0);
      }
      return;
    }
    if (play && run && routeKindOf(play, run) === (route.name === 'recheck' ? 'recheck' : 'round')) return;
    if (fetching) return;
    if (!deck || !saved) {
      go({ name: 'today' });
      return;
    }
    if (route.name === 'play') {
      resume(deck, saved);
    } else {
      beginRun('recheck');
      if (!openRecheck(deck, saved)) go({ name: 'today' });
    }
  });

  useEffect(() => {
    if (!ready) return;
    /* 电脑上考点列表和详情并排：点列表里的考点时不要把列表滚回顶上 */
    const kps = route.name === 'kps' || route.name === 'kp';
    const sideBySide = kps && wasKps.current && window.innerWidth >= 1024;
    wasKps.current = kps;
    if (!sideBySide) window.scrollTo(0, 0);
  }, [ready, route, play]);

  const startNewRound = (opts: StartOptions) => {
    if (!deck) return;
    const round = startSession(startRound(deck, deck.tiers, saved?.round, opts));
    const next: Saved = { v: 1, deckId: deck.id, round, clockOffset: saved?.clockOffset ?? 0 };
    persist(next);
    setNotice('');
    advance(deck, next, beginRun('round'));
    go({ name: 'play' });
  };

  const continuePlay = () => {
    if (!deck || !saved) return;
    resume(deck, saved);
    go({ name: 'play' });
  };

  const startRecheck = () => {
    if (!deck || !saved) return;
    beginRun('recheck');
    if (openRecheck(deck, saved)) go({ name: 'recheck' });
  };

  /** 挑战某一关：只出这个考点的题。带题号就只做那一道（错题本里的「再做一遍」）。过没过关还是引擎算 */
  const startPractice = (kpId: string, questionId?: string) => {
    if (!deck || !index) return;
    let current = saved;
    if (!current) {
      current = { v: 1, deckId: deck.id, round: startSession(startRound(deck, deck.tiers)), clockOffset: 0 };
      persist(current);
    }
    const question = (questionId ? index.question.get(questionId) : undefined) ?? pickForKp(deck, current.round, kpId);
    if (!question) return;
    single.current = Boolean(questionId);
    beginRun('practice', question.primaryKpId);
    setSelected([]);
    setPlay({ name: 'question', kind: 'practice', questionId: question.id, kpId: question.primaryKpId, reason: 'practice' });
    go({ name: 'play' });
  };

  const toggle = (id: string) => {
    if (play?.name !== 'question' || !index) return;
    const question = index.question.get(play.questionId);
    if (!question) return;
    feedback('tap', { sound: false, haptics: settings.haptics });
    const one = question.type === 'single' || question.type === 'judge';
    setSelected((prev) => {
      if (one) return prev.includes(id) ? [] : [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const submit = (guessed: boolean) => {
    if (!deck || !index || !saved || !run || play?.name !== 'question' || !selected.length) return;
    const question = index.question.get(play.questionId);
    if (!question) return;
    const at = clockOf(saved);
    const done = answer({ saved, deck, question, kind: play.kind, kpId: play.kpId, selected, guessed, now: at, combo });
    persist(done.saved);
    setCombo(done.outcome.combo);

    const awarded = awardBadges(applyAnswer(profileRef.current, done.outcome, done.fb.gain, at), at);
    commitProfile(awarded.profile);
    setRun({ ...tally(run, done.outcome, done.fb.gain.xp), badges: [...run.badges, ...awarded.fresh.map((b) => b.id)] });

    /* 错题本：答错记一笔；确定地答对了本子里的题，标成已订正 */
    if (!done.fb.correct) commitWrong(deck.id, addWrong(wrongBook, { q: question.id, kp: question.primaryKpId, at, selected }));
    else if (!guessed && wrongBook.some((e) => e.q === question.id && e.fixedAt === undefined)) commitWrong(deck.id, markFixed(wrongBook, question.id, at));

    feedback(done.outcome.cleared ? 'clear' : done.outcome.mastered || done.outcome.recheckOk ? 'master' : !done.fb.correct ? 'wrong' : guessed ? 'guess' : 'right', settings);
    setPlay({ name: 'feedback', fb: done.fb });
  };

  const afterFeedback = () => {
    if (!deck || !saved || !run || play?.name !== 'feedback') return;
    const fb = play.fb;
    const at = clockOf(saved);
    if (fb.kind === 'recheck') {
      if (!openRecheck(deck, saved)) finish(run, { name: 'summary', why: 'done' }, at);
      return;
    }
    if (fb.kind === 'round') {
      advance(deck, saved, run);
      return;
    }
    /* 专练：这一关消灭了、或者做够了就结算；顺手把这一轮清零了就直接庆祝 */
    if (fb.events.some((e) => e.kind === 'roundCleared')) {
      finish(run, { name: 'cleared' }, at);
      return;
    }
    const limit = single.current ? 1 : practiceLimit(deck, fb.kpId);
    const question = run.results.length >= limit || fb.events.some((e) => e.kind === 'mastered') ? null : pickForKp(deck, saved.round, fb.kpId, fb.questionId);
    if (!question) {
      finish(run, { name: 'summary', why: 'done' }, at);
      return;
    }
    setSelected([]);
    setPlay({ name: 'question', kind: 'practice', questionId: question.id, kpId: question.primaryKpId, reason: 'practice' });
  };

  const removeDeck = (id: string) => {
    if (!demo) deletePrivateDeck(id);
    const rest = privateDecks.filter((d) => d.id !== id);
    setPrivateDecks(rest);
    if (activeId !== id) return;
    const fallback = catalog[0]?.id ?? rest[0]?.id;
    if (fallback) {
      enter(fallback, rest.find((d) => d.id === fallback) ?? publicDecks[fallback]?.deck, !demo);
    } else {
      wanted.current = null;
      setActiveId(null);
      setSaved(null);
      setWrongBook([]);
      setPlay(null);
      setRun(null);
    }
  };

  /** 导入完成：存下这份题库，换到它，回地图。存不下返回 false */
  const addDeck = (created: ContentDeck): boolean => {
    if (!demo && !savePrivateDeck(created)) return false;
    setPrivateDecks((prev) => [...prev.filter((d) => d.id !== created.id), created]);
    enter(created.id, created, !demo);
    commitProfile(awardBadges(applyCount(profileRef.current, 'imports'), Date.now()).profile);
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
    commitProfile(awardBadges(applyCount(profileRef.current, 'reports'), clockOf(saved)).profile);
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
    commitWrong(
      trimmed.id,
      pruneWrong(
        wrongBook,
        new Set(trimmed.questions.map((q) => q.id)),
      ),
    );
    if (!saved) return;
    const fitted: Saved = { ...saved, round: fitRound(saved.round, trimmed).round };
    persist(fitted);
    if (!play || !run) return;
    const kind = routeKindOf(play, run);
    if (run.kind === 'practice') finish(run, { name: 'summary', why: 'done' }, clockOf(fitted));
    else if (kind === 'recheck') {
      if (!openRecheck(trimmed, fitted)) finish(run, { name: 'summary', why: 'done' }, clockOf(fitted));
    } else advance(trimmed, fitted, run);
  };

  const updateSettings = (next: Settings) => {
    setSettings(next);
    if (!demo) saveSettings(next);
  };

  const resetProgress = () => {
    if (!deck) return;
    persist(null);
    commitWrong(deck.id, []);
    setNotice('');
    setPlay(null);
    setRun(null);
    setEnded(false);
    setCombo(0);
  };

  const exportBackup = () => {
    const backup = makeBackup(new Date(), settings, activeId, [...catalog.map((m) => m.id), ...privateDecks.map((d) => d.id)]);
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
      window.sessionStorage.setItem(FLASH_KEY, `备份导入好了：${result.decks} 份自己的题库，${result.progress} 份进度，经验值 ${backup.profile.xp}。`);
    } catch {
      /* 记不下就不显示结果，数据已经写进去了 */
    }
    window.location.hash = formatRoute({ name: 'today' });
    window.location.reload();
    return '导入好了，正在重新打开……';
  };

  const loading = (
    <Page>
      <div className="mt-10 h-44 animate-pulse rounded-3xl bg-slate-200" aria-label="正在读取进度" />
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

  const now = clockOf(saved);

  if (route.name === 'play' || route.name === 'recheck') {
    if (!deck || !index || !saved || !play || !run) return framed(loading);
    return framed(
      <Play
        deck={deck}
        index={index}
        saved={saved}
        now={now}
        view={play}
        selected={selected}
        run={run}
        combo={combo}
        sessionSize={settings.sessionSize}
        profile={profile}
        dailyGoal={settings.dailyGoal}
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

  if (!settings.onboarded) {
    return framed(
      <Welcome
        goal={settings.dailyGoal}
        onGoal={(dailyGoal) => setSettings({ ...settings, dailyGoal })}
        onDone={() => {
          updateSettings({ ...settings, onboarded: true });
          go({ name: 'today' });
        }}
      />,
    );
  }

  const items: DeckItem[] = [
    ...catalog.map((m) => ({ id: m.id, title: m.title, blurb: m.blurb, kps: m.kps, questions: m.questions, pending: m.pending, recall: m.recall, mine: false })),
    ...privateDecks.map((d) => ({ id: d.id, title: d.title, blurb: '', kps: d.kps.length, questions: d.questions.length, pending: isPending(d), recall: false, mine: true })),
  ];
  const freq = activeId ? (publicDecks[activeId]?.freq ?? null) : null;

  let page;
  switch (route.name) {
    case 'kps':
    case 'kp':
      page = <Kps deck={deck} index={index} saved={saved} now={now} selectedId={route.name === 'kp' ? route.id : null} freq={freq} onPractice={startPractice} />;
      break;
    case 'review':
      page = <Review deck={deck} index={index} saved={saved} now={now} wrongBook={wrongBook} onRecheck={startRecheck} onPractice={startPractice} />;
      break;
    case 'library':
      page = (
        <Library
          items={items}
          activeId={activeId}
          progressOf={(id) => (id === activeId ? saved : demo ? null : localProgressStore.load(id))}
          onSwitch={(id) => {
            enter(id, privateDecks.find((d) => d.id === id) ?? publicDecks[id]?.deck, !demo);
            go({ name: 'today' });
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
          profile={profile}
          now={now}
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
      page = (
        <Home
          deck={deck}
          loading={fetching}
          problem={problem}
          saved={saved}
          now={now}
          notice={notice}
          profile={profile}
          settings={settings}
          currentKpId={currentKpId}
          freq={freq}
          onStart={startNewRound}
          onContinue={continuePlay}
          onRecheck={startRecheck}
          onPractice={startPractice}
        />
      );
  }

  return framed(
    <Shell
      route={route}
      deckTitle={deck?.title ?? items.find((i) => i.id === activeId)?.title ?? ''}
      preview={preview}
      due={saved ? dueRechecks(saved.round, now).length : 0}
      level={levelOf(profile.xp)}
      streak={streakOf(profile.days, now).count}
    >
      {page}
    </Shell>,
  );
}
