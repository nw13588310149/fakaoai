'use client';

import { useEffect, useRef, useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import { DAY } from '@/lib/logic';
import { BADGES, daysToExam, levelOf, recentDays, streakOf } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { DAILY_GOALS, SESSION_SIZES } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { BadgeMedal } from './fx';
import { loadTutorStatus } from './tutor';
import type { TutorStatus } from './tutor';
import { Button, Card, cx, Dialog, Icon, Page, ProgressBar, Segmented, Toggle } from './ui';

interface MeProps {
  deck: ContentDeck | null;
  saved: Saved | null;
  settings: Settings;
  profile: Profile;
  now: number;
  preview: boolean;
  /** 演示状态下不读写本地数据，备份和恢复都关掉 */
  demo: boolean;
  onSettings: (next: Settings) => void;
  onReset: () => void;
  onFastForward: () => void;
  onExport: () => void;
  /** 读备份文件并写回这台设备。返回给用户看的一句话；成功以后页面会重新加载 */
  onImport: (file: File) => Promise<string>;
}

const GOAL_HINT = ['轻松', '标准', '冲刺'];

export function Me({ deck, saved, settings, profile, now, preview, demo, onSettings, onReset, onFastForward, onExport, onImport }: MeProps) {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    void loadTutorStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const level = levelOf(profile.xp);
  const streak = streakOf(profile.days, now);
  const rate = profile.totals.answered ? Math.round((profile.totals.correct / profile.totals.answered) * 100) : 0;
  const calendar = recentDays(profile.days, now, 35);
  const maxXp = Math.max(1, ...calendar.map((d) => d.stat?.xp ?? 0));
  const got = BADGES.filter((b) => profile.badges[b.id]).length;
  const exam = daysToExam(settings.examDate, now);

  return (
    <Page>
      {/* 等级 */}
      <section data-profile className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-violet-600 to-indigo-600 p-5 text-white shadow-[0_6px_0_0_#3730a3] sm:p-6">
        <span aria-hidden className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/20 text-2xl font-black tabular-nums ring-4 ring-white/30" data-level={level.level}>
            {level.level}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white/75">Lv.{level.level}</p>
            <h1 className="text-2xl font-extrabold leading-8">{level.title}</h1>
            <p className="text-sm font-semibold text-white/85" data-xp={profile.xp}>
              {profile.xp} 经验值 · 再拿 {level.next - profile.xp} 升级
            </p>
          </div>
        </div>
        <div className="relative mt-4 h-3 w-full overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-amber-300 transition-[width] duration-700" style={{ width: `${Math.round(level.progress * 100)}%` }} />
        </div>
        <dl className="relative mt-4 grid grid-cols-4 gap-2 text-center">
          {[
            ['连续天数', streak.count],
            ['消灭考点', profile.totals.mastered],
            ['答题数', profile.totals.answered],
            ['正确率', `${rate}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white/10 px-1 py-2">
              <dd className="text-lg font-extrabold leading-6 tabular-nums">{value}</dd>
              <dt className="text-[11px] font-semibold text-white/75">{label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-4 space-y-4">
        {/* 日历 */}
        <Card>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900">最近五周</h2>
            <span className="flex items-center gap-1 text-sm font-bold text-orange-600">
              <Icon name="flame" className="h-4 w-4" />
              连续 {streak.count} 天
            </span>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1.5" data-calendar>
            {calendar.map((d) => {
              const xp = d.stat?.xp ?? 0;
              const heat = !d.stat?.answered ? 'bg-slate-100 text-slate-400' : xp >= maxXp * 0.66 ? 'bg-indigo-600 text-white' : xp >= maxXp * 0.33 ? 'bg-indigo-400 text-white' : 'bg-indigo-200 text-indigo-900';
              return (
                <span key={d.key} title={`${d.key}：${xp} 经验值，${d.stat?.answered ?? 0} 道题`} className={cx('flex aspect-square items-center justify-center rounded-lg text-[11px] font-bold tabular-nums sm:aspect-auto sm:h-10', heat, d.today ? 'ring-2 ring-orange-400 ring-offset-1' : '')}>
                  {d.date}
                </span>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">颜色越深，那天拿的经验值越多。带橙色框的是今天。</p>
        </Card>

        {/* 成就 */}
        <Card>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900">成就</h2>
            <span className="text-sm font-bold tabular-nums text-slate-500" data-badges={got}>
              {got} / {BADGES.length}
            </span>
          </div>
          <ul className="mt-4 grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4">
            {BADGES.map((b) => {
              const mine = Boolean(profile.badges[b.id]);
              return (
                <li key={b.id} className="flex flex-col items-center gap-1.5 text-center" title={b.how}>
                  <BadgeMedal badge={b} got={mine} />
                  <span className={cx('text-xs font-bold leading-4', mine ? 'text-slate-900' : 'text-slate-400')}>{b.title}</span>
                  <span className="text-[11px] leading-4 text-slate-400">{b.how}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* 设置 */}
        <Card>
          <h2 className="text-base font-extrabold text-slate-900">每日目标</h2>
          <p className="mb-3 mt-0.5 text-sm text-slate-500">每天想拿多少经验值。答对一题 10，消灭一个考点再加 20。</p>
          <Segmented label="每日目标" value={settings.dailyGoal} options={DAILY_GOALS.map((g, i) => ({ value: g, label: `${g}`, hint: GOAL_HINT[i] }))} onChange={(dailyGoal) => onSettings({ ...settings, dailyGoal })} />

          <h2 className="mt-6 text-base font-extrabold text-slate-900">一局做几道题</h2>
          <p className="mb-3 mt-0.5 text-sm text-slate-500">做满就结算一次。时间碎就选少一点。</p>
          <Segmented label="一局做几道题" value={settings.sessionSize} options={SESSION_SIZES.map((s) => ({ value: s, label: `${s} 道` }))} onChange={(sessionSize) => onSettings({ ...settings, sessionSize })} />

          <div className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
            <Toggle label="提示音" hint="答对、答错、消灭考点时响一声" checked={settings.sound} onChange={(sound) => onSettings({ ...settings, sound })} />
            <Toggle label="振动" hint="手机上答题时轻轻振一下（有的手机不支持）" checked={settings.haptics} onChange={(haptics) => onSettings({ ...settings, haptics })} />
            <label className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-slate-900">考试日期</span>
                <span className="block text-xs leading-5 text-slate-500">{exam === null ? '填了以后首页会显示还有几天。日期以司法部当年的公告为准。' : exam >= 0 ? `还有 ${exam} 天` : '这个日期已经过了'}</span>
              </span>
              <input
                type="date"
                aria-label="考试日期"
                value={settings.examDate ?? ''}
                onChange={(e) => onSettings({ ...settings, examDate: /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : null })}
                className="h-11 shrink-0 rounded-xl border-2 border-slate-200 bg-white px-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>
        </Card>

        {/* 数据 */}
        <Card>
          <h2 className="text-base font-extrabold text-slate-900">我的数据</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">进度、错题本、成就和你导入的题库都只存在这台设备的浏览器里，清除浏览器数据就没了。换设备之前先导出一份备份，到新设备上导入。</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="secondary" disabled={demo} onClick={onExport}>
              导出备份
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              aria-label="选择备份文件"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) setPendingFile(file);
              }}
            />
            <Button variant="secondary" disabled={demo} onClick={() => fileInput.current?.click()}>
              导入备份
            </Button>
          </div>
          {message ? (
            <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-2.5 text-sm leading-6 text-slate-700" role="status">
              {message}
            </p>
          ) : null}
          {deck && saved ? (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="text-sm leading-6 text-slate-600">
                正在闯：{deck.title}（第 {saved.round.round} 轮，这一轮做了 {saved.round.answered} 道题）
              </p>
              <Button variant="ghost" size="sm" className="-ml-3 mt-1 text-rose-600 hover:bg-rose-50" onClick={() => setConfirmReset(true)}>
                清空这份题库的进度
              </Button>
            </div>
          ) : null}
        </Card>

        <Card>
          <h2 className="text-base font-extrabold text-slate-900">关于 AI</h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
            <li>
              {status === undefined
                ? '正在查询模型状态……'
                : status?.enabled
                  ? `追问和导入资料用的是 ${status.provider} 的模型（追问：${status.model}${status.filing ? `，备案号 ${status.filing}` : ''}）。追问每天最多 ${status.dailyLimit} 次。`
                  : 'AI 功能还没开通（服务器上没有配置模型密钥，或者暂时连不上）。'}
            </li>
            <li>AI 生成的内容都标了「AI 生成」，可能有错，以法条原文为准。没有经过人工审核的题标了「待审」。</li>
            <li>追问的问题和回答会被记录，用来检查回答质量。导入的资料只发给模型处理，我们的服务器不保存。</li>
          </ul>
        </Card>

        <Card>
          <h2 className="text-base font-extrabold text-slate-900">关于法考消盲</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">只盯该拿分的考点，错了当场看懂，掌握一个少一个，清零为止。</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">版本 0.3 · 试用版。这不是官方考试系统，内容不构成法律意见。经验值、等级和成就只是激励，考点算不算掌握只看你确定地答对了没有。</p>
          {preview && saved ? (
            <Button variant="ghost" size="sm" className="-ml-3 mt-3" onClick={onFastForward}>
              调试：把时间往后拨一天{saved.clockOffset ? `（已拨 ${Math.round(saved.clockOffset / DAY)} 天）` : ''}
            </Button>
          ) : null}
        </Card>
      </div>

      {confirmReset && deck ? (
        <Dialog title="清空这份题库的进度？" onClose={() => setConfirmReset(false)}>
          <p className="text-[15px] leading-7 text-slate-700">「{deck.title}」的轮次、星星、累计的错误次数、抽查记录和错题本都会删掉，不能恢复。题库本身、经验值和成就不会删。</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmReset(false)}>
              不清
            </Button>
            <Button
              variant="danger"
              className="flex-1"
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
          <p className="text-[15px] leading-7 text-slate-700">备份里的题库、进度、错题本、经验值和设置会写到这台设备上。这台设备上现有的会被备份里的覆盖，不能恢复。</p>
          <p className="mt-2 truncate text-sm text-slate-500">文件：{pendingFile.name}</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setPendingFile(null)}>
              取消
            </Button>
            <Button
              className="flex-1"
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
    </Page>
  );
}
