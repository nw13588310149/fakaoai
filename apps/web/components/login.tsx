'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { dropOthersData, fetchMe, login, register, setAccountFlag, signOut as signOutAndClear, syncNow } from '@/lib/account';
import type { Account } from '@/lib/account';
import { Button, buttonClass, cx, FOCUS, Icon, inputClass, Logo, Notice, Tabs } from './ui';
import type { IconName } from './ui';

type Mode = 'login' | 'register';

/* 背景：一段 8 秒的无声循环视频（深灰的墙前挂着一架慢慢摆动的天平，左边三分之一是天平，右边是空的）。封面是它的第一帧，视频没加载出来时先显示 */
const VIDEO = '/assets/v1/login-equilibrium.mp4';
const POSTER = '/assets/v1/login-equilibrium-poster.jpg';

/* 登录后回到哪：地址里的 next 只认站内的页面（#/ 开头的，或者管理端 /admin），别的一律回首页 */
function nextUrl(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  if (next === '/admin') return '/admin';
  return /^#\/[\w\-/%.]*$/.test(next) ? `/${next}` : '/';
}

/* 手机号或邮箱写得像不像（只是提前提醒，算不算数由服务器定） */
const looksLikeAccount = (text: string): boolean => /^1\d{10}$/.test(text.trim()) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

const POINTS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'refresh', title: '换设备接着练', text: '进度、错题、笔记跟着账号走' },
  { icon: 'shield', title: '记录存在账号里', text: '清浏览器、换电脑都不会丢' },
  { icon: 'sparkle', title: '注册送问答点', text: '答完题还不懂，可以问 AI' },
];

/* 入场的先后：每个元素晚多少毫秒出场（动画本身在 globals.css 的 login-* 里） */
const at = (ms: number): CSSProperties => ({ '--d': `${ms}ms` }) as CSSProperties;
/* 表单卡片在入场的第几毫秒开始浮出来 */
const CARD_AT = 700;
/*
 * 卡片里的内容还要等多少毫秒再开始出场。只有刚打开页面时不是 0：
 * 内容要等问完服务器才画出来，那时卡片多半还没开始浮出来，不等的话里面几块会在看不见的时候就做完了
 */
const Lead = createContext(0);

