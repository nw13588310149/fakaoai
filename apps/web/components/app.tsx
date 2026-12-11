'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { dueRechecks, nextQuestion, reorderRound, startRound, startSession } from '@fakao/core';
import { dailyPlan, loadSetups, PACE_LABEL, questionsPerKp, saveSetups } from '@/lib/study-setup';
import type { StudySetup } from '@/lib/study-setup';
import type { StartOptions } from '@fakao/core';
import type { ContentDeck, ContentQuestion } from '@fakao/content';
import { fetchExamCountdown, fetchMe, forgetSyncUser, hasAccountFlag, setAccountFlag, signOut as signOutAndClear, syncNow } from '@/lib/account';
import type { Me as AccountState, SyncResult } from '@/lib/account';
import { applyBackup, deletePrivateDeck, listPrivateDecks, makeBackup, parseBackup, savePrivateDeck } from '@/lib/deck-store';
/* 只引入类型：lib/decks.ts 和 lib/library.ts 只能在服务端用 */
import type { DeckMeta } from '@/lib/decks';
import type { KpFreq } from '@/lib/library';
import { buildDemo } from '@/lib/demo';
import { addExam, loadExams, saveExams } from '@/lib/exam';
import type { ExamRecord } from '@/lib/exam';
import { isFav, loadFavs, pruneFavs, saveFavs, toggleFav } from '@/lib/favorites';
import type { FavEntry } from '@/lib/favorites';
import { journey, pickForKp, practiceLimit } from '@/lib/journey';
import { DAY, fitRound, indexDeck, pickRecheckQuestion, removeQuestion, totals, TYPE_LABEL } from '@/lib/logic';
import { recommend, stageTitleOf } from '@/lib/today';
import { boardStat, emptyFocusLog, loadFocusLog, recordPick, saveFocusLog, scopeOf, subjectsOf, suggestBoard, suggestSubject, todaySubject } from '@/lib/focus';
import type { FocusLog } from '@/lib/focus';
import type { QuestionType } from '@fakao/core';
import { answer, isPerfect, tally } from '@/lib/play';
import { loadLawFavs, loadNotes, noteOf, pruneNotes, saveLawFavs, saveNotes, setNote, toggleLawFav } from '@/lib/notes';
import type { LawFav, Note } from '@/lib/notes';
import { applyAnswer, applyCount, applyRunEnd, awardBadges, dayKey, daysToExam, emptyProfile, levelOf, loadProfile, saveProfile, streakOf } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DEFAULT_SETTINGS, loadActiveDeckId, loadSettings, localProgressStore, saveActiveDeckId, saveSettings } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { reminders as remindersOf, shouldNotify } from '@/lib/record';
import type { Reminder } from '@/lib/record';
import { formatRoute, parseRoute } from '@/lib/route';
import type { Route } from '@/lib/route';
import { feedback } from '@/lib/sfx';
import { addTime, deviceId, loadTimeLog, saveTimeLog } from '@/lib/time-log';
import type { TimeLog } from '@/lib/time-log';
import { clearPlaySession, readPlaySession, savePlaySession } from '@/lib/play-session';
import type { PausedRound } from '@/lib/play-session';
import { newRun, routeKindOf } from '@/lib/view';
import type { PlayView, Report, RunStats } from '@/lib/view';
import { addWrong, loadWrongBook, markFixed, pruneWrong, saveWrongBook } from '@/lib/wrong-book';
import type { WrongEntry } from '@/lib/wrong-book';
import type { SyncInfo } from './account';
import { Exam } from './exam';
import { Home, Welcome } from './home';
import { Setup } from './setup';
import { ImportWizard } from './import-wizard';
import { Kps } from './kps';
import { LawPage } from './law';
import { Library } from './library';
import type { DeckItem } from './library';
import { Me } from './me';
import { Plans } from './plans';
import { Play } from './play';
import { Practice } from './practice';
import { Review } from './review';
import { SearchDialog } from './search';
import { Shell } from './shell';
import { TopBar } from './topbar';
import { Page, Skeleton } from './ui';

const REBUILT = '题库更新过，这一轮按新的题库重新排了，累计的答错次数还在。';
const FETCH_FAILED = '题库没取到。检查一下网络，然后刷新页面再试。';
/* 导入备份后页面会重新加载：结果先记在这里，加载完再显示一次 */
const FLASH_KEY = 'fakao:flash';

