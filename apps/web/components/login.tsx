'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { dropOthersData, fetchExamCountdown, fetchMe, login, register, setAccountFlag, signOut as signOutAccount, syncNow } from '@/lib/account';
import type { Account } from '@/lib/account';
import { resolveTheme, useThemeMode } from '@/lib/theme';
import { Button, buttonClass, cx, FOCUS, Icon, inputClass, Logo, Notice, Tabs } from './ui';
import type { IconName } from './ui';

type Mode = 'login' | 'register';

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

/* 登录后回到哪：地址里的 next 只认站内的页面（#/ 开头），别的一律回首页 */
function nextUrl(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  return /^#\/[\w\-/%.]*$/.test(next) ? `/${next}` : '/';
}

/* 手机号或邮箱写得像不像（只是提前提醒，算不算数由服务器定） */
const looksLikeAccount = (text: string): boolean => /^1\d{10}$/.test(text.trim()) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

const PILLARS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'refresh', title: '心流接续', text: '手机与电脑无缝同步，进度与笔记随行' },
  { icon: 'target', title: '只盯核心', text: '已掌握考点不再重复，时间留给高频重难点' },
  { icon: 'shield', title: '安心留存', text: '云端加密守护每一次练习，换设备无损延续' },
];

/**
 * 沉浸式登录页（/login）：以《平衡之诗》无声循环动态雕塑为全屏视觉基底。
 * 开场动效：先由深墨展陈幕布勾勒一根从微倾归于水平平衡的极简衡杆与朱砂支点，浮现「爱上法，爱上法考」，
 * 随后幕布柔和退场，雕塑光影缓缓亮起、品牌文案与悬浮登录卡片分阶入场，全程与会话探测并行，消除灰条骨架闪烁。
 */