/* 表单里的每一块依次浮上来，一块比一块晚 70 毫秒 */
function Step({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  const lead = useContext(Lead);
  /* 出场时间在这一块第一次画出来时定下，之后不跟着变 */
  const [delay] = useState(() => lead + i * 70);
  return (
    <div className={cx('login-up', className)} style={at(delay)}>
      {children}
    </div>
  );
}

/**
 * 登录页（地址 /login，带 ?mode=register 直接到注册，带 ?next= 登录后回到那一页）。
 * 整页以那段天平的视频为底：宽屏时视频铺满，天平在左边，左下角是标题和三条要点，右边空着的地方浮着表单；
 * 窄屏时视频在上半屏，表单从下面浮上来盖住一点。背景是深色的，所以这一页不跟主题走，始终用深色配色（.force-dark）。
 * 入场：背景先从黑里慢慢显出来，然后依次是品牌、标题（一行一行升上来）、说明和要点、表单。系统开了「减少动态效果」时不做入场、视频也不动。
 * 登录或注册成功后先把这台设备和账号里的数据对齐一次，再回到应用里。
 */
export function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<'' | 'auth' | 'sync' | 'logout'>('');
  const [error, setError] = useState('');
  /* undefined = 还在问服务器；null = 没登录 */
  const [user, setUser] = useState<Account | null | undefined>(undefined);
  const [paused, setPaused] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [lead, setLead] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const accountRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'register') setMode('register');
    let alive = true;
    void fetchMe().then((r) => {
      if (!alive) return;
      /* 卡片的入场走到第几毫秒了（没在做入场就拿不到，那就不等）：里面的内容等卡片露出来一点再一块一块出场 */
      const t = cardRef.current?.getAnimations?.()[0]?.currentTime;
      setLead(typeof t === 'number' ? Math.max(0, Math.round(CARD_AT + 150 - t)) : 0);
      setUser(r.ok ? r.data.user : null);
    });
    return () => {
      alive = false;
    };
  }, []);

  /* 视频始终静音；系统开了「减少动态效果」就停在封面上；浏览器不让自动播放时也停在封面上 */
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      v.pause();
      setPaused(true);
      return;
    }
    void v.play().catch(() => setPaused(true));
  }, []);

  /* 宽屏上等入场差不多做完，把光标放进账号框；手机上不放（一放就弹键盘，把画面挡了） */
  const signedOut = user === null;
  useEffect(() => {
    if (!signedOut || !window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) return;
    const timer = window.setTimeout(() => accountRef.current?.focus({ preventScroll: true }), 1600);
    return () => window.clearTimeout(timer);
  }, [signedOut]);

  const toggleMotion = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.muted = true;
      void v.play().then(
        () => setPaused(false),
        () => undefined,
      );
    } else {
      v.pause();
      setPaused(true);
    }
  };

  const accountOdd = account.trim().length > 0 && !looksLikeAccount(account);
  const passwordOdd = mode === 'register' && password.length > 0 && (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy('auth');
    const result = mode === 'login' ? await login(account, password) : await register(account, password, name);
    if (!result.ok) {
      setBusy('');
      setError(result.message);
      return;
    }
    setAccountFlag(true);
    setBusy('sync');
    /* 这台设备上留着的如果是另一个账号的数据，先清掉，不混进现在这个账号 */
    if (result.data.user) dropOthersData(result.data.user.id);
    /* 对齐没成功也让人进去：应用打开时会再对齐一次 */
    await syncNow();
    window.location.replace(nextUrl());
  };

  const signOut = async () => {
    setBusy('logout');
    const result = await signOutAndClear();
    setBusy('');
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setLead(0);
    setUser(null);
  };

  const motionButton = (className: string) => (
    <button
      type="button"
      onClick={toggleMotion}
      aria-pressed={paused}
      data-login-motion={paused ? 'paused' : 'playing'}
      className={cx('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-3 text-xs font-medium text-white/70 backdrop-blur-md transition-colors hover:border-white/30 hover:text-white', FOCUS, className)}
    >
      <Icon name={paused ? 'play' : 'stop'} className="h-3 w-3" filled />
      {paused ? '播放背景' : '暂停背景'}
    </button>
  );

  return (
    <main data-login-page data-theme="dark" className="force-dark relative min-h-dvh overflow-x-hidden bg-[#0d0f10] text-white">
      {/*
        背景：封面先显出来，视频能播了再盖上去。宽屏铺满整屏，窄屏占上半屏。
        画面比容器高一截、往上挪一截：天平原本挂在画面正中，挪上去以后下半部分空出来放标题，标题和摆动的圆盘、方块不会叠在一起
      */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[430px] overflow-hidden lg:inset-0 lg:h-auto">
        <div className="login-reveal absolute inset-x-0 -top-[70px] h-[500px] lg:-top-[18%] lg:h-[118%]">
          <img src={POSTER} alt="" className="absolute inset-0 h-full w-full object-cover object-[14%_42%] lg:object-[24%_50%]" />
          <video
            ref={videoRef}
            src={VIDEO}
            poster={POSTER}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onCanPlay={() => setVideoReady(true)}
            className={cx('absolute inset-0 h-full w-full object-cover object-[14%_42%] transition-opacity duration-1000 lg:object-[24%_50%]', videoReady ? 'opacity-100' : 'opacity-0')}
          />
        </div>
        {/* 压暗：窄屏往下融进页面底色；宽屏左下（文字）和右边（表单）压暗一点，天平那一块不动 */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-[#0d0f10] lg:from-black/35 lg:via-transparent lg:to-black/70" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-transparent to-[#0d0f10]/80 lg:block" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1400px] flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <section className="flex flex-col px-5 pt-5 sm:px-8 lg:px-12 lg:py-10 xl:px-16 xl:py-12">
          <div className="login-up flex items-center justify-between gap-4" style={at(150)}>
            <a href="/" className={cx('flex w-fit items-center gap-3 rounded-xl', FOCUS)}>
              <Logo size={38} />
              <span className="flex flex-col">
                <span className="text-lg font-bold leading-6 tracking-tight text-white">爱上法考</span>
                <span className="text-[11px] leading-4 text-white/55">AI 驱动的法考刷题与提分工具</span>
              </span>
            </a>
            {motionButton('lg:hidden')}
          </div>

          {/* 窄屏：画面中段留给天平，标题压在视频的下沿 */}
          <div className="flex min-h-[280px] flex-col justify-end pb-5 pt-10 lg:hidden">
            <span aria-hidden className="login-rule mb-3 block h-0.5 w-8 rounded-full bg-brand" style={at(450)} />
            <h2 className="overflow-hidden text-[22px] font-bold leading-8 tracking-tight text-white">
              <span className="login-line" style={at(520)}>
                把时间花在真正重要的考点上
              </span>
            </h2>
          </div>

          {/* 宽屏：中间空着给天平，标题和要点在左下角 */}
          <div className="mt-auto hidden pt-16 lg:block" data-login-hero>
            <span aria-hidden className="login-rule mb-4 block h-0.5 w-10 rounded-full bg-brand" style={at(500)} />
            <h2 className="text-[36px] font-bold leading-[1.2] tracking-tight text-white xl:text-[42px]">
              <span className="block overflow-hidden">
                <span className="login-line" style={at(580)}>
                  把时间花在
                </span>
              </span>
              <span className="block overflow-hidden">
                <span className="login-line" style={at(710)}>
                  真正重要的考点上
                </span>
              </span>
            </h2>
            <p className="login-up mt-3 max-w-md text-[15px] leading-7 text-white/70" style={at(980)}>
              答错当场看懂，掌握的考点不再出。登录后开始练。
            </p>
            {/* 屏幕矮的时候（不到 760 像素高）不显示这三条，免得文字块太高、顶到天平 */}
            <ul className="mt-6 hidden max-w-xl grid-cols-3 gap-6 border-t border-white/12 pt-5 [@media(min-height:760px)]:grid">
              {POINTS.map((p, i) => (
                <li key={p.title} className="login-up" style={at(1120 + i * 110)}>
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
                    <Icon name={p.icon} className="h-4 w-4 text-brand" />
                    {p.title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-white/55">{p.text}</p>
                </li>
              ))}
            </ul>
            <div className="login-up mt-6 flex max-w-xl items-center justify-between gap-4" style={at(1500)}>
              <p className="text-xs leading-5 text-white/40">这不是官方考试系统，内容不构成法律意见。</p>
              {motionButton('')}
            </div>
          </div>
        </section>

        <section className="flex flex-1 items-start justify-center px-4 pb-8 sm:px-6 lg:items-center lg:px-10 lg:py-10 xl:px-14">
          <div ref={cardRef} className="login-card w-full max-w-[430px] rounded-3xl border border-white/12 bg-[#15171a]/78 p-6 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:p-8" style={at(CARD_AT)} data-login-card>
            <Lead.Provider value={lead}>
              {user === undefined ? (
                <div className="space-y-4 py-2" aria-busy="true" aria-label="正在确认登录状态">
                  <div className="skeleton h-9 w-40 animate-shimmer rounded-lg" />
                  <div className="skeleton h-11 animate-shimmer rounded-xl" />
                  <div className="skeleton h-12 animate-shimmer rounded-xl" />
                  <div className="skeleton h-12 animate-shimmer rounded-xl" />
                  <div className="skeleton h-14 animate-shimmer rounded-xl" />
                </div>
              ) : user ? (
                <div data-login-state="in">
                  <Step i={0}>
                    <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">已经登录了</h1>
                  </Step>
                  <Step i={1} className="mt-5 flex items-center gap-3.5 rounded-2xl border border-line bg-white/[0.04] p-4">
                    <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-bold text-brand">
                      {user.name.slice(0, 1)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-base font-semibold text-ink">{user.name}</span>
                      <span className="num block truncate text-[13px] text-ink-3">{user.account}</span>
                    </span>
                  </Step>
                  {error ? (
                    <Notice key={error} tone="bad" className="mt-4 animate-shake">
                      {error}
                    </Notice>
                  ) : null}
                  <Step i={2} className="mt-5 flex flex-col gap-3">
                    <a href={nextUrl()} className={buttonClass('primary', 'lg', 'w-full')} data-login-continue>
                      进入应用
                      <Icon name="arrowRight" className="h-4 w-4" />
                    </a>
                    <Button variant="secondary" size="lg" className="w-full" disabled={busy !== ''} data-login-signout onClick={() => void signOut()}>
                      {busy === 'logout' ? '正在退出……' : '退出，换个账号'}
                    </Button>
                  </Step>
                </div>
              ) : (
                <div data-login-state="out">
                  <Step i={0}>
                    <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">{mode === 'login' ? '登录' : '注册账号'}</h1>
                    <p className="mt-1 text-sm leading-6 text-ink-3">{mode === 'login' ? '用注册时的手机号或邮箱登录。' : '用手机号或邮箱注册，注册完就是登录状态。'}</p>
                  </Step>

                  <Step i={1} className="mt-6">
                    <Tabs
                      label="登录还是注册"
                      value={mode}
                      onChange={(m) => {
                        setMode(m);
                        setError('');
                      }}
                      tabs={[
                        { id: 'login', label: '登录' },
                        { id: 'register', label: '注册' },
                      ]}
                    />
                  </Step>

                  <form className="mt-5 space-y-4" onSubmit={(e) => void submit(e)} noValidate data-auth-form={mode}>
                    <Step i={2}>
                      <label className="block">
                        <span className="text-sm font-medium text-ink">手机号或邮箱</span>
                        <input
                          ref={accountRef}
                          name="account"
                          autoComplete="username"
                          inputMode="email"
                          value={account}
                          onChange={(e) => setAccount(e.target.value)}
                          placeholder="11 位手机号，或者邮箱"
                          aria-invalid={accountOdd || undefined}
                          className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')}
                        />
                        {accountOdd ? <span className="mt-1 block text-xs leading-5 text-warn-ink">看着不像手机号或邮箱，检查一下。</span> : null}
                      </label>
                    </Step>

                    <Step i={3}>
                      <label className="block">
                        <span className="text-sm font-medium text-ink">密码</span>
                        <span className="relative mt-1.5 block">
                          <input
                            name="password"
                            type={show ? 'text' : 'password'}
                            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            aria-invalid={passwordOdd || undefined}
                            className={cx(inputClass, 'h-12 py-0 pr-12 text-base')}
                          />
                          <button
                            type="button"
                            onClick={() => setShow((v) => !v)}
                            aria-pressed={show}
                            className="absolute right-1.5 top-1/2 flex h-9 -translate-y-1/2 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-medium text-ink-3 transition-colors hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                          >
                            {show ? '隐藏' : '显示'}
                          </button>
                        </span>
                        {mode === 'register' ? <span className={cx('mt-1 block text-xs leading-5', passwordOdd ? 'text-warn-ink' : 'text-ink-3')}>至少 8 位，要有字母和数字。</span> : null}
                      </label>
                    </Step>

                    {mode === 'register' ? (
                      <label className="login-up block">
                        <span className="text-sm font-medium text-ink">
                          昵称 <span className="font-normal text-ink-3">（选填）</span>
                        </span>
                        <input name="name" autoComplete="nickname" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="不填会给你起一个" className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')} />
                      </label>
                    ) : null}

                    {error ? (
                      <Notice key={error} tone="bad" className="animate-shake">
                        {error}
                      </Notice>
                    ) : null}

                    <Step i={4}>
                      <Button type="submit" size="xl" className="w-full" disabled={busy !== '' || !account.trim() || !password} data-auth-submit>
                        {busy !== '' ? <Icon name="refresh" className="h-4 w-4 animate-spin" /> : null}
                        {busy === 'auth' ? '请稍等……' : busy === 'sync' ? '正在同步数据……' : mode === 'login' ? '登录' : '注册并登录'}
                      </Button>
                    </Step>
                  </form>

                  <Step i={5}>
                    <p className="mt-4 text-xs leading-5 text-ink-3">{mode === 'register' ? '现在不发短信和邮件验证码，也还不能找回密码，请记好密码。' : '现在还不能找回密码，忘了请联系管理员。'}</p>
                    <p className="mt-5 border-t border-line pt-4 text-sm text-ink-3">
                      {mode === 'login' ? '还没有账号？' : '已经有账号？'}
                      <button
                        type="button"
                        data-auth-switch
                        onClick={() => {
                          setMode(mode === 'login' ? 'register' : 'login');
                          setError('');
                        }}
                        className="ml-1 cursor-pointer rounded font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        {mode === 'login' ? '去注册' : '去登录'}
                      </button>
                    </p>
                  </Step>
                </div>
              )}
            </Lead.Provider>
          </div>
        </section>

        <p className="login-up px-5 pb-6 text-center text-[11px] leading-5 text-white/40 lg:hidden" style={at(1300)}>
          这不是官方考试系统，内容不构成法律意见。
        </p>
      </div>
    </main>
  );
}
