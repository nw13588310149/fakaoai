'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dropOthersData, fetchMe, login, register, setAccountFlag, signOut as signOutAccount, syncNow } from '@/lib/account';
import type { Account } from '@/lib/account';
import { Button, buttonClass, cx, FOCUS, Icon, inputClass, Logo, Notice, Tabs } from './ui';
import type { IconName } from './ui';

type Mode = 'login' | 'register';

/* 登录后回到哪：地址里的 next 只认站内的页面（#/ 开头），别的一律回首页 */
function nextUrl(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  return /^#\/[\w\-/%.]*$/.test(next) ? `/${next}` : '/';
}

/* 手机号或邮箱写得像不像（只是提前提醒，算不算数由服务器定） */
const looksLikeAccount = (text: string): boolean => /^1\d{10}$/.test(text.trim()) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

const PILLARS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'refresh', title: '换设备接着练', text: '进度、错题与笔记多端同步' },
  { icon: 'shield', title: '云端安心防丢', text: '清理浏览器记录也不会丢失' },
  { icon: 'layers', title: '数据无损合并', text: '自动保留学得更多的那份进度' },
];

/**
 * 沉浸式登录页（/login）：以《平衡之诗》无声循环动态雕塑为全屏视觉基底。
 * 构图契合视频留白：左侧上方留给品牌、中段完整让位给动态天平雕塑与投影、左下克制呈现「爱上法，爱上法考」理念与三项同步保障；
 * 右侧 55% 纯静深炭灰负空间承托悬浮登录卡片（浅色呼应左端暖白陶片，深色融入夜色暗石玻璃），移动端则以顶部视窗展现雕塑并在下方浮起表单卡片。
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
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'register') setMode('register');
    let alive = true;
    void fetchMe().then((r) => {
      if (alive) setUser(r.ok ? r.data.user : null);
    });
    return () => {
      alive = false;
    };
  }, []);

  /* 严格静音，并遵循系统的「减少动态效果」偏好 */
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.volume = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      v.pause();
      setPaused(true);
      return;
    }
    void v.play().catch(() => {
      /* 浏览器拦截自动播放时保持静态首帧封面即可 */
    });
  }, []);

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

  return (
    <main className="relative min-h-dvh overflow-x-hidden bg-[#121415] text-white" data-login-page>
      {/* 全屏沉浸式无声动态雕塑背景层：宽屏全视口铺满，窄屏顶部黄金比例展陈确保圆片与朱砂砝码完整可见 */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[330px] overflow-hidden bg-[#121415] sm:h-[370px] lg:inset-0 lg:h-full">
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
      </div>

      {/* 主布局：桌面端左展陈雕塑 + 右悬浮登录卡；移动端上雕塑视窗 + 下悬浮登录卡 */}
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* 左侧品牌展陈区（宽屏） / 顶部沉浸雕塑视窗（窄屏） */}
        <section className="flex flex-col justify-between px-5 pb-5 pt-5 sm:px-8 lg:px-12 lg:py-10 xl:px-16 xl:py-12">
          {/* 顶部品牌栏 */}
          <div className="flex items-center justify-between gap-4">
            <a href="/" className={cx('group flex w-fit items-center gap-3 rounded-xl', FOCUS)}>
              <Logo size={38} className="shadow-cta transition-transform duration-200 group-hover:scale-105" />
              <span className="inline-flex flex-col">
                <span className="whitespace-nowrap text-lg font-bold tracking-tight text-white">爱上法考</span>
                <span className="text-[11px] leading-4 text-white/55">AI 驱动的法考刷题与提分工具</span>
              </span>
            </a>

            <button
              type="button"
              onClick={toggleMotion}
              aria-pressed={paused}
              aria-label={paused ? '继续背景动态' : '暂停背景动态'}
              className={cx(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-3 text-xs font-medium text-white/70 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/40 hover:text-white lg:hidden',
                FOCUS,
              )}
            >
              <Icon name={paused ? 'play' : 'stop'} className="h-3 w-3" filled />
              <span>{paused ? '播放' : '静音动态'}</span>
            </button>
          </div>

          {/* 移动端雕塑展示呼吸视窗：让出画面中段给动态天平与朱砂砝码 */}
          <div className="flex min-h-[210px] flex-col justify-end pt-32 sm:min-h-[240px] lg:hidden">
            <span aria-hidden className="mb-2.5 block h-0.5 w-7 rounded-full bg-brand" />
            <h2 className="text-2xl font-bold leading-8 tracking-tight text-white">爱上法，爱上法考</h2>
            <p className="mt-1 text-[13px] leading-5 text-white/70">在理性与秩序中找到平衡，把时间花在真正重要的考点上。</p>
          </div>

          {/* 宽屏中段完全留空给动态雕塑，底部克制承载理念与三项保障 */}
          <div className="mt-auto hidden pt-24 lg:block">
            <div className="max-w-lg animate-rise">
              <div className="mb-3.5 flex items-center gap-2.5">
                <span aria-hidden className="h-[2px] w-7 rounded-full bg-brand" />
                <span className="text-xs font-medium tracking-[0.22em] text-white/60">EQUILIBRIUM · 秩序与平衡</span>
              </div>
              <h2 className="text-[32px] font-bold leading-[1.22] tracking-tight text-white xl:text-[36px]">爱上法，爱上法考</h2>
              <p className="mt-2.5 max-w-md text-[15px] leading-7 text-white/70">把时间花在真正重要的考点上。登录后即可同步全部学习进度、错题本、收藏与个人笔记。</p>
            </div>

            <ul className="mt-7 grid max-w-xl grid-cols-3 gap-5 border-t border-white/12 pt-5">
              {PILLARS.map((p, i) => (
                <li key={p.title} className="animate-rise" style={{ animationDelay: `${90 + i * 70}ms` }}>
                  <div className="flex items-center gap-2 text-white">
                    <Icon name={p.icon} className="h-4 w-4 text-brand" />
                    <span className="text-[13px] font-semibold tracking-tight">{p.title}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-white/55">{p.text}</p>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex items-center justify-between gap-4 border-t border-white/10 pt-4">
              <p className="text-xs leading-5 text-white/45">这不是官方考试系统，内容不构成法律意见。</p>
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
                <span>{paused ? '继续背景动态' : '暂停背景动态'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* 右侧悬浮登录卡片：浅色呼应左端暖白陶片形成色彩平衡，深色呈现沉静磨砂暗石质感 */}
        <section className="flex flex-1 items-end justify-center px-4 pb-6 pt-2 sm:px-6 lg:items-center lg:px-10 lg:py-10 xl:px-14">
          <div className="w-full max-w-[440px] animate-sheet rounded-3xl border border-white/20 bg-surface/95 p-6 text-ink shadow-[0_24px_80px_-16px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-8 lg:animate-rise dark:border-white/12 dark:bg-[#17181c]/84 dark:shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]">
            {user === undefined ? (
              <div className="space-y-4 py-4" aria-busy="true" aria-label="正在确认登录状态">
                <div className="skeleton h-9 w-40 animate-shimmer rounded-lg" />
                <div className="skeleton h-11 animate-shimmer rounded-xl" />
                <div className="skeleton h-11 animate-shimmer rounded-xl" />
                <div className="skeleton h-12 animate-shimmer rounded-xl" />
              </div>
            ) : user ? (
              <div data-login-state="in">
                <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">已经登录了</h1>
                <p className="mt-1 text-sm leading-6 text-ink-3">你的学习进度和错题会随账号自动同步。</p>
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
                    进入应用
                    <Icon name="arrowRight" className="h-4 w-4" />
                  </a>
                  <Button variant="secondary" size="lg" className="w-full" disabled={busy !== ''} data-login-signout onClick={() => void signOut()}>
                    {busy === 'logout' ? '正在退出……' : '退出，换个账号'}
                  </Button>
                </div>
              </div>
            ) : (
              <div data-login-state="out">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h1 className="text-[26px] font-bold leading-9 tracking-tight text-ink">{mode === 'login' ? '欢迎回来' : '开启备考账号'}</h1>
                    <p className="mt-1 text-sm leading-6 text-ink-3">{mode === 'login' ? '用注册时的手机号或邮箱登录。' : '用手机号或邮箱注册，注册完即刻同步。'}</p>
                  </div>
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
                      onChange={(e) => setAccount(e.target.value)}
                      placeholder="11 位手机号，或者邮箱"
                      aria-invalid={accountOdd || undefined}
                      className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')}
                    />
                    {accountOdd ? <span className="mt-1 block text-xs leading-5 text-warn-ink">看着不像手机号或邮箱，检查一下。</span> : null}
                  </label>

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

                  <AnimatePresence initial={false}>
                    {mode === 'register' ? (
                      <motion.div
                        key="nickname-field"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <label className="block pt-0.5">
                          <span className="text-sm font-medium text-ink">
                            昵称 <span className="font-normal text-ink-3">（选填）</span>
                          </span>
                          <input name="name" autoComplete="nickname" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="不填会给你起一个" className={cx(inputClass, 'mt-1.5 h-12 py-0 text-base')} />
                        </label>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  {error ? (
                    <Notice key={error} tone="bad" className="animate-shake">
                      {error}
                    </Notice>
                  ) : null}

                  <Button type="submit" size="xl" className="w-full" disabled={busy !== '' || !account.trim() || !password} data-auth-submit>
                    {busy !== '' ? <Icon name="refresh" className="h-4 w-4 animate-spin" /> : null}
                    {busy === 'auth' ? '请稍等……' : busy === 'sync' ? '正在同步数据……' : mode === 'login' ? '登录' : '注册并登录'}
                  </Button>
                </form>

                <p className="mt-4 text-xs leading-5 text-ink-3">
                  {mode === 'register' ? '现在不发短信和邮件验证码，也还不能找回密码，请记好密码。注册后即可同步学习进度并获赠初始问答点。' : '现在还不能找回密码。登录后会自动同步你在各台设备上的学习记录。'}
                </p>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4 text-sm text-ink-3">
                  <span>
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
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        <p className="px-5 pb-6 text-center text-[11px] leading-5 text-white/40 lg:hidden">这不是官方考试系统，内容不构成法律意见。</p>
      </div>
    </main>
  );
}
