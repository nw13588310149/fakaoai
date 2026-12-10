'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ContentDeck } from '@fakao/content';
import type { ExamRecord } from '@/lib/exam';
import type { FavEntry } from '@/lib/favorites';
import { journey } from '@/lib/journey';
import { DAY, totals } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { NOTE_TEXT_MAX } from '@/lib/notes';
import type { LawFav, Note } from '@/lib/notes';
import { BADGES, levelOf, recentDays, streakOf } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DAILY_GOALS, SESSION_SIZES } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { trail } from '@/lib/record';
import type { TrailDay } from '@/lib/record';
import { formatRoute } from '@/lib/route';
import type { MeSection } from '@/lib/route';
import { studyText, totalMs } from '@/lib/time-log';
import type { TimeLog } from '@/lib/time-log';
import { agoText, daySeries, percent, planStages, studyPlan } from '@/lib/today';
import type { Me as AccountState } from '@/lib/account';
import { AccountRow, FeedbackPane, SecurityBlock } from './account';
import type { SyncInfo } from './account';
import { BarChart, Heatmap, TrendChart } from './charts';
import { BadgeMedal } from './fx';
import { OptionAnalysis, OptionList, Stem } from './question';
import { loadTutorStatus } from './tutor';
import type { TutorStatus } from './tutor';
import { BackLink, Badge, Button, buttonClass, Card, cx, Dialog, Empty, FOCUS, Icon, IconButton, inputClass, ListRow, Logo, Notice, Page, ProgressBar, Segmented, Stat, Tabs, ThemeToggle, Toggle, Wordmark } from './ui';
import type { IconName } from './ui';

interface MeProps {
  /** 正在看哪个二级页；没有就是「我的」首页（电脑上右边默认显示学习记录） */
  section: MeSection | undefined;
  deck: ContentDeck | null;
  index: DeckIndex | null;
  saved: Saved | null;
  settings: Settings;
  /** 服务端统一维护的法考日期与倒计时 */
  examDate: string | null;
  examDays: number | null;
  profile: Profile;
  now: number;
  preview: boolean;
  /** 演示状态下不读写本地数据，备份和恢复都关掉 */
  demo: boolean;
  favs: FavEntry[];
  /** 学习时长、考试记录（所有题库的）、这份题库的笔记、收藏的法条 */
  timeLog: TimeLog;
  exams: ExamRecord[];
  notes: Note[];
  lawFavs: LawFav[];
  /** 改一条笔记；内容是空的就是删掉 */
  onNote: (questionId: string, text: string) => void;
  /** 收藏或取消收藏一条法条 */
  onLawFav: (entry: Omit<LawFav, 'id' | 'at'>) => void;
  /** 账号：undefined 还在问服务器；user 是 null 就是没登录 */
  account: AccountState | undefined;
  sync: SyncInfo;
  /** 登录、注册、改资料以后，把新的账号状态交回去 */
  onAccount: (me: AccountState) => void;
  onSyncNow: () => void;
  /** 退出登录（先同步再退，退完回登录页） */
  onSignOut: () => void;
  /** 账号注销以后 */
  onLoggedOut: () => void;
  onSettings: (next: Settings) => void;
  onReset: () => void;
  onFastForward: () => void;
  onExport: () => void;
  /** 读备份文件并写回这台设备。返回给用户看的一句话；成功以后页面会重新加载 */
  onImport: (file: File) => Promise<string>;
  /** 重做一道题 */
  onPractice: (kpId: string, questionId?: string) => void;
  /** 把收藏的题连着重做一遍 */
  onFavReview: (questionIds: string[]) => void;
  /** 取消收藏 */
  onFav: (questionId: string) => void;
}

const MENU: { id: MeSection; title: string; icon: IconName }[] = [
  { id: 'record', title: '学习记录', icon: 'chart' },
  { id: 'plan', title: '学习计划', icon: 'calendarCheck' },
  { id: 'favorites', title: '我的收藏', icon: 'star' },
  { id: 'badges', title: '成就', icon: 'award' },
  { id: 'settings', title: '设置', icon: 'settings' },
  { id: 'feedback', title: '帮助与反馈', icon: 'message' },
  { id: 'about', title: '关于', icon: 'info' },
];

const GOAL_HINT = ['轻松', '标准', '冲刺'];
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const FAV_BATCH = 20;
/* 页面上显示的版本号，和 apps/web/package.json 的前两段保持一致 */
const VERSION = '1.2';

/** 二级页里的一块：标题、说明、内容 */
function Block({ title, sub, aside, children, ...rest }: { title: string; sub?: string; aside?: ReactNode; children: ReactNode } & Record<`data-${string}`, unknown>) {
  return (
    <Card {...rest}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-6 text-ink">{title}</h2>
          {sub ? <p className="mt-0.5 text-[13px] leading-5 text-ink-3">{sub}</p> : null}
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

/** 一项设置的标签 */
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[15px] font-medium leading-6 text-ink">{label}</p>
      {hint ? <p className="mb-2.5 text-xs leading-5 text-ink-3">{hint}</p> : <div className="mb-2.5" />}
      {children}
    </div>
  );
}

/**
 * 我的。手机上：首页是个人卡片加一列菜单，点进去是二级页；电脑上：左边卡片和菜单，右边是选中的那一页。
 * 计划、记录、收藏、设置都在这里，不占一级导航。
 */