/* 去登录页，登录后回到现在这一页（只带站内的地址） */
function toLogin(): void {
  const hash = window.location.hash;
  window.location.replace(/^#\/[\w\-/%.]+$/.test(hash) ? `/login?next=${encodeURIComponent(hash)}` : '/login');
}
/* 今天提醒过了没有（存的是日期）：每台设备自己记，不参加同步 */
const REMINDED_KEY = 'fakao:reminded';
/** 「我的」下面的二级页各有自己的标题，浏览器标签上分得清 */
const ME_TITLES: Record<NonNullable<Extract<Route, { name: 'me' }>['section']>, string> = { record: '学习记录', plan: '学习计划', favorites: '我的收藏', badges: '成就', settings: '设置', feedback: '帮助与反馈', about: '关于' };
const TITLES: Record<Route['name'], string> = { today: '今日', setup: '学习计划', practice: '刷题', exam: '模拟考试', kps: '考点', kp: '考点', review: '错题', library: '题库与资料', import: '导入资料', law: '法条库', me: '我的', plans: '套餐与问答点', play: '练习', recheck: '抽查' };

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

/** 读回一份题库存着的进度。重新打开就算新的一组：上一组放下的考点回到队列 */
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
 * 整个应用的根：管着题库（公共的和自己导入的）、正在练的那份的进度、错题本、收藏、学习档案、设置，和现在在哪一页。
 * 刷题规则全部在 @fakao/core：这里只问引擎「下一步是什么」，把结果交给页面，再把激励（经验、连对、成就）记到档案里。
 * 公共题库不打进页面：页面只拿到清单（catalog），要练哪一份再向 /api/deck 取，服务端按审核状态筛好才给。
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
  const [serverExam, setServerExam] = useState<{ examDate: string | null; daysLeft: number | null }>({ examDate: null, daysLeft: null });
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  /* 档案的最新值：同一次操作里可能连着记两笔（比如报错以后紧接着结算），要读到刚记的那一笔 */
  const profileRef = useRef<Profile>(profile);
  const [wrongBook, setWrongBook] = useState<WrongEntry[]>([]);
  const [favs, setFavs] = useState<FavEntry[]>([]);
  /* 模拟考试的记录（所有题库的都在一起，页面上只显示正在练的这份的） */
  const [exams, setExams] = useState<ExamRecord[]>([]);
  /* 学习时长、笔记（跟着题库）、法条收藏（不分题库） */
  const [timeLog, setTimeLog] = useState<TimeLog>({});
  const [notes, setNotes] = useState<Note[]>([]);
  const [lawFavs, setLawFavs] = useState<LawFav[]>([]);
  /* 今日方向：每天选了哪个板块、哪个科目（只存在这台设备上，用来记住习惯、给建议） */
  const [focusLog, setFocusLog] = useState<FocusLog>(emptyFocusLog);
  /** 学习计划：每份题库一份（方向、刷题顺序、每天练多少） */
  const [setups, setSetups] = useState<Record<string, StudySetup>>({});
  const [searching, setSearching] = useState(false);
  /* 答题页现在是哪一步；不在答题页时是 null */
  const [play, setPlay] = useState<PlayView | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  /* 这一组的战绩。今日练习中途离开再回来还接着算；结算过（ended）就开新的一组 */
  const [run, setRun] = useState<RunStats | null>(null);
  const [ended, setEnded] = useState(false);
  const [combo, setCombo] = useState(0);
  const [notice, setNotice] = useState('');
  /* 账号：undefined 还在问服务器；user 是 null 就是没登录。不登录一切照常，数据只在这台设备上 */
  const [account, setAccount] = useState<AccountState | undefined>(undefined);
  const [syncInfo, setSyncInfo] = useState<SyncInfo>({ state: 'idle' });
  /* 打开时连不上服务器（没法确认登录）：这里放给用户看的那句话 */
  const [gate, setGate] = useState('');
  /* 从法条库挑好、要拿去「导入资料」出题的那段条文 */
  const [seed, setSeed] = useState<{ title: string; text: string; n: number } | null>(null);
  /* 最后一次要打开的题库：取题库要时间，中途又换了一份的话，先取回来的那份不要了 */
  const wanted = useRef<string | null>(null);
  /* 专项练习时只做指定的题（错题、收藏的「再做一遍」）；queue 是后面还要连着做的题号 */
  const single = useRef(false);
  const queue = useRef<string[]>([]);
  /* 做专项练习、举一反三、抽查时被打断的今日练习：做完回来接着做这一组，不重新开 */
  const paused = useRef<PausedRound | null>(null);
  /* 打开页面后有没有试过从 sessionStorage 接回刷新前正在做的那一局（只试一次） */
  const restored = useRef(false);
  const wasKps = useRef(false);

  const deck = privateDecks.find((d) => d.id === activeId) ?? (activeId ? publicDecks[activeId]?.deck : undefined) ?? null;
  const index = useMemo(() => (deck ? indexDeck(deck) : null), [deck]);
  /* 今日方向：这份题库按科目分组；今天选了某个科目，出题就只在它的考点里 */
  const subjects = useMemo(() => (deck ? subjectsOf(deck, saved?.round ?? null) : []), [deck, saved]);
  const focusSubject = todaySubject(focusLog, activeId, Date.now());
  const scope = useMemo(() => scopeOf(subjects, focusSubject), [subjects, focusSubject]);
  /* 引擎接下来要出哪个考点：首页上写「接着练」的就是它 */
  const currentKpId = useMemo(() => {
    if (!deck) return null;
    if (!saved) return (scope ? deck.kps.find((k) => scope.has(k.id)) : deck.kps[0])?.id ?? null;
    try {
      const next = nextQuestion(saved.round, deck, scope);
      return next.done ? null : next.kpId;
    } catch {
      return null;
    }
  }, [deck, saved, scope]);

  /** 记下今天在这份题库里练哪个科目（null = 整个板块）。演示模式不存 */
  const pickFocus = (deckId: string | null, subject: string | null) => {
    if (!deckId) return;
    setFocusLog((log) => {
      const next = recordPick(log, deckId, subject, Date.now());
      if (!demo) saveFocusLog(next);
      return next;
    });
  };

  /** 打开一份已经在手上的题库：读回它的进度、错题本和收藏 */
  const openDeck = (d: ContentDeck, local: boolean) => {
    const opened = local ? openSaved(d) : { saved: null, rebuilt: false };
    const ids = new Set(d.questions.map((q) => q.id));
    setSaved(opened.saved);
    setWrongBook(local ? pruneWrong(loadWrongBook(d.id), ids) : []);
    setFavs(local ? pruneFavs(loadFavs(d.id), ids) : []);
    setNotes(local ? pruneNotes(loadNotes(d.id), ids) : []);
    /* 只在有话要说时改提示：题库可能是过一会儿才取回来的，别把已经显示的提示（比如「备份导入好了」）冲掉 */
    if (opened.rebuilt) setNotice(REBUILT);
  };

  /** 换到一份题库。mine = 手上已经有内容的（自己的题库、取过的公共题库）；没有就向服务器取 */
  const enter = (id: string, mine: ContentDeck | undefined, local: boolean) => {
    wanted.current = id;
    queue.current = [];
    setActiveId(id);
    if (local) saveActiveDeckId(id);
    setSaved(null);
    setWrongBook([]);
    setFavs([]);
    setNotes([]);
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

    /* 从服务器统一读取全国法考日期与倒计时（不依赖本机手工填写） */
    void fetchExamCountdown().then((r) => {
      if (alive && r.ok) setServerExam({ examDate: r.data.examDate, daysLeft: r.data.daysLeft });
    });

    /* 确认登录以后才开始（见下面的 fetchMe） */
    const begin = () => {
      if (name && catalog.length) {
        /* 演示：取一份公共题库，用引擎真的算出那个状态。?deck= 可以指定用哪一份 */
        const id = catalog.find((m) => m.id === params.get('deck'))?.id ?? catalog[0].id;
        setDemo(true);
        setSettings({ ...DEFAULT_SETTINGS, onboarded: name !== 'welcome', examDate: name === 'rich' ? demoExamDate() : null });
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
            setWrongBook(built.wrong);
            setFavs(built.favs);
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
        const boot = () => {
          const mine = listPrivateDecks();
          setPrivateDecks(mine);
          setSettings(loadSettings());
          setExams(loadExams());
          setTimeLog(loadTimeLog());
          setLawFavs(loadLawFavs());
          setFocusLog(loadFocusLog());
          setSetups(loadSetups());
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
          /* 登录着时要先等同步（最多 4 秒），这期间地址可能变了：按现在的地址定页面 */
          setRoute(parseRoute(window.location.hash));
          setReady(true);
        };
        if (hasAccountFlag()) {
          /* 这台设备登录着：先把服务器上更新的数据取回来再读本地，最多等 4 秒（网慢就先用本地的） */
          let waited = false;
          const syncing = syncNow();
          void Promise.race([syncing, new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000))]).then((first) => {
            if (!alive) return;
            waited = first === null;
            if (first) setSyncInfo(first.ok ? { state: 'ok', at: Date.now() } : { state: 'error', message: first.message });
            boot();
          });
          void syncing.then((late) => {
            /* 等超时以后才取回来，而且本地被改了：重新打开页面，读新的 */
            if (alive && waited && late.ok && late.pulled > 0) window.location.reload();
          });
        } else {
          boot();
        }
      }
    };

    /* 必须登录：先问服务器现在是谁。没登录就去登录页；连不上服务器就说连不上（不跳走，免得来回跳） */
    void fetchMe().then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setGate(r.message);
        return;
      }
      if (!r.data.user) {
        setAccountFlag(false);
        toLogin();
        return;
      }
      setAccount(r.data);
      setAccountFlag(true);
      begin();
    });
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

  const loggedIn = Boolean(account?.user);
  const applySync = (result: SyncResult) => {
    if (result.ok) setSyncInfo({ state: 'ok', at: Date.now() });
    else {
      setSyncInfo({ state: 'error', message: result.message });
      if (result.loggedOut) setAccount({ user: null, sessions: [] });
    }
  };
  /** 手动同步（和刚登录时）：服务器上有更新的数据写到了本地，就重新打开页面读新的 */
  const syncAndReload = () => {
    setSyncInfo((prev) => ({ ...prev, state: 'syncing' }));
    void syncNow().then((result) => {
      applySync(result);
      if (result.ok && result.pulled > 0) window.location.reload();
    });
  };
  const onAccount = (next: AccountState) => {
    const fresh = !loggedIn && Boolean(next.user);
    setAccount(next);
    setAccountFlag(Boolean(next.user));
    if (fresh) syncAndReload();
  };
  /* 账号注销了：这台设备上的数据留着（下次在这台设备登录或注册时合进那个账号），回到登录页 */
  const onLoggedOut = () => {
    clearPlaySession();
    setAccountFlag(false);
    forgetSyncUser();
    window.location.replace('/login');
  };
  /* 退出登录：先把没同步的改动存上去，再退出并清掉这台设备上的学习数据。同步不上就先问一句，免得不声不响丢改动 */
  const signOut = () => {
    setSyncInfo((prev) => ({ ...prev, state: 'syncing' }));
    void signOutAndClear().then((result) => {
      if (result.ok) {
        clearPlaySession();
        window.location.replace('/login');
        return;
      }
      setSyncInfo({ state: 'error', message: result.message });
      if (window.confirm(`${result.message}\n\n仍然退出吗？没同步的改动会丢。`))
        void signOutAndClear(true).then(() => {
          clearPlaySession();
          window.location.replace('/login');
        });
    });
  };

  /* 登录过期了（或者被停用、在别处改了密码）：回登录页 */
  useEffect(() => {
    if (account && !account.user) toLogin();
  }, [account]);

  /* 正在做题时不重新打开页面：记下来，等这一局做完 */
  const playingRef = useRef(false);
  playingRef.current = Boolean(play);
  const reloadLater = useRef(false);
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (!play && reloadLater.current) window.location.reload();
    /* 做完一局出来：做题时可能问过 AI，把问答点余额取一遍新的，顶部栏显示的才对 */
    if (!play && wasPlaying.current) void fetchMe().then((r) => (r.ok && r.data.user ? setAccount(r.data) : undefined));
    wasPlaying.current = Boolean(play);
  }, [play]);

  /* 登录着时，本地每有改动，停手 5 秒后同步到服务器；切到别的窗口时也同步一次；切回来时（离开超过一分钟）取一次别的设备存的 */
  useEffect(() => {
    if (!loggedIn || demo) return;
    let timer = 0;
    let last = Date.now();
    const push = () => {
      window.clearTimeout(timer);
      timer = 0;
      last = Date.now();
      void syncNow().then((result) => {
        applySync(result);
        /* 别的设备存了更新的数据，已经写到本地：重新打开页面读新的 */
        if (result.ok && result.pulled > 0) {
          if (playingRef.current) reloadLater.current = true;
          else window.location.reload();
        }
      });
    };
    const onWrite = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(push, 5000);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden' && timer) push();
      else if (document.visibilityState === 'visible' && Date.now() - last > 60_000) push();
    };
    window.addEventListener('fakao-write', onWrite);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('fakao-write', onWrite);
      document.removeEventListener('visibilitychange', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn, demo]);

  /*
   * 学习时长：页面在前台、最近两分钟里有过操作，就算在学。每 15 秒累一次，攒够一分钟（或者切走、关页面时）存一次。
   * 每次存都先读本地最新的（同步可能刚把别的设备记的并进来），只加这台设备自己那一格。
   */
  useEffect(() => {
    if (!ready || demo) return;
    const device = deviceId();
    let lastActive = Date.now();
    let lastTick = Date.now();
    let pending = 0;
    /* 页面现在在不在前台（切走的那一刻要先把切走前的那一小段算上，所以自己记，不直接问浏览器） */
    let shown = document.visibilityState === 'visible';
    const active = () => {
      lastActive = Date.now();
    };
    const flush = () => {
      if (pending < 1000) return;
      const next = addTime(loadTimeLog(), dayKey(Date.now()), device, pending);
      pending = 0;
      saveTimeLog(next);
      setTimeLog(next);
    };
    const tick = () => {
      const at = Date.now();
      const gap = at - lastTick;
      lastTick = at;
      /* 隔了很久才轮到的（电脑睡眠了）不算 */
      if (shown && at - lastActive < 120_000 && gap < 60_000) pending += gap;
      if (pending >= 60_000) flush();
    };
    const leave = () => {
      tick();
      flush();
    };
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        leave();
        shown = false;
      } else {
        lastTick = Date.now();
        lastActive = Date.now();
        shown = true;
      }
    };
    const timer = window.setInterval(tick, 15_000);
    window.addEventListener('pointerdown', active, { passive: true });
    window.addEventListener('keydown', active);
    window.addEventListener('scroll', active, { passive: true });
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      window.removeEventListener('scroll', active);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', onVisible);
      leave();
    };
  }, [ready, demo]);

  /* 到点提醒：页面开着时每分钟看一次到没到点。浏览器关了、页面没开就提醒不了（设置里写明了） */
  useEffect(() => {
    if (!ready || demo || !settings.remind) return;
    const check = () => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const at = Date.now();
      try {
        const goalDone = (profileRef.current.days[dayKey(at)]?.xp ?? 0) >= settings.dailyGoal;
        if (!shouldNotify(settings.remindAt, at, window.localStorage.getItem(REMINDED_KEY), goalDone)) return;
        window.localStorage.setItem(REMINDED_KEY, dayKey(at));
        new Notification('该练题了', { body: `今天的目标是 ${settings.dailyGoal} 经验，现在练一组吧。`, tag: 'fakao-daily' });
      } catch {
        /* 发不出通知就算了，不影响别的 */
      }
    };
    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [ready, demo, settings.remind, settings.remindAt, settings.dailyGoal]);

  /* Ctrl+K（或 ⌘K）打开搜索 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!playingRef.current) setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
  const commitFavs = (deckId: string, next: FavEntry[]) => {
    setFavs(next);
    if (!demo) saveFavs(deckId, next);
  };
  const clockOf = (current: Saved | null): number => Date.now() + (current?.clockOffset ?? 0);

  /** 一组结束（结算或者清零）：记一组、发成就、响一声 */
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
    queue.current = [];
    setRun(nextRun);
    setEnded(true);
    setSelected([]);
    setPlay(view);
  };

  /** 今日练习：问引擎下一步——出题、这一组结束、还是这一轮清零 */
  const advance = (d: ContentDeck, current: Saved, stats: RunStats) => {
    setSelected([]);
    const next = nextQuestion(current.round, d, scope);
    if (next.done) {
      finish(stats, next.why === 'round' ? { name: 'cleared' } : { name: 'summary', why: next.why === 'scope' ? 'scope' : 'parked' }, clockOf(current));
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

  const beginRun = (kind: RunStats['kind'], opts?: { kpId?: string; total?: number; title?: string }): RunStats => {
    /* 新开一组今日练习：之前暂存的那组不要了。中途去做别的：把没做完的今日练习暂存起来 */
    if (kind === 'round') paused.current = null;
    else if (run && run.kind === 'round' && !ended && run.results.length) paused.current = { run, combo };
    const fresh: RunStats = {
      ...newRun(kind, profileRef.current.xp, opts?.kpId),
      ...(opts?.total ? { total: opts.total } : {}),
      ...(opts?.title ? { title: opts.title } : {}),
      startedAt: Date.now(),
    };
    setRun(fresh);
    setEnded(false);
    setCombo(0);
    return fresh;
  };

  const beginSession = (d: ContentDeck, current: Saved) => {
    const next: Saved = { ...current, round: startSession(current.round) };
    queue.current = [];
    persist(next);
    advance(d, next, beginRun('round'));
  };

  /**
   * 接着练：上一组没结算就接着算；刚做的是专项练习、举一反三、抽查，而之前有没做完的今日练习，就回到那一组接着出题；
   * 都没有（或者那一组结算过了）才开新的一组
   */
  const resume = (d: ContentDeck, current: Saved) => {
    if (run && run.kind === 'round' && !ended) {
      advance(d, current, run);
      return;
    }
    const back = paused.current;
    if (back) {
      paused.current = null;
      queue.current = [];
      single.current = false;
      setRun(back.run);
      setEnded(false);
      setCombo(back.combo);
      advance(d, current, back.run);
      return;
    }
    beginSession(d, current);
  };

  /* 地址和答题的步骤对齐：离开答题页就放下这一步；直接打开 #/play、#/recheck（刷新、前进后退）就问引擎该出什么 */
  useEffect(() => {
    if (!ready) return;
    /* 从法条库带来的条文只用一次：离开导入页就放下，下次进来是空的 */
    if (seed && route.name !== 'import') setSeed(null);
    /* 刚打开（或刷新）页面：先接回刷新前正在做的那一局。接回来以后等下一次渲染再往下走，那时候状态已经是接回来的了 */
    if (!restored.current && deck && index && !fetching) {
      restored.current = true;
      const back = demo || !saved || saved.deckId !== deck.id ? null : readPlaySession(deck.id, index);
      if (back) {
        queue.current = back.queue;
        single.current = back.single;
        paused.current = back.paused;
        setRun(back.run);
        setEnded(back.ended);
        setCombo(back.combo);
        setSelected(back.selected);
        const onPlay = route.name === 'play' || route.name === 'recheck';
        const fits = back.play && back.run && routeKindOf(back.play, back.run) === (route.name === 'recheck' ? 'recheck' : 'round');
        if (onPlay && fits) setPlay(back.play);
        return;
      }
    }
    if (route.name !== 'play' && route.name !== 'recheck') {
      if (play) {
        setPlay(null);
        setSelected([]);
      }
      /* 抽查和专项练习不接着算：离开就结束 */
      if (run && (ended || run.kind !== 'round')) {
        queue.current = [];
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

  /* 正在做的这一局随时存进 sessionStorage，刷新后接着做。接回之前不存，免得空状态把刷新前的那一局盖掉 */
  useEffect(() => {
    if (!ready || demo || !deck || !restored.current) return;
    savePlaySession({ v: 1, deckId: deck.id, run, ended, combo, play, selected, queue: queue.current, single: single.current, paused: paused.current });
  });

  useEffect(() => {
    if (!ready) return;
    /* 电脑上考点列表和精讲并排：点列表里的考点时不要把列表滚回顶上 */
    const kps = route.name === 'kps' || route.name === 'kp';
    const sideBySide = kps && wasKps.current && window.innerWidth >= 1024;
    wasKps.current = kps;
    if (!sideBySide) window.scrollTo(0, 0);
  }, [ready, route, play]);

  const startNewRound = (opts: StartOptions) => {
    if (!deck) return;
    const round = startSession(startRound(deck, deck.tiers, saved?.round, opts));
    const next: Saved = { v: 1, deckId: deck.id, round, clockOffset: saved?.clockOffset ?? 0 };
    queue.current = [];
    persist(next);
    pickFocus(deck.id, focusSubject);
    setNotice('');
    advance(deck, next, beginRun('round'));
    go({ name: 'play' });
  };

  const continuePlay = () => {
    if (!deck || !saved) return;
    pickFocus(deck.id, focusSubject);
    resume(deck, saved);
    go({ name: 'play' });
  };

  /** 学习计划定好了：存下来，按选的顺序重排这一轮（进度不动），直接开始刷 */
  const confirmSetup = (s: StudySetup) => {
    if (!deck) return;
    const all = { ...setups, [s.deckId]: s };
    setSetups(all);
    if (!demo) saveSetups(all);
    const round0 = saved ? saved.round : startSession(startRound(deck, deck.tiers, undefined, {}));
    const next: Saved = { v: 1, deckId: deck.id, round: reorderRound(round0, deck, deck.tiers, s.sort), clockOffset: saved?.clockOffset ?? 0 };
    queue.current = [];
    persist(next);
    pickFocus(deck.id, s.subject);
    setNotice('');
    if (saved) resume(deck, next);
    else advance(deck, next, beginRun('round'));
    go({ name: 'play' });
  };
  /** 今日页的主按钮：这份题库还没定计划就先去定 */
  const hasSetup = Boolean(deck && setups[deck.id]);
  const startFromHome = (opts: StartOptions) => (hasSetup ? startNewRound(opts) : go({ name: 'setup' }));
  const continueFromHome = () => (hasSetup ? continuePlay() : go({ name: 'setup' }));

  /** 开始或接着做今日练习：还没开过轮就开第一轮 */
  const startRoundOrContinue = () => {
    if (saved) continuePlay();
    else startNewRound({});
  };

  const startRecheck = () => {
    if (!deck || !saved) return;
    queue.current = [];
    beginRun('recheck');
    if (openRecheck(deck, saved)) go({ name: 'recheck' });
  };

  /** 没开过轮就先开一轮（专项练习也要引擎记进度） */
  const ensureSaved = (d: ContentDeck): Saved => {
    if (saved) return saved;
    const created: Saved = { v: 1, deckId: d.id, round: startSession(startRound(d, d.tiers)), clockOffset: 0 };
    persist(created);
    return created;
  };

  /** 练某个考点：只出这个考点的题。带题号就只做那一道（错题、收藏里的「再做一遍」）。算不算掌握还是引擎定 */
  const startPractice = (kpId: string, questionId?: string) => {
    if (!deck || !index) return;
    const current = ensureSaved(deck);
    const question = (questionId ? index.question.get(questionId) : undefined) ?? pickForKp(deck, current.round, kpId);
    if (!question) return;
    single.current = Boolean(questionId);
    queue.current = [];
    beginRun('practice', { kpId: question.primaryKpId, total: questionId ? 1 : practiceLimit(deck, question.primaryKpId), title: questionId ? '重做这道题' : '专项练习' });
    setSelected([]);
    setPlay({ name: 'question', kind: 'practice', questionId: question.id, kpId: question.primaryKpId, reason: 'practice' });
    go({ name: 'play' });
  };

  /** 把这几道题连着做一遍（错题重练、收藏重做）。答对了错题本里就算订正，考点的进度照常由引擎记 */
  const startQueue = (questionIds: string[], title: string) => {
    if (!deck || !index) return;
    const list = questionIds.filter((id) => index.question.has(id));
    const first = index.question.get(list[0] ?? '');
    if (!first) return;
    ensureSaved(deck);
    single.current = true;
    queue.current = list.slice(1);
    beginRun('practice', { total: list.length, title });
    setSelected([]);
    setPlay({ name: 'question', kind: 'practice', questionId: first.id, kpId: first.primaryKpId, reason: 'practice' });
    go({ name: 'play' });
  };

  /** 还没掌握（也没被跳过）的考点，按题库里的顺序 */
  const openKps = (d: ContentDeck) => d.kps.filter((kp) => {
    const status = saved?.round.progress[kp.id]?.status;
    return status !== 'MASTERED' && status !== 'SKIPPED';
  });

  /** 智能组卷：按「为你推荐」的顺序（错得多的、差一点就掌握的、考频高的）挑一组题，每个考点一道 */
  const startSmart = () => {
    if (!deck) return;
    const nodes = journey(deck, saved?.round ?? null, clockOf(saved)).flatMap((s) => s.nodes);
    const picks = recommend(nodes, activeId ? (publicDecks[activeId]?.freq ?? null) : null, currentKpId, settings.sessionSize);
    const ids = picks.flatMap((p) => {
      const q = pickForKp(deck, saved?.round ?? null, p.kp.id);
      return q ? [q.id] : [];
    });
    startQueue(ids, '智能组卷');
  };

  /** 按题型练：在还没掌握的考点里挑这种题型的题，没做对过的在前 */
  const startByType = (type: QuestionType) => {
    if (!deck) return;
    const open = new Set(openKps(deck).map((kp) => kp.id));
    const passed = (id: string, kpId: string): boolean => Boolean(saved?.round.progress[kpId]?.passedQuestionIds.includes(id));
    const pool = deck.questions.filter((q) => q.type === type && open.has(q.primaryKpId)).sort((a, b) => Number(passed(a.id, a.primaryKpId)) - Number(passed(b.id, b.primaryKpId)));
    startQueue(
      pool.slice(0, settings.sessionSize).map((q) => q.id),
      `${TYPE_LABEL[type]}专练`,
    );
  };

  /** 练一科：这一科里还没掌握的考点，每个出一道 */
  const startSubject = (title: string) => {
    if (!deck) return;
    const ids = openKps(deck)
      .filter((kp) => stageTitleOf(deck, kp) === title)
      .flatMap((kp) => {
        const q = pickForKp(deck, saved?.round ?? null, kp.id);
        return q ? [q.id] : [];
      });
    startQueue(ids.slice(0, settings.sessionSize), title);
  };

  /** 模拟考试交卷：记下这次的成绩；答错的题记进错题本（没答的不记，不然空着交卷会把错题本塞满）。不经过引擎，不改变考点的掌握进度 */
  const finishExam = (record: ExamRecord) => {
    const next = addExam(exams, record);
    setExams(next);
    if (!demo) saveExams(next);
    if (!deck || !index) return;
    let book = wrongBook;
    for (const w of record.wrong) {
      if (!w.selected.length) continue;
      const q = index.question.get(w.q);
      if (q) book = addWrong(book, { q: q.id, kp: q.primaryKpId, at: record.at, selected: w.selected });
    }
    if (book !== wrongBook) commitWrong(deck.id, book);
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
    if (!deck || !index || !saved || !run || play?.name !== 'feedback') return;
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
    /* 专项练习：顺手把这一轮清零了就直接庆祝 */
    if (fb.events.some((e) => e.kind === 'roundCleared')) {
      finish(run, { name: 'cleared' }, at);
      return;
    }
    /* 连着做的题还没做完：出下一道 */
    let question: ContentQuestion | undefined;
    while (!question && queue.current.length) question = index.question.get(queue.current.shift() ?? '');
    if (!question && !single.current) {
      /* 练一个考点：这个考点掌握了、或者做够了就结算 */
      const limit = practiceLimit(deck, fb.kpId);
      question = run.results.length >= limit || fb.events.some((e) => e.kind === 'mastered') ? undefined : (pickForKp(deck, saved.round, fb.kpId, fb.questionId) ?? undefined);
    }
    if (!question) {
      finish(run, { name: 'summary', why: 'done' }, at);
      return;
    }
    setSelected([]);
    setPlay({ name: 'question', kind: 'practice', questionId: question.id, kpId: question.primaryKpId, reason: 'practice' });
  };

  /** 点星标：收藏或取消收藏一道题 */
  const toggleFavorite = (questionId: string) => {
    if (!deck || !index) return;
    const question = index.question.get(questionId);
    if (!question) return;
    commitFavs(deck.id, toggleFav(favs, { q: question.id, kp: question.primaryKpId, at: clockOf(saved) }));
  };

  /** 写笔记：记在题目上，写空就是删掉 */
  const writeNote = (questionId: string, text: string) => {
    if (!deck || !index) return;
    const question = index.question.get(questionId);
    if (!question) return;
    const next = setNote(notes, { q: question.id, kp: question.primaryKpId, text, at: Date.now() });
    setNotes(next);
    if (!demo) saveNotes(deck.id, next);
  };

  /** 收藏或取消收藏一条法条 */
  const toggleLaw = (entry: Omit<LawFav, 'id' | 'at'>) => {
    const next = toggleLawFav(lawFavs, { ...entry, at: Date.now() });
    setLawFavs(next);
    if (!demo) saveLawFavs(next);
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
      setFavs([]);
      setPlay(null);
      setRun(null);
    }
  };

  /** 导入完成：存下这份题库，换到它，回首页。存不下返回 false */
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
    const left = new Set(trimmed.questions.map((q) => q.id));
    commitWrong(trimmed.id, pruneWrong(wrongBook, left));
    commitFavs(trimmed.id, pruneFavs(favs, left));
    queue.current = queue.current.filter((id) => left.has(id));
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
    queue.current = [];
    paused.current = null;
    clearPlaySession();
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
    if (!backup) return '这个文件不是爱上法考的备份。';
    const result = applyBackup(backup);
    try {
      window.sessionStorage.setItem(FLASH_KEY, `备份导入好了：${result.decks} 份自己的题库，${result.progress} 份进度，经验 ${backup.profile.xp}。`);
    } catch {
      /* 记不下就不显示结果，数据已经写进去了 */
    }
    window.location.hash = formatRoute({ name: 'today' });
    window.location.reload();
    return '导入好了，正在重新打开……';
  };

  const loading = (
    <Page wide>
      <div className="space-y-4" aria-label="正在读取进度">
        <Skeleton className="h-56" />
        <Skeleton className="h-40" />
      </div>
    </Page>
  );
  /* 标题跟着页面变：React 会把 <title> 放进 <head> */
  const framed = (content: ReactNode) => (
    <>
      <title>{`${route.name === 'me' && route.section ? ME_TITLES[route.section] : route.name === 'kp' ? (deck?.kps.find((k) => k.id === route.id)?.title ?? TITLES.kp) : TITLES[route.name]} · 爱上法考`}</title>
      {content}
    </>
  );
  if (gate) {
    return framed(
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center" data-gate>
        <h1 className="text-xl font-bold text-ink">连不上服务器</h1>
        <p className="mt-2 text-sm leading-6 text-ink-3">{gate}</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 h-11 cursor-pointer rounded-xl bg-inverse px-5 text-sm font-semibold text-inverse-fg">
          再试一次
        </button>
      </main>,
    );
  }
  if (!ready) return framed(loading);

  const now = clockOf(saved);

  if (route.name === 'play' || route.name === 'recheck') {
    if (!deck || !index || !saved || !play || !run) return framed(loading);
    const showing = play.name === 'question' ? play.questionId : play.name === 'feedback' ? play.fb.questionId : '';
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
        fav={isFav(favs, showing)}
        onFav={toggleFavorite}
        onVariant={(ids) => startQueue(ids, '举一反三')}
        note={noteOf(notes, showing)?.text ?? ''}
        onNote={(text) => writeNote(showing, text)}
        onToggle={toggle}
        onSubmit={submit}
        onContinue={afterFeedback}
        onAgain={() => resume(deck, saved)}
        onNextRound={startNewRound}
        onExit={() => go({ name: 'today' })}
        onReport={report}
      />,
    );
  }

  const examDate = demo ? settings.examDate : serverExam.examDate;
  const examDays = demo || saved?.clockOffset ? daysToExam(examDate, now) : serverExam.daysLeft;

  if (!settings.onboarded) {
    return framed(
      <Welcome
        goal={settings.dailyGoal}
        onGoal={(dailyGoal) => setSettings({ ...settings, dailyGoal })}
        examDate={examDate}
        examDays={examDays}
        userName={demo ? null : (account?.user?.name ?? null)}
        onDone={() => {
          updateSettings({ ...settings, onboarded: true });
          go({ name: 'today' });
        }}
      />,
    );
  }

  const items: DeckItem[] = [
    ...catalog.map((m) => ({ id: m.id, title: m.title, blurb: m.blurb, kps: m.kps, questions: m.questions, pending: m.pending, recall: m.recall, mock: m.mock, mine: false })),
    ...privateDecks.map((d) => ({ id: d.id, title: d.title, blurb: '', kps: d.kps.length, questions: d.questions.length, pending: isPending(d), recall: false, mock: false, mine: true })),
  ];
  const freq = activeId ? (publicDecks[activeId]?.freq ?? null) : null;
  const switchDeck = (id: string) => {
    enter(id, privateDecks.find((d) => d.id === id) ?? publicDecks[id]?.deck, !demo);
    go({ name: 'today' });
  };

  const reminderList: Reminder[] = remindersOf({
    due: saved ? dueRechecks(saved.round, now).length : 0,
    goal: settings.dailyGoal,
    xpToday: profile.days[dayKey(now)]?.xp ?? 0,
    wrongOpen: wrongBook.filter((e) => e.fixedAt === undefined).length,
    examDays,
    streak: streakOf(profile.days, now).count,
    hour: new Date(now).getHours(),
  });
  const levelNow = levelOf(profile.xp);
  const onRemind = (id: Reminder['id']) => {
    if (id === 'recheck') startRecheck();
    else if (id === 'wrong') go({ name: 'review' });
    else if (id === 'exam') go({ name: 'me', section: 'plan' });
    else startRoundOrContinue();
  };

  /* 今日方向：每个板块还剩几个考点、错了多少（不是当前题库的读存着的进度），据此给「建议先练」 */
  const boardsNow = () => items.map((i) => boardStat(i.id, i.title, i.kps, i.id === activeId ? (saved?.round ?? null) : demo ? null : (localProgressStore.load(i.id)?.round ?? null)));
  /** 今日页上那句计划：节奏、每天几个考点、约几道题（按现在还剩的考点重新算） */
  const planLineOf = (boards: ReturnType<typeof boardsNow>): string | null => {
    const s = deck ? setups[deck.id] : null;
    if (!deck || !s) return null;
    const sub = s.subject ? subjects.find((x) => x.title === s.subject) ?? null : null;
    const left = sub ? sub.left : boards.find((b) => b.id === deck.id)?.left ?? deck.kps.length;
    const p = dailyPlan(s.pace, { left, perKp: questionsPerKp(deck, deck.tiers, sub ? new Set(sub.kpIds) : null), examDays, sessionSize: settings.sessionSize, now });
    return p.days ? `${PACE_LABEL[p.pace]} · 每天 ${p.kpsPerDay} 个考点，约 ${p.questions} 道题` : `${PACE_LABEL[p.pace]} · 这个方向已经练完`;
  };

  let page;
  switch (route.name) {
    case 'setup': {
      const boards = boardsNow();
      page = (
        <Setup
          deck={deck}
          boards={boards}
          suggestion={suggestBoard(boards, focusLog, now)}
          subjects={subjects}
          subjectHint={suggestSubject(subjects)}
          focus={focusSubject}
          onFocus={(subject) => pickFocus(activeId, subject)}
          onBoard={switchDeck}
          settings={settings}
          examDays={examDays}
          now={now}
          initial={deck ? (setups[deck.id] ?? null) : null}
          started={Boolean(saved)}
          onConfirm={confirmSetup}
        />
      );
      break;
    }
    case 'practice':
      page = <Practice deck={deck} saved={saved} now={now} loading={fetching} items={items} activeId={activeId} settings={settings} onRound={startRoundOrContinue} onRecheck={startRecheck} onPractice={startPractice} onSwitch={switchDeck} onSmart={startSmart} onType={startByType} />;
      break;
    case 'exam':
      page = <Exam deck={deck} index={index} history={exams} onFinish={finishExam} />;
      break;
    case 'plans':
      page = <Plans onPoints={(points, plan) => setAccount((prev) => (prev?.user ? { ...prev, user: { ...prev.user, points, plan } } : prev))} />;
      break;
    case 'kps':
    case 'kp':
      page = <Kps deck={deck} index={index} saved={saved} now={now} selectedId={route.name === 'kp' ? route.id : null} group={route.name === 'kps' ? route.group : undefined} freq={freq} onPractice={startPractice} onSubject={startSubject} />;
      break;
    case 'review':
      page = <Review deck={deck} index={index} saved={saved} now={now} wrongBook={wrongBook} onRecheck={startRecheck} onPractice={startPractice} onWrongReview={(ids) => startQueue(ids, '错题重练')} />;
      break;
    case 'library':
      page = <Library items={items} activeId={activeId} progressOf={(id) => (id === activeId ? saved : demo ? null : localProgressStore.load(id))} onSwitch={switchDeck} onDelete={removeDeck} />;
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
          favs={lawFavs}
          onFav={toggleLaw}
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
          section={route.section}
          deck={deck}
          index={index}
          saved={saved}
          settings={settings}
          examDate={examDate}
          examDays={examDays}
          profile={profile}
          now={now}
          preview={preview}
          demo={demo}
          favs={favs}
          timeLog={timeLog}
          exams={exams}
          notes={notes}
          lawFavs={lawFavs}
          onNote={writeNote}
          onLawFav={toggleLaw}
          account={demo ? { user: null, sessions: [] } : account}
          sync={syncInfo}
          onAccount={onAccount}
          onSyncNow={syncAndReload}
          onSignOut={signOut}
          onLoggedOut={onLoggedOut}
          onSettings={updateSettings}
          onReset={resetProgress}
          onFastForward={() => saved && persist({ ...saved, clockOffset: saved.clockOffset + DAY })}
          onExport={exportBackup}
          onImport={importBackup}
          onPractice={startPractice}
          onFavReview={(ids) => startQueue(ids, '收藏重做')}
          onFav={toggleFavorite}
        />
      );
      break;
    default: {
      const boards = boardsNow();
      page = (
        <Home
          boards={boards}
          suggestion={suggestBoard(boards, focusLog, now)}
          subjects={subjects}
          subjectHint={suggestSubject(subjects)}
          focus={focusSubject}
          onFocus={(subject) => pickFocus(activeId, subject)}
          onBoard={switchDeck}
          deck={deck}
          loading={fetching}
          problem={problem}
          saved={saved}
          now={now}
          notice={notice}
          profile={profile}
          settings={settings}
          examDays={examDays}
          currentKpId={currentKpId}
          freq={freq}
          wrongBook={wrongBook}
          onStart={startFromHome}
          onContinue={continueFromHome}
          planLine={planLineOf(boards)}
          onRecheck={startRecheck}
          onPractice={startPractice}
          onWrongReview={(ids) => startQueue(ids, '错题重练')}
        />
      );
    }
  }

  const sum = saved ? totals(saved.round) : null;
  return framed(
    <Shell
      route={route}
      deckTitle={deck?.title ?? items.find((i) => i.id === activeId)?.title ?? ''}
      progress={sum ? { done: sum.done, total: sum.total } : deck ? { done: 0, total: deck.kps.length } : null}
      preview={preview}
      due={saved ? dueRechecks(saved.round, now).length : 0}
      topbar={
        <TopBar
          account={demo ? { user: null, sessions: [] } : account}
          sync={syncInfo}
          levelTitle={levelNow.title}
          level={levelNow.level}
          reminders={reminderList}
          onRemind={onRemind}
          onSearch={() => setSearching(true)}
          onSyncNow={syncAndReload}
          onLogout={signOut}
        />
      }
    >
      {page}
      {searching ? (
        <SearchDialog
          deck={deck}
          onClose={() => setSearching(false)}
          onKp={(id) => {
            setSearching(false);
            go({ name: 'kp', id });
          }}
          onQuestion={(kpId, questionId) => {
            setSearching(false);
            startPractice(kpId, questionId);
          }}
          onLaw={(id) => {
            setSearching(false);
            go({ name: 'law', id });
          }}
        />
      ) : null}
    </Shell>,
  );
}

/** 演示用的考试日期：今天之后第 132 天 */
function demoExamDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 132);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