export function LoginPage() {
  const prefersReduced = useReducedMotion();
  const [themeMode, setThemeMode] = useThemeMode();
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<'' | 'auth' | 'sync' | 'logout'>('');
  const [error, setError] = useState('');
  /* undefined = 还在问服务器；null = 没登录 */
  const [user, setUser] = useState<Account | null | undefined>(undefined);
  const [examDays, setExamDays] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  /* 沉浸式开场幕布：减少动态效果时直接跳过；正常情况下 ~920ms 后丝滑退场并进入主景 */
  const [introOpen, setIntroOpen] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setMounted(true);
    if (new URLSearchParams(window.location.search).get('mode') === 'register') setMode('register');
    let alive = true;
    void fetchMe().then((r) => {
      if (alive) setUser(r.ok ? r.data.user : null);
    });
    void fetchExamCountdown().then((r) => {
      if (alive && r.ok && r.data.daysLeft !== null && r.data.daysLeft >= 0) setExamDays(r.data.daysLeft);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (prefersReduced) {
      setIntroOpen(false);
      return;
    }
    const timer = window.setTimeout(() => setIntroOpen(false), 920);
    return () => window.clearTimeout(timer);
  }, [prefersReduced]);

  /* 严格静音，并遵循系统的「减少动态效果」偏好 */
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.volume = 0;
    if (prefersReduced) {
      v.pause();
      setPaused(true);
      return;
    }
    void v.play().catch(() => {
      /* 浏览器拦截自动播放时保持静态首帧封面即可 */
    });
  }, [prefersReduced]);

  const toggleMotion = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.muted = true;
      v.volume = 0;
      void v.play().catch(() => undefined);
      setPaused(false);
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
    if (result.data.user) dropOthersData(result.data.user.id);
    setAccountFlag(true);
    setBusy('sync');
    /* 对齐没成功也让人进去：应用打开时会再对齐一次 */
    await syncNow();
    window.location.replace(nextUrl());
  };

  const signOut = async () => {
    setBusy('logout');
    const result = await signOutAccount();
    setBusy('');
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setUser(null);
  };

  const revealed = !introOpen;
  const isDark = mounted ? resolveTheme(themeMode) === 'dark' : true;
  const toggleTheme = () => setThemeMode(isDark ? 'light' : 'dark');

  return (
    <main className="relative min-h-dvh overflow-x-hidden bg-[#121415] text-white" data-login-page>
      {/* 沉浸式初始加载开场幕布：极简天平由微倾归于水平，随后柔和退场揭开动态雕塑 */}
      <AnimatePresence>
        {introOpen ? (
          <motion.div
            key="login-curtain"
            aria-hidden
            data-login-intro
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.65, ease: EASE_EDITORIAL } }}
            className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0c0e0f] px-6"
          >
            <div className="flex flex-col items-center">
              {/* 动态平衡雕塑微缩符号：悬线垂落 -> 衡杆由倾斜缓缓归平 -> 左右暖白圆点与朱砂方点亮起 */}
              <div className="relative flex h-16 w-40 items-center justify-center">
                <motion.span
                  initial={{ scaleY: 0, opacity: 0 }}
                  animate={{ scaleY: 1, opacity: 0.55 }}
                  transition={{ duration: 0.35, ease: EASE_EDITORIAL }}
                  className="absolute top-0 h-8 w-px origin-top bg-white/50"
                />
                <motion.div
                  initial={{ rotate: -8, scaleX: 0.25, opacity: 0 }}
                  animate={{ rotate: 0, scaleX: 1, opacity: 1 }}
                  transition={{ duration: 0.68, ease: EASE_EDITORIAL }}
                  className="relative flex w-32 items-center justify-between"
                >
                  <span className="h-[1.5px] w-full bg-gradient-to-r from-white/50 via-white/85 to-white/50" />
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.2, duration: 0.32, ease: EASE_EDITORIAL }}
                    className="absolute -left-1.5 top-2.5 h-3 w-3 rounded-full bg-[#EFE7D4] shadow-[0_0_16px_rgba(239,231,212,0.45)]"
                  />
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.1, duration: 0.25, ease: EASE_EDITORIAL }}
                    className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand"
                  />
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.28, duration: 0.32, ease: EASE_EDITORIAL }}
                    className="absolute -right-1.5 top-2.5 h-3 w-3 rounded-[2px] bg-brand shadow-[0_0_16px_rgba(229,72,77,0.45)]"
                  />
                </motion.div>
              </div>

              <motion.p
                initial={{ opacity: 0, y: 10, letterSpacing: '0.26em' }}
                animate={{ opacity: 1, y: 0, letterSpacing: '0.14em' }}
                transition={{ delay: 0.16, duration: 0.55, ease: EASE_EDITORIAL }}
                className="mt-4 text-lg font-semibold text-white"
              >
                爱上法，爱上法考
              </motion.p>
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                transition={{ delay: 0.3, duration: 0.45 }}
                className="mt-2 text-[10px] font-medium tracking-[0.34em] text-white"
              >
                EQUILIBRIUM
              </motion.span>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 全屏沉浸式无声动态雕塑背景层：随幕布退场缓缓微缩显影 */}
      <motion.div
        aria-hidden
        initial={prefersReduced ? false : { scale: 1.06, opacity: 0.35 }}
        animate={{ scale: revealed ? 1 : 1.06, opacity: revealed ? 1 : 0.35 }}
        transition={{ duration: 1.15, ease: EASE_EDITORIAL }}
        className="pointer-events-none fixed inset-x-0 top-0 h-[330px] overflow-hidden bg-[#121415] sm:h-[370px] lg:inset-0 lg:h-full"
      >
        <img
          src="/assets/v1/login-equilibrium-poster.jpg"
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[12%_48%] lg:object-[18%_50%]"
        />
        <video
          ref={videoRef}
          src="/assets/v1/login-equilibrium.mp4"
          poster="/assets/v1/login-equilibrium-poster.jpg"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          onCanPlay={() => setVideoReady(true)}
          className={cx(
            'absolute inset-0 h-full w-full object-cover object-[12%_48%] transition-opacity duration-700 lg:object-[18%_50%]',
            videoReady ? 'opacity-100' : 'opacity-0',
          )}
        />
        {/* 仅在上下边沿和右侧轻度收暗，让天平雕塑、暖白陶片、朱砂砝码与墙面投影完全透亮呈现 */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0d0e]/55 via-transparent to-[#121415] lg:from-[#0b0d0e]/45 lg:via-transparent lg:to-[#0b0d0e]/88" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-transparent to-[#0c0e0f]/75 lg:block" />
      </motion.div>

      {/* 主布局：桌面端左展陈雕塑 + 右悬浮登录卡；移动端上雕塑视窗 + 下悬浮登录卡 */}
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* 桌面端右上角快捷深浅切换，与左上品牌标水平对齐 */}
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : -10 }}
          transition={{ duration: 0.6, delay: 0.1, ease: EASE_EDITORIAL }}
          className="absolute right-10 top-10 z-20 hidden lg:block xl:right-14 xl:top-12"
        >
          <button
            type="button"
            onClick={toggleTheme}
            data-theme-quick
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className={cx(
              'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3.5 text-xs font-medium text-white/80 backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 hover:border-white/30 hover:bg-black/45 hover:text-white active:scale-[0.97]',
              FOCUS,
            )}
          >
            <Icon name={isDark ? 'sun' : 'moon'} className="h-3.5 w-3.5" />
            <span>{isDark ? '浅色模式' : '深色模式'}</span>
          </button>
        </motion.div>

        {/* 左侧品牌展陈区（宽屏） / 顶部沉浸雕塑视窗（窄屏） */}
        <section className="flex flex-col justify-between px-5 pb-5 pt-5 sm:px-8 lg:px-12 lg:py-10 xl:px-16 xl:py-12">
          {/* 顶部品牌栏 */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : -10 }}
            transition={{ duration: 0.6, delay: 0.08, ease: EASE_EDITORIAL }}
            className="flex items-center justify-between gap-4"
          >
            <a href="/" className={cx('group flex w-fit items-center gap-3 rounded-xl', FOCUS)}>
              <Logo size={38} className="shadow-cta transition-transform duration-200 group-hover:scale-105" />
              <span className="inline-flex flex-col">
                <span className="whitespace-nowrap text-lg font-bold tracking-tight text-white">爱上法考</span>
                <span className="text-[11px] leading-4 text-white/55">与法理同行 · 精准提分</span>
              </span>
            </a>

            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={toggleTheme}
                data-theme-quick
                aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
                className={cx(
                  'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/25 text-white/75 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/40 hover:text-white active:scale-95',
                  FOCUS,
                )}
              >
                <Icon name={isDark ? 'sun' : 'moon'} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleMotion}
                aria-pressed={paused}
                aria-label={paused ? '继续背景动态' : '暂停背景动态'}
                className={cx(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-3 text-xs font-medium text-white/70 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/40 hover:text-white',
                  FOCUS,
                )}
              >
                <Icon name={paused ? 'play' : 'stop'} className="h-3 w-3" filled />
                <span>{paused ? '继续动态' : '静置背景'}</span>
              </button>
            </div>
          </motion.div>

          {/* 移动端雕塑展示呼吸视窗：让出画面中段给动态天平与朱砂砝码 */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : 12 }}
            transition={{ duration: 0.65, delay: 0.16, ease: EASE_EDITORIAL }}
            className="flex min-h-[150px] flex-col justify-end pt-16 sm:min-h-[220px] sm:pt-28 lg:hidden"
          >
            <div className="mb-2.5 flex items-center gap-2.5">
              <span aria-hidden className="block h-0.5 w-7 rounded-full bg-brand" />
              {examDays !== null ? (
                <span className="num inline-flex items-center rounded-full border border-white/15 bg-black/35 px-2.5 py-0.5 text-[11px] font-medium tracking-[0.08em] text-white/85 backdrop-blur-md" data-login-exam-days={examDays}>
                  距全国法考还有 <strong className="mx-0.5 font-semibold text-white">{examDays}</strong> 天
                </span>
              ) : null}
            </div>
            <h2 className="text-2xl font-bold leading-8 tracking-tight text-white">爱上法，爱上法考</h2>
            <p className="mt-1 text-[13px] leading-5 text-white/72">把厚书读薄，在秩序与思辨间从容过关。</p>
          </motion.div>

          {/* 宽屏中段完全留空给动态雕塑，底部克制承载理念与三项保障 */}
          <div className="mt-auto hidden pt-24 lg:block">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : 16 }}
              transition={{ duration: 0.72, delay: 0.14, ease: EASE_EDITORIAL }}
              className="max-w-lg"
            >
              <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
                <motion.span
                  aria-hidden
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: revealed ? 1 : 0 }}
                  transition={{ duration: 0.55, delay: 0.2, ease: EASE_EDITORIAL }}
                  className="h-[2px] w-7 origin-left rounded-full bg-brand"
                />
                <span className="text-xs font-medium tracking-[0.22em] text-white/60">EQUILIBRIUM · 法理与心流</span>
                {examDays !== null ? (
                  <span className="num inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-white/85 backdrop-blur-sm" data-login-exam-days={examDays}>
                    距法考 <strong className="mx-1 font-semibold text-white">{examDays}</strong> 天
                  </span>
                ) : null}
              </div>
              <h2 className="text-[32px] font-bold leading-[1.22] tracking-tight text-white xl:text-[36px]">爱上法，爱上法考</h2>
              <p className="mt-2.5 max-w-md text-[15px] leading-7 text-white/72">把百万字法典读薄，在思辨与秩序间找到从容平衡。每一次专注练习，都向过关更近一步。</p>
            </motion.div>

            <ul className="mt-7 grid max-w-xl grid-cols-3 gap-5 border-t border-white/12 pt-5">
              {PILLARS.map((p, i) => (
                <motion.li
                  key={p.title}
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : 12 }}
                  transition={{ duration: 0.55, delay: 0.24 + i * 0.08, ease: EASE_EDITORIAL }}
                >
                  <div className="flex items-center gap-2 text-white">
                    <Icon name={p.icon} className="h-4 w-4 text-brand" />
                    <span className="text-[13px] font-semibold tracking-tight">{p.title}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-white/55">{p.text}</p>
                </motion.li>
              ))}
            </ul>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{ opacity: revealed ? 1 : 0 }}
              transition={{ duration: 0.5, delay: 0.45 }}
              className="mt-7 flex items-center justify-between gap-4 border-t border-white/10 pt-4"
            >
              <p className="text-xs leading-5 text-white/45">非官方考试系统 · 内容仅供备考学习参考</p>
              <button
                type="button"
                onClick={toggleMotion}
                aria-pressed={paused}
                className={cx(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-[11px] font-medium text-white/65 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-white/[0.12] hover:text-white',
                  FOCUS,
                )}
              >
                <Icon name={paused ? 'play' : 'stop'} className="h-2.5 w-2.5" filled />
                <span>{paused ? '继续背景动态' : '静置背景画面'}</span>
              </button>
            </motion.div>
          </div>
        </section>

        {/* 右侧悬浮登录卡片：浅色呼应左端暖白陶片形成色彩平衡，深色呈现沉静磨砂暗石质感 */}
        <section className="flex flex-1 items-end justify-center px-4 pb-6 pt-2 sm:px-6 lg:items-center lg:px-10 lg:py-10 xl:px-14">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 22, scale: 0.985 }}
            animate={{ opacity: revealed ? 1 : 0, y: revealed ? 0 : 22, scale: revealed ? 1 : 0.985 }}
            transition={{ duration: 0.72, delay: 0.16, ease: EASE_EDITORIAL }}
            className="w-full max-w-[440px] rounded-3xl border border-white/20 bg-surface/95 p-5 text-ink min-[400px]:p-6 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-8 dark:border-white/12 dark:bg-[#17181c]/84 dark:shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]"
          >
            {user === undefined ? (
              <div className="flex flex-col items-center justify-center py-14 text-center" aria-busy="true" aria-label="正在确认登录状态">
                <span className="relative flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping-soft rounded-full bg-brand" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-brand" />
                </span>
                <p className="mt-4 text-sm font-medium text-ink-2">正在进入备考空间……</p>
                <p className="mt-1 text-xs text-ink-4">确认当前账号与同步状态</p>
              </div>
            ) : user ? (
              <div data-login-state="in">
                <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">已经登录了</h1>
                <p className="mt-1 text-sm leading-6 text-ink-3">学习进度、错题本与问答点已就绪，随时继续你的备考节奏。</p>
                <div className="mt-5 flex items-center gap-3.5 rounded-2xl border border-line bg-paper/70 p-4">
                  <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-bold text-brand">
                    {user.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold text-ink">{user.name}</span>
                    <span className="num block truncate text-[13px] text-ink-3">{user.account}</span>
                  </span>
                </div>
                {error ? (
                  <Notice key={error} tone="bad" className="mt-4 animate-shake">
                    {error}
                  </Notice>
                ) : null}
                <div className="mt-6 flex flex-col gap-3">
                  <a href={nextUrl()} className={buttonClass('primary', 'lg', 'w-full')} data-login-continue>
                    进入备考空间
                    <Icon name="arrowRight" className="h-4 w-4" />
                  </a>
                  <Button variant="secondary" size="lg" className="w-full" disabled={busy !== ''} data-login-signout onClick={() => void signOut()}>
                    {busy === 'logout' ? '正在安全退出……' : '切换其他账号'}
                  </Button>
                </div>
              </div>
            ) : (
              <div data-login-state="out">
                <div>
                  <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">{mode === 'login' ? '回到备考空间' : '开启法考之旅'}</h1>
                  <p className="mt-1 text-sm leading-6 text-ink-3">{mode === 'login' ? '登录账号，接续你的考点进度、错题与笔记。' : '创建专属备考账号，注册即赠初始 AI 问答点。'}</p>
                </div>

                <Tabs
                  label="登录还是注册"
                  className="mt-6"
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

                <form className="mt-5 space-y-4" onSubmit={(e) => void submit(e)} noValidate data-auth-form={mode}>
                  <label className="block">
                    <span className="text-sm font-medium text-ink">手机号或邮箱</span>
                    <input
                      name="account"
                      autoComplete="username"
                      inputMode="email"
                      autoFocus
                      value={account}
                      onChange={(e) => {
                        setAccount(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="输入 11 位手机号或常用邮箱"
                      aria-invalid={accountOdd || undefined}
                      className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')}
                    />
                    {accountOdd ? <span className="mt-1 block text-xs leading-5 text-warn-ink">请核对手机号或邮箱格式。</span> : null}
                  </label>

                  <label className="block">
                    <span className="text-sm font-medium text-ink">密码</span>
                    <span className="relative mt-1.5 block">
                      <input
                        name="password"
                        type={show ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        placeholder={mode === 'login' ? '输入登录密码' : '设置 8 位以上字母与数字组合'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError('');
                        }}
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
                    {mode === 'register' ? <span className={cx('mt-1 block text-xs leading-5', passwordOdd ? 'text-warn-ink' : 'text-ink-3')}>至少 8 位，需同时包含字母与数字。</span> : null}
                  </label>

                  <AnimatePresence initial={false}>
                    {mode === 'register' ? (
                      <motion.div
                        key="nickname-field"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
                        className="overflow-hidden"
                      >
                        <label className="block pt-0.5">
                          <span className="text-sm font-medium text-ink">
                            昵称 <span className="font-normal text-ink-3">（选填）</span>
                          </span>
                          <input name="name" autoComplete="nickname" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="希望我们如何称呼你" className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')} />
                        </label>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  {error ? (
                    <Notice key={error} tone="bad" className="animate-shake">
                      {error}
                    </Notice>
                  ) : null}

                  <Button type="submit" size="xl" className="w-full" disabled={busy !== '' || !account.trim() || !password || passwordOdd} data-auth-submit>
                    {busy !== '' ? <Icon name="refresh" className="h-4 w-4 animate-spin" /> : null}
                    {busy === 'auth' ? '正在验证身份……' : busy === 'sync' ? '正在同步学习记录……' : mode === 'login' ? '进入空间' : '创建账号并开启'}
                  </Button>
                </form>

                <p className="mt-4 text-xs leading-5 text-ink-3">
                  {mode === 'register' ? '免验证码直接注册，暂不支持找回密码，请牢记；注册后自动同步学习记录并获赠初始问答点。' : '暂不支持找回密码，请妥善保管；登录后将自动同步你的多端学习记录。'}
                </p>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4 text-sm text-ink-3">
                  <span>
                    {mode === 'login' ? '初次使用爱上法考？' : '已有备考账号？'}
                    <button
                      type="button"
                      data-auth-switch
                      onClick={() => {
                        setMode(mode === 'login' ? 'register' : 'login');
                        setError('');
                      }}
                      className="ml-1 cursor-pointer rounded font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    >
                      {mode === 'login' ? '立即注册' : '直接登录'}
                    </button>
                  </span>
                </div>
              </div>
            )}
          </motion.div>
        </section>

        <p className="px-5 pb-6 text-center text-[11px] leading-5 text-white/40 lg:hidden">非官方考试系统 · 内容仅供备考学习参考</p>
      </div>
    </main>
  );
}