export function Me(props: MeProps) {
  const { section, deck, saved, settings, examDays, profile, now, favs, account, sync, onAccount, onSyncNow } = props;
  const user = account?.user ?? null;
  const level = levelOf(profile.xp);
  const streak = streakOf(profile.days, now);
  const exam = examDays;
  const got = BADGES.filter((b) => profile.badges[b.id]).length;
  const shown: MeSection = section ?? 'record';
  const subOf: Record<MeSection, string> = {
    record: '做题、正确率、掌握进度',
    plan: exam !== null && exam >= 0 ? `距法考还有 ${exam} 天` : '查看这一轮的学习节奏',
    favorites: favs.length ? `${favs.length} 道题` : '答题时点星标收藏',
    badges: `拿到 ${got} / ${BADGES.length}`,
    settings: user ? '账号与安全、目标、外观、备份' : '目标、外观、数据备份',
    feedback: '常见问题、提意见',
    about: `版本 ${VERSION}`,
  };

  return (
    <Page wide>
      <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className={cx('space-y-4', section ? 'hidden lg:block' : '')}>
          <h1 className="text-2xl font-bold leading-9 tracking-tight text-ink lg:text-[28px]">我的</h1>
          <Card data-profile>
            <div className="flex items-center gap-4">
              <span aria-hidden className={cx('flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-bold', user ? 'bg-brand-soft text-brand' : 'bg-sunken text-ink-3')}>
                {user ? user.name.slice(0, 1) : <Icon name="user" className="h-7 w-7" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold leading-7 text-ink" data-level={level.level} data-user-name={user?.name ?? ''}>
                  {user ? user.name : level.title}
                </p>
                <p className="num truncate text-[13px] leading-5 text-ink-3">
                  {user ? `${level.title} · ` : ''}连续学习 <span data-streak={streak.count}>{streak.count}</span> 天{exam !== null && exam >= 0 ? ` · 距法考 ${exam} 天` : ''}
                </p>
              </div>
              <Badge tone="gold">Lv.{level.level}</Badge>
            </div>
            <ProgressBar done={Math.round(level.progress * 1000)} total={1000} tone="gold" className="mt-4" label="这一级的进度" />
            <p className="num mt-1.5 flex justify-between text-xs text-ink-3" data-xp={profile.xp}>
              <span>经验 {profile.xp}</span>
              <span>再拿 {Math.max(0, level.next - profile.xp)} 升到 Lv.{level.level + 1}</span>
            </p>
            <AccountRow me={account} sync={sync} now={now} onSync={onSyncNow} />
            {account?.user ? (
              <a href={formatRoute({ name: 'plans' })} data-me-points={account.user.points} className={cx('mt-3 flex items-center gap-2 rounded-xl bg-brand-soft px-3 py-2.5 text-[13px] text-brand-ink', FOCUS)}>
                <Icon name="sparkle" className="h-4 w-4 shrink-0" />
                <span className="num min-w-0 flex-1 truncate">问答点 {account.user.points}</span>
                <span className="font-semibold">套餐与购买</span>
              </a>
            ) : null}
          </Card>

          <nav aria-label="我的" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {MENU.map((m) => (
              <ListRow key={m.id} href={formatRoute({ name: 'me', section: m.id })} icon={m.icon} title={m.title} sub={subOf[m.id]} active={shown === m.id} data-me-menu={m.id} />
            ))}
          </nav>

          {deck && saved ? (
            <p className="px-1 text-xs leading-5 text-ink-4">
              正在练：{deck.title}（第 {saved.round.round} 轮）
            </p>
          ) : null}
        </div>

        <div className={cx('min-w-0', section ? '' : 'hidden lg:block')} data-me-section={shown}>
          <BackLink href={formatRoute({ name: 'me' })} className="lg:hidden">
            我的
          </BackLink>
          <h2 className="mb-4 text-2xl font-bold leading-9 tracking-tight text-ink lg:mb-5 lg:text-[28px]">{MENU.find((m) => m.id === shown)?.title}</h2>
          <div key={shown} className="animate-rise space-y-4">
            {shown === 'record' ? <RecordPane {...props} /> : null}
            {shown === 'plan' ? <PlanPane {...props} /> : null}
            {shown === 'favorites' ? <FavPane {...props} /> : null}
            {shown === 'badges' ? <BadgePane profile={profile} /> : null}
            {shown === 'settings' ? <SettingsPane {...props} /> : null}
            {shown === 'feedback' ? <FeedbackPane page={`#/me/${shown}`} /> : null}
            {shown === 'about' ? <About /> : null}
          </div>
        </div>
      </div>
    </Page>
  );
}

/* ---------- 学习记录 ---------- */

function RecordPane({ deck, saved, profile, now, timeLog, exams }: MeProps) {
  const [tab, setTab] = useState<'overview' | 'trail' | 'exams'>('overview');
  const stages = useMemo(() => (deck ? journey(deck, saved?.round ?? null, now) : []), [deck, saved, now]);
  const sum = saved ? totals(saved.round) : { total: deck?.kps.length ?? 0, done: 0, left: deck?.kps.length ?? 0 };
  const week = daySeries(profile.days, now, 7);
  const fortnight = daySeries(profile.days, now, 14);
  const month = daySeries(profile.days, now, 35);
  const activeDays = Object.values(profile.days).filter((d) => d.answered > 0).length;
  const weekTotal = week.reduce((n, d) => n + d.answered, 0);
  const tabs = (
    <Tabs
      label="学习记录看哪一部分"
      value={tab}
      onChange={setTab}
      tabs={[
        { id: 'overview', label: '概览' },
        { id: 'trail', label: '学习轨迹' },
        { id: 'exams', label: `考试记录${exams.length ? ` ${exams.length}` : ''}` },
      ]}
    />
  );

  if (tab !== 'overview') {
    return (
      <>
        {tabs}
        {tab === 'trail' ? <TrailList days={trail(profile, timeLog, exams, now, 30)} now={now} /> : <ExamList exams={exams} />}
      </>
    );
  }

  return (
    <>
      {tabs}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-record-stats>
        <Stat label="坚持学习" value={activeDays} unit="天" />
        <Stat label="累计做题" value={profile.totals.answered} unit="题" />
        <Stat label="正确率（不含蒙对）" value={profile.totals.answered ? `${percent(profile.totals.correct, profile.totals.answered)}%` : '—'} tone={profile.totals.answered ? 'ok' : 'ink'} />
        <Stat label="已掌握考点" value={`${sum.done}/${sum.total}`} unit="个" />
      </div>

      <Block title="学习时长" sub="只算你开着页面、正在操作的时间，走开不计" data-record-time>
        <dl className="grid grid-cols-3 gap-3">
          {[
            { label: '今天', ms: totalMs(timeLog, now, 1) },
            { label: '近 7 天', ms: totalMs(timeLog, now, 7) },
            { label: '累计', ms: totalMs(timeLog, now) },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-sunken/60 px-3 py-2.5">
              <dt className="text-xs text-ink-3">{item.label}</dt>
              <dd className="num mt-0.5 text-[15px] font-bold leading-6 text-ink sm:text-lg">{studyText(item.ms)}</dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block title="近 7 天学习" sub={weekTotal ? `这 7 天一共做了 ${weekTotal} 道题` : '这 7 天还没有做题'}>
        <BarChart data={week} unit="题" />
      </Block>

      <Block title="正确率走势" sub="近 14 天，每天确定地答对的比例">
        <TrendChart data={fortnight} />
      </Block>

      {stages.length ? (
        <Block title={deck?.kps.some((k) => k.group) ? '各科掌握度' : '各档掌握度'} sub={deck?.title}>
          <ul className="space-y-3.5" data-subject-mastery>
            {stages.map((s) => (
              <li key={s.title}>
                <a href={formatRoute({ name: 'kps', group: s.title })} className={cx('group flex items-center gap-3 rounded-lg', FOCUS)}>
                  <span className="w-24 shrink-0 truncate text-sm text-ink group-hover:text-brand-ink sm:w-32">{s.title}</span>
                  <ProgressBar done={s.done} total={s.total} tone={s.total > 0 && s.done >= s.total ? 'ok' : 'brand'} thick />
                  <span className="num w-10 shrink-0 text-right text-[13px] font-semibold text-ink">{percent(s.done, s.total)}%</span>
                  <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                </a>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}

      <Block title="学习日历" sub="最近五周，那天做得越多颜色越深">
        <Heatmap data={month} />
      </Block>
    </>
  );
}

const dayLabel = (date: number, now: number): string => {
  const d = new Date(date);
  const text = `${d.getMonth() + 1} 月 ${d.getDate()} 日 周${WEEK[d.getDay()]}`;
  return new Date(now).toDateString() === d.toDateString() ? `今天 · ${text}` : text;
};

/** 学习轨迹：最近 30 天里有记录的日子，每天做了什么 */
function TrailList({ days, now }: { days: TrailDay[]; now: number }) {
  if (!days.length) {
    return (
      <Empty title="还没有学习轨迹" icon="chart">
        做过题以后，每天学了什么会记在这里（最近 30 天）。
      </Empty>
    );
  }
  return (
    <Card>
      <ol className="relative ml-1.5 space-y-5 border-l border-line pl-5" data-trail={days.length}>
        {days.map((d) => {
          const parts = [
            d.answered ? `做了 ${d.answered} 题，确定答对 ${d.correct} 题` : '',
            d.mastered ? `掌握 ${d.mastered} 个考点` : '',
            d.ms ? `学了 ${studyText(d.ms)}` : '',
            d.xp ? `+${d.xp} 经验` : '',
            ...d.exams.map((e) => `模拟考试 ${e.score}/${e.full} 分`),
          ].filter(Boolean);
          return (
            <li key={d.key} className="relative">
              <span aria-hidden className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-surface" />
              <p className="text-sm font-semibold leading-6 text-ink">{dayLabel(d.date, now)}</p>
              <p className="num mt-0.5 text-[13px] leading-6 text-ink-2">{parts.join(' · ')}</p>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** 考试记录：所有题库的模拟考试，新的在前；逐题回看要到「模拟考试」里 */
function ExamList({ exams }: { exams: ExamRecord[] }) {
  if (!exams.length) {
    return (
      <Empty
        title="还没有考过"
        icon="clipboard"
        action={
          <a href={formatRoute({ name: 'exam' })} className={buttonClass('primary', 'md')}>
            去模拟考试
          </a>
        }
      >
        限时做一套，交卷前不看答案，考完的成绩记在这里。
      </Empty>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-exam-records={exams.length}>
        {exams.map((r) => {
          const d = new Date(r.at);
          return (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ink">{r.deckTitle || '模拟考试'}</span>
                <span className="num block text-xs text-ink-3">
                  {d.getMonth() + 1} 月 {d.getDate()} 日 · {r.count} 题 · 答对 {r.right} 题
                </span>
              </span>
              <span className="num shrink-0 text-right">
                <span className="block text-base font-bold text-ink">
                  {r.score}
                  <span className="text-xs font-normal text-ink-3"> / {r.full} 分</span>
                </span>
                <span className={cx('block text-xs font-semibold', percent(r.score, r.full) >= 60 ? 'text-ok-ink' : 'text-bad-ink')}>得分率 {percent(r.score, r.full)}%</span>
              </span>
            </li>
          );
        })}
      </ul>
      <a href={formatRoute({ name: 'exam' })} className={buttonClass('secondary', 'md')}>
        去模拟考试（可以逐题回看）
      </a>
    </>
  );
}

/* ---------- 学习计划 ---------- */

function PlanPane({ deck, saved, settings, examDate, examDays, profile, now, onSettings }: MeProps) {
  const exam = examDays;
  const sum = saved ? totals(saved.round) : { total: deck?.kps.length ?? 0, done: 0, left: deck?.kps.length ?? 0 };
  const plan = studyPlan(sum.left, exam, profile.days, now);
  const stages = planStages(saved?.round ?? null, deck?.kps.length ?? 0);
  const week = recentDays(profile.days, now, 7);
  const studied = week.filter((d) => d.stat?.answered).length;
  const hit = week.filter((d) => (d.stat?.xp ?? 0) >= settings.dailyGoal).length;
  const finish = plan.daysNeeded ? new Date(now + plan.daysNeeded * DAY) : null;

  const verdict: { tone: 'ok' | 'warn' | 'info'; title: string; text: string } =
    plan.status === 'done'
      ? { tone: 'ok', title: '这一轮的考点都掌握了', text: '接下来按时做抽查，或者开始下一轮，把错过的再过一遍。' }
      : plan.status === 'noDate'
        ? { tone: 'info', title: '新一年度考试日期暂未公布', text: '司法部发布年度公告后，这里会自动换成新的倒计时。' }
        : plan.status === 'noPace'
          ? { tone: 'info', title: `每天至少掌握 ${plan.perDay} 个考点`, text: '最近 7 天还没有掌握过考点，学几天以后这里会告诉你赶不赶得上。' }
          : plan.status === 'onTrack'
            ? { tone: 'ok', title: '按现在的节奏赶得上', text: `最近 7 天平均每天掌握 ${plan.pace} 个，照这样还要 ${plan.daysNeeded} 天，考前能清完这一轮。` }
            : { tone: 'warn', title: '按现在的节奏赶不上', text: `最近 7 天平均每天掌握 ${plan.pace} 个，照这样还要 ${plan.daysNeeded} 天。要赶在考前，每天至少掌握 ${plan.perDay} 个。` };

  return (
    <>
      <Block
        title={deck ? `这一轮：${deck.title}` : '这一轮'}
        sub="三步走完算一轮，数字来自你自己的做题记录"
        aside={
          exam !== null && exam >= 0 ? (
            <span className="num shrink-0 text-right text-[13px] leading-5 text-ink-3" data-plan-exam={exam}>
              距考试
              <strong className="block text-2xl font-bold leading-7 text-brand-ink">{exam} 天</strong>
            </span>
          ) : undefined
        }
        data-plan
      >
        <ol className="grid gap-3 sm:grid-cols-3" data-plan-stages>
          {stages.map((s, i) => (
            <li key={s.id} data-stage-state={s.state} className={cx('relative rounded-xl border p-4', s.state === 'doing' ? 'border-brand bg-brand-soft/60' : 'border-line bg-surface')}>
              <div className="flex items-center gap-2">
                <span className={cx('num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold', s.state === 'done' ? 'bg-ok text-white' : s.state === 'doing' ? 'bg-brand text-brand-fg' : 'bg-sunken text-ink-4')}>
                  {s.state === 'done' ? <Icon name="check" className="h-4 w-4" /> : i + 1}
                </span>
                <span className="text-[15px] font-semibold text-ink">{s.title}</span>
                <span className={cx('ml-auto text-xs font-medium', s.state === 'done' ? 'text-ok-ink' : s.state === 'doing' ? 'text-brand-ink' : 'text-ink-4')}>{s.state === 'done' ? '已完成' : s.state === 'doing' ? '进行中' : '还没开始'}</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-ink-3">{s.detail}</p>
              <ProgressBar done={s.done} total={s.total} tone={s.state === 'done' ? 'ok' : 'brand'} className="mt-3" />
              <p className="num mt-1.5 text-xs text-ink-3">
                {s.done} / {s.total} 个考点
              </p>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="赶不赶得上" sub="按最近 7 天的节奏算，只是算术，不是承诺" data-plan-pace={plan.status}>
        <div className="grid grid-cols-3 gap-3">
          <Stat label="还没掌握" value={plan.left} unit="个" />
          <Stat label="最近每天掌握" value={plan.pace} unit="个" />
          <Stat label={plan.perDay !== null ? '每天至少要' : '照这样还要'} value={plan.perDay !== null ? plan.perDay : (plan.daysNeeded ?? '—')} unit={plan.perDay !== null ? '个' : plan.daysNeeded !== null ? '天' : undefined} tone={plan.status === 'behind' ? 'warn' : 'ink'} />
        </div>
        <Notice tone={verdict.tone} title={verdict.title} className="mt-3">
          {verdict.text}
          {finish && plan.status !== 'done' ? ` 预计 ${finish.getMonth() + 1} 月 ${finish.getDate()} 日前后清完。` : ''}
        </Notice>
      </Block>

      <Block title="这 7 天" sub={`学了 ${studied} 天，${hit} 天达到每日目标`} data-plan-week>
        <div className="flex justify-between gap-1">
          {week.map((d) => {
            const reached = (d.stat?.xp ?? 0) >= settings.dailyGoal;
            const said = `${d.today ? '今天' : `周${WEEK[d.weekday]}`}，${reached ? '达到每日目标' : d.stat?.answered ? '学过但没达标' : '没有学习'}，${d.stat?.answered ?? 0} 道题，经验 ${d.stat?.xp ?? 0}`;
            return (
              <span key={d.key} role="img" aria-label={said} className="flex flex-1 flex-col items-center gap-1.5" title={said}>
                <span aria-hidden className={cx('num flex h-9 w-9 items-center justify-center rounded-full text-xs font-medium', reached ? 'bg-ok text-white' : d.stat?.answered ? 'bg-ok-soft text-ok-ink' : 'bg-sunken text-ink-4', d.today ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : '')}>
                  {reached ? <Icon name="check" className="h-4 w-4" /> : d.date}
                </span>
                <span className={cx('text-[11px]', d.today ? 'font-semibold text-brand-ink' : 'text-ink-4')}>{d.today ? '今天' : `周${WEEK[d.weekday]}`}</span>
              </span>
            );
          })}
        </div>
        <p className="mt-3 text-xs leading-5 text-ink-4">绿色实心 = 达到每日目标，浅绿 = 学过但没达标。</p>
      </Block>

      <Block title="调整计划">
        <div className="space-y-5">
          <Field label="统一法考日期" hint="全国统一，以司法部年度公告为准，公告一出这里会自动更新，不用自己填。">
            <div className="flex items-center gap-2.5 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm text-ink sm:max-w-md" data-server-exam-date={examDate ?? ''}>
              <Icon name="calendarCheck" className="h-4 w-4 text-brand" />
              <span className="num font-semibold">{examDate ?? '暂未公布'}</span>
              {exam !== null && exam >= 0 ? <span className="num ml-auto text-xs font-medium text-brand-ink">还有 {exam} 天</span> : null}
            </div>
          </Field>
          <Field label="每日目标" hint="每天想拿多少经验。答对一题 10，掌握一个考点再加 20。">
            <Segmented label="每日目标" value={settings.dailyGoal} options={DAILY_GOALS.map((g, i) => ({ value: g, label: `${g}`, hint: GOAL_HINT[i] }))} onChange={(dailyGoal) => onSettings({ ...settings, dailyGoal })} />
          </Field>
          <Field label="一组做几道题" hint="做满就结算一次。时间碎就选少一点。">
            <Segmented label="一组做几道题" value={settings.sessionSize} options={SESSION_SIZES.map((s) => ({ value: s, label: `${s} 道` }))} onChange={(sessionSize) => onSettings({ ...settings, sessionSize })} />
          </Field>
        </div>
      </Block>
    </>
  );
}

/* ---------- 我的收藏 ---------- */

function FavPane(props: MeProps) {
  const { index, favs, notes, lawFavs } = props;
  const [tab, setTab] = useState<'questions' | 'notes' | 'laws'>('questions');
  const count = (n: number): string => (n ? ` ${n}` : '');
  return (
    <>
      <Tabs
        label="看收藏的哪一类"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'questions', label: `题目${count(index ? favs.filter((e) => index.question.has(e.q)).length : 0)}` },
          { id: 'notes', label: `笔记${count(index ? notes.filter((n) => index.question.has(n.q)).length : 0)}` },
          { id: 'laws', label: `法条${count(lawFavs.length)}` },
        ]}
      />
      {tab === 'questions' ? <FavQuestions {...props} /> : null}
      {tab === 'notes' ? <NoteList {...props} /> : null}
      {tab === 'laws' ? <LawFavList {...props} /> : null}
    </>
  );
}

/** 笔记：记在题目上，这里可以看、改、删、重做那道题 */
function NoteList({ index, notes, now, onNote, onPractice }: MeProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const known = index ? notes.filter((n) => index.question.has(n.q)) : [];

  if (!known.length || !index) {
    return (
      <Empty
        title="还没有笔记"
        icon="edit"
        action={
          <a href={formatRoute({ name: 'practice' })} className={buttonClass('secondary', 'md')}>
            去刷题
          </a>
        }
      >
        答完一道题，在解析下面的「我的笔记」里写几句，就会记到这里。笔记按题库分开存。
      </Empty>
    );
  }

  return (
    <ul className="space-y-3" data-notes={known.length}>
      {known.map((n) => {
        const q = index.question.get(n.q);
        if (!q) return null;
        return (
          <li key={n.q} className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5" data-note={n.q}>
            <p className="line-clamp-2 text-[13px] leading-6 text-ink-3">{q.stem}</p>
            {editing === n.q ? (
              <>
                <textarea rows={3} maxLength={NOTE_TEXT_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="笔记内容" className={cx(inputClass, 'mt-2 resize-y')} />
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    disabled={!draft.trim()}
                    onClick={() => {
                      onNote(n.q, draft);
                      setEditing(null);
                    }}
                  >
                    保存
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    取消
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-7 text-ink">{n.text}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="mr-auto min-w-0 truncate text-xs text-ink-4">
                    {index.kp.get(n.kp)?.title ?? ''} · {agoText(n.at, now)}
                  </span>
                  {removing === n.q ? (
                    <>
                      <span className="text-[13px] text-ink-2">删掉这条笔记？删了找不回来。</span>
                      <Button
                        size="sm"
                        variant="danger"
                        data-note-delete-confirm
                        onClick={() => {
                          onNote(n.q, '');
                          setRemoving(null);
                        }}
                      >
                        删除
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>
                        不删
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        data-note-edit
                        onClick={() => {
                          setDraft(n.text);
                          setEditing(n.q);
                        }}
                      >
                        修改
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => onPractice(q.primaryKpId, q.id)}>
                        重做这道题
                      </Button>
                      <Button size="sm" variant="ghost" data-note-delete onClick={() => setRemoving(n.q)}>
                        删除
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 收藏的法条：显示收藏时的条文，点标题去法库里看这部法 */
function LawFavList({ lawFavs, now, onLawFav }: MeProps) {
  if (!lawFavs.length) {
    return (
      <Empty
        title="还没有收藏的法条"
        icon="scale"
        action={
          <a href={formatRoute({ name: 'law' })} className={buttonClass('secondary', 'md')}>
            去法条库
          </a>
        }
      >
        在法库里看法条时，点条文旁边的星标，就能收到这里。
      </Empty>
    );
  }
  return (
    <ul className="space-y-3" data-law-favs={lawFavs.length}>
      {lawFavs.map((f) => (
        <li key={f.id} className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <div className="flex items-start gap-2">
            <a href={formatRoute({ name: 'law', id: f.law })} className={cx('min-w-0 flex-1 rounded text-[15px] font-semibold leading-7 text-ink hover:text-brand-ink', FOCUS)}>
              {f.lawTitle} {f.article}
            </a>
            <IconButton label="取消收藏" icon="star" size="sm" active className="text-gold" onClick={() => onLawFav({ law: f.law, lawTitle: f.lawTitle, article: f.article, text: f.text })} />
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7 text-ink-2">{f.text}</p>
          <p className="mt-2 text-xs text-ink-4">收藏于{agoText(f.at, now)}</p>
        </li>
      ))}
    </ul>
  );
}

function FavQuestions({ index, favs, now, onPractice, onFavReview, onFav }: MeProps) {
  const [openQ, setOpenQ] = useState<string | null>(null);
  const known = index ? favs.filter((e) => index.question.has(e.q)) : [];
  const opened = openQ && index ? index.question.get(openQ) : undefined;

  if (!known.length || !index) {
    return (
      <Empty
        title="还没有收藏的题"
        icon="star"
        action={
          <a href={formatRoute({ name: 'practice' })} className={buttonClass('secondary', 'md')}>
            去刷题
          </a>
        }
      >
        答题时点右上角的星标，就能把这道题收到这里，以后可以回看、重做。收藏按题库分开存。
      </Empty>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="num text-sm text-ink-3" data-fav-count={known.length}>
          这份题库收藏了 {known.length} 道题
        </p>
        <Button size="sm" data-fav-review onClick={() => onFavReview(known.slice(0, FAV_BATCH).map((e) => e.q))}>
          <Icon name="play" filled className="h-3.5 w-3.5" />
          连着重做（{Math.min(known.length, FAV_BATCH)} 道）
        </Button>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        {known.map((e) => {
          const q = index.question.get(e.q);
          if (!q) return null;
          return (
            <li key={e.q} className="flex items-center gap-2 px-4 py-3 sm:px-5">
              <button type="button" data-fav={e.q} onClick={() => setOpenQ(e.q)} className="group min-w-0 flex-1 cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                <span className="line-clamp-2 text-[15px] font-medium leading-6 text-ink group-hover:text-brand-ink">{q.stem}</span>
                <span className="mt-1 block truncate text-xs leading-5 text-ink-3">
                  {index.kp.get(e.kp)?.title ?? ''} · 收藏于{agoText(e.at, now)}
                </span>
              </button>
              <Button size="sm" variant="secondary" className="shrink-0" onClick={() => onPractice(q.primaryKpId, q.id)}>
                重做
              </Button>
              <IconButton label="取消收藏" icon="star" size="sm" active className="text-gold" onClick={() => onFav(e.q)} />
            </li>
          );
        })}
      </ul>

      {opened ? (
        <Dialog title="收藏的题" onClose={() => setOpenQ(null)} wide>
          <div data-fav-detail={opened.id}>
            <Stem question={opened} />
            <div className="mt-4">
              <OptionList question={opened} selected={[]} misjudgedIds={[]} answerOnly />
            </div>
            <h3 className="mb-2 mt-5 text-[15px] font-bold text-ink">逐项解析</h3>
            <OptionAnalysis question={opened} selected={[]} misjudgedIds={[]} index={index} />
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                className="flex-1"
                onClick={() => {
                  setOpenQ(null);
                  onPractice(opened.primaryKpId, opened.id);
                }}
              >
                重做这道题
              </Button>
              <a href={formatRoute({ name: 'kp', id: opened.primaryKpId })} className={buttonClass('secondary', 'lg', 'flex-1')}>
                看考点精讲
              </a>
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/* ---------- 成就 ---------- */

function BadgePane({ profile }: { profile: Profile }) {
  const got = BADGES.filter((b) => profile.badges[b.id]).length;
  /* 拿到的在前，没拿到的灰在后（各自保持原来的顺序） */
  const badges = [...BADGES.filter((b) => profile.badges[b.id]), ...BADGES.filter((b) => !profile.badges[b.id])];
  return (
    <Block title={`拿到 ${got} / ${BADGES.length}`} sub="成就只是鼓励：考点算不算掌握，只看你确定地答对了没有" aside={<span data-badges={got} />}>
      <ProgressBar done={got} total={BADGES.length} tone="brand" />
      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {badges.map((b) => {
          const mine = Boolean(profile.badges[b.id]);
          return (
            <li key={b.id} className={cx('flex flex-col items-center rounded-xl border px-3 py-4 text-center', mine ? 'border-line bg-surface' : 'border-line bg-sunken/50')}>
              <BadgeMedal badge={b} got={mine} />
              <span className={cx('mt-2.5 text-sm font-semibold leading-5', mine ? 'text-ink' : 'text-ink-3')}>{b.title}</span>
              <span className="mt-1 text-xs leading-5 text-ink-3">{b.how.replace(/消灭/g, '掌握')}</span>
              {mine ? <span className="num mt-1 text-[11px] text-ink-4">{profile.badges[b.id]}</span> : null}
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

/* ---------- 设置 ---------- */

function SettingsPane({ deck, saved, settings, preview, demo, now, account, onAccount, onSignOut, onLoggedOut, onSettings, onReset, onFastForward, onExport, onImport }: MeProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [remindNote, setRemindNote] = useState('');
  /* 打开提醒要先问浏览器要发通知的权限；不给就开不了，说清楚去哪改 */
  const toggleRemind = async (on: boolean): Promise<void> => {
    setRemindNote('');
    if (!on) {
      onSettings({ ...settings, remind: false });
    } else if (typeof Notification === 'undefined') {
      setRemindNote('这个浏览器不支持通知，开不了提醒。');
    } else {
      const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      if (permission === 'granted') onSettings({ ...settings, remind: true });
      else setRemindNote('浏览器没有允许这个网站发通知。到浏览器的网站设置里把「通知」改成允许，再回来打开。');
    }
  };
  const fileInput = useRef<HTMLInputElement | null>(null);

  return (
    <>
      {account?.user ? <SecurityBlock me={account} now={now} onMe={onAccount} onSignOut={onSignOut} onLoggedOut={onLoggedOut} /> : null}

      <Block title="外观" sub="浅色、深色，或者跟着系统自动切换">
        <ThemeToggle />
      </Block>

      <Block title="学习">
        <div className="space-y-5">
          <Field label="每日目标" hint="每天想拿多少经验。答对一题 10，掌握一个考点再加 20。">
            <Segmented label="每日目标" value={settings.dailyGoal} options={DAILY_GOALS.map((g, i) => ({ value: g, label: `${g}`, hint: GOAL_HINT[i] }))} onChange={(dailyGoal) => onSettings({ ...settings, dailyGoal })} />
          </Field>
          <Field label="一组做几道题" hint="做满就结算一次。时间碎就选少一点。">
            <Segmented label="一组做几道题" value={settings.sessionSize} options={SESSION_SIZES.map((s) => ({ value: s, label: `${s} 道` }))} onChange={(sessionSize) => onSettings({ ...settings, sessionSize })} />
          </Field>
        </div>
      </Block>

      <Block title="声音和振动">
        <div className="-my-3.5 divide-y divide-line">
          <Toggle label="提示音" hint="答对、答错、掌握一个考点时响一声" checked={settings.sound} onChange={(sound) => onSettings({ ...settings, sound })} />
          <Toggle label="振动" hint="手机上答题时轻轻振一下（有的手机不支持）" checked={settings.haptics} onChange={(haptics) => onSettings({ ...settings, haptics })} />
        </div>
      </Block>

      <Block title="每天提醒" sub="到点用浏览器的通知提醒你练题。要开着这个页面才提醒得到，关掉页面或浏览器就提醒不了；当天的目标完成了就不提醒。" data-remind={settings.remind ? 'on' : 'off'}>
        <div className="-my-3.5">
          <Toggle label="到点提醒我" hint={settings.remind ? `每天 ${settings.remindAt}` : '现在是关着的'} checked={settings.remind} onChange={(on) => void toggleRemind(on)} />
        </div>
        {settings.remind ? (
          <label className="mt-5 flex items-center gap-3 text-sm text-ink">
            几点提醒
            <input type="time" value={settings.remindAt} onChange={(e) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(e.target.value) ? onSettings({ ...settings, remindAt: e.target.value }) : undefined)} className={cx(inputClass, 'h-10 w-32 py-0')} data-remind-at />
          </label>
        ) : null}
        {remindNote ? (
          <Notice tone="warn" className="mt-4" data-remind-note>
            {remindNote}
          </Notice>
        ) : null}
      </Block>

      <Block title="我的数据" sub={account?.user ? '进度、错题、收藏、成就和你导入的题库存在这台设备的浏览器里，并且同步到你的账号。也可以另外导出一份备份文件。' : '进度、错题、收藏、成就和你导入的题库都只存在这台设备的浏览器里，清除浏览器数据就没了。登录后会同步到账号；不登录的话，换设备之前先导出一份备份。'}>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" disabled={demo} data-export onClick={onExport}>
            <Icon name="download" className="h-4 w-4" />
            导出备份
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            /* 只由「导入备份」按钮触发：不单独占一个 Tab 位、不让读屏读到一个看不见的框 */
            tabIndex={-1}
            aria-hidden
            aria-label="选择备份文件"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) setPendingFile(file);
            }}
          />
          <Button variant="secondary" disabled={demo} data-import onClick={() => fileInput.current?.click()}>
            <Icon name="upload" className="h-4 w-4" />
            导入备份
          </Button>
        </div>
        {demo ? <p className="mt-3 text-xs leading-5 text-ink-4">现在是演示状态，不读写这台设备上的数据，所以不能备份。</p> : null}
        {message ? (
          <p className="mt-3 rounded-xl bg-sunken px-3.5 py-2.5 text-[13px] leading-6 text-ink-2" role="status">
            {message}
          </p>
        ) : null}
        {deck && saved ? (
          <div className="mt-5 border-t border-line pt-5">
            <p className="text-[13px] leading-6 text-ink-2">
              正在练：<strong className="font-semibold text-ink">{deck.title}</strong>（第 {saved.round.round} 轮，这一轮做了 {saved.round.answered} 道题）
            </p>
            <Button variant="outline" size="sm" className="mt-2.5" data-reset onClick={() => setConfirmReset(true)}>
              <Icon name="trash" className="h-4 w-4" />
              清空这份题库的进度
            </Button>
          </div>
        ) : null}
      </Block>

      {preview && saved ? (
        <details className="group rounded-2xl border border-dashed border-line-strong px-5 py-3">
          <summary className={cx('flex min-h-10 cursor-pointer list-none items-center justify-between rounded text-[13px] font-medium text-ink-3 [&::-webkit-details-marker]:hidden', FOCUS)}>
            调试区（只在内部试用时出现）
            <Icon name="down" className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <Button variant="ghost" size="sm" className="-ml-3 mb-1 mt-1" data-fast-forward onClick={onFastForward}>
            把时间往后拨一天{saved.clockOffset ? `（已拨 ${Math.round(saved.clockOffset / DAY)} 天）` : ''}
          </Button>
        </details>
      ) : null}

      {confirmReset && deck ? (
        <Dialog title="清空这份题库的进度？" onClose={() => setConfirmReset(false)}>
          <p className="text-[15px] leading-7 text-ink-2">「{deck.title}」的轮次、星星、累计的答错次数、抽查记录和错题本都会删掉，不能恢复。题库本身、收藏、经验和成就不会删。</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmReset(false)}>
              不清
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              data-confirm-reset
              onClick={() => {
                setConfirmReset(false);
                onReset();
                setMessage('进度清空了。');
              }}
            >
              清空
            </Button>
          </div>
        </Dialog>
      ) : null}

      {pendingFile ? (
        <Dialog title="导入这份备份？" onClose={() => setPendingFile(null)}>
          <p className="text-[15px] leading-7 text-ink-2">备份里的题库、进度、错题本、收藏、经验和设置会写到这台设备上。这台设备上现有的会被备份里的覆盖，不能恢复。</p>
          <p className="mt-2 truncate text-[13px] text-ink-3">文件：{pendingFile.name}</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setPendingFile(null)}>
              取消
            </Button>
            <Button
              className="flex-1"
              data-confirm-import
              onClick={() => {
                const file = pendingFile;
                setPendingFile(null);
                void onImport(file).then(setMessage);
              }}
            >
              导入
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/* ---------- 关于 ---------- */

function About() {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void loadTutorStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <>
      <Block title="关于 AI" sub="哪些内容是 AI 写的、用的是什么模型">
        <ul className="space-y-2.5 text-[13px] leading-6 text-ink-2">
          <li className="flex items-start gap-2">
            {status?.enabled ? <Badge>{status.model}</Badge> : null}
            <span className="min-w-0 flex-1">
              {status === undefined
                ? '正在查询模型状态……'
                : status?.enabled
                  ? `追问和导入资料用的是 ${status.provider} 的模型（追问：${status.model}${status.filing ? `，备案号 ${status.filing}` : ''}）。问一次扣 ${status.askCost} 个问答点。`
                  : 'AI 功能暂时用不了：问 AI、导入资料出题先不能用，刷题、错题、模拟考试都照常。'}
            </span>
          </li>
          <li>AI 生成的内容都标了「AI 生成」，可能有错，以法条原文为准。没有经过人工审核的题标了「待审」，审过的标「已审核」。</li>
          <li>追问的问题和回答会被记录，用来检查回答质量。导入的资料原文只发给模型处理，我们的服务器不保存；用它生成的题库存在你的设备上，登录后会同步到你的账号，只有你能看到。</li>
        </ul>
      </Block>

      <Block title="关于爱上法考">
        <div className="mb-4 flex items-center gap-3">
          <Logo size={40} />
          <Wordmark size="md" sub />
        </div>
        <p className="text-[15px] leading-7 text-ink">把时间花在真正重要的考点上：错了当场看懂，掌握的不再出，隔天抽查防止忘。</p>
        <p className="mt-2 text-xs leading-5 text-ink-3" data-version={VERSION}>
          版本 {VERSION}。这不是官方考试系统，内容不构成法律意见。经验、等级和成就只是鼓励，考点算不算掌握只看你确定地答对了没有。模拟考试的题量和题目都和真实考试不同，成绩只能当参考。主观题还没有做。
        </p>
      </Block>
    </>
  );
}
