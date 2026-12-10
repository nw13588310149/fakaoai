'use client';

import { useMemo, useState } from 'react';
import { dueRechecks } from '@fakao/core';
import type { QuestionType } from '@fakao/core';
import type { ContentDeck } from '@fakao/content';
import { journey } from '@/lib/journey';
import { totals, TYPE_LABEL } from '@/lib/logic';
import type { Saved, Settings } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { minutesFor, percent } from '@/lib/today';
import type { DeckItem } from './library';
import { Badge, Button, buttonClass, Card, cx, Empty, FOCUS, Icon, ListRow, Page, PageTitle, ProgressBar, SearchInput, SectionTitle, Skeleton } from './ui';
import type { IconName } from './ui';

interface PracticeProps {
  deck: ContentDeck | null;
  saved: Saved | null;
  now: number;
  loading: boolean;
  /** 所有题库（公共的和自己导入的） */
  items: DeckItem[];
  activeId: string | null;
  settings: Settings;
  /** 开始或接着做今日练习（引擎排题） */
  onRound: () => void;
  onRecheck: () => void;
  onPractice: (kpId: string) => void;
  onSwitch: (deckId: string) => void;
  /** 智能组卷：按推荐的顺序挑一组题 */
  onSmart: () => void;
  /** 按题型练 */
  onType: (type: QuestionType) => void;
}

const TYPES: QuestionType[] = ['single', 'multi', 'indefinite', 'judge'];

/** 练习方式的一块：能点的是按钮，现在不能用的置灰并写明原因 */
function Mode({ icon, title, text, onClick, disabled, primary, tag, ...rest }: { icon: IconName; title: string; text: string; onClick: () => void; disabled?: boolean; primary?: boolean; tag?: string } & Record<`data-${string}`, unknown>) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      {...rest}
      className={cx(
        'group flex h-full min-h-[112px] w-full flex-col rounded-2xl border p-4 text-left shadow-card transition-[border-color,box-shadow,transform,background-color] duration-200',
        FOCUS,
        disabled ? 'cursor-not-allowed border-line bg-surface opacity-60' : 'tap cursor-pointer',
        !disabled && primary ? 'border-brand-line bg-brand-soft' : 'border-line bg-surface',
      )}
    >
      <span className="flex items-center justify-between">
        <Icon name={icon} className={cx('h-6 w-6 transition-transform duration-200', !disabled ? 'group-hover:scale-110' : '', primary && !disabled ? 'text-brand' : 'text-ink-2')} />
        {tag ? <Badge tone={primary ? 'brand' : 'neutral'}>{tag}</Badge> : null}
      </span>
      <span className="mt-auto pt-4">
        <span className="block text-[15px] font-bold leading-6 text-ink">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-5 text-ink-3">{text}</span>
      </span>
    </button>
  );
}

/**
 * 刷题：正在练的题库、几种练习方式、按科目进入，再加上找考点、换题库、法条库的入口。
 * 练习方式只列真的能用的：顺序练习、智能组卷、薄弱强化、到期抽查、模拟考试、历年真题（或法条出题），再加按题型练。
 */
export function Practice({ deck, saved, now, loading, items, activeId, settings, onRound, onRecheck, onPractice, onSwitch, onSmart, onType }: PracticeProps) {
  const [query, setQuery] = useState('');
  const stages = useMemo(() => (deck ? journey(deck, saved?.round ?? null, now) : []), [deck, saved, now]);

  if (!deck) {
    return (
      <Page wide>
        <PageTitle title="刷题" />
        {loading ? (
          <div className="space-y-4" aria-label="正在取题库">
            <Skeleton className="h-40" />
            <Skeleton className="h-32" />
          </div>
        ) : (
          <Empty
            title="还没有可以练的题库"
            icon="practice"
            action={
              <a href={formatRoute({ name: 'library' })} className={buttonClass('primary', 'md')}>
                去选题库
              </a>
            }
          >
            先选一份题库，或者导入自己的资料生成一份。
          </Empty>
        )}
      </Page>
    );
  }

  const round = saved?.round ?? null;
  const sum = round ? totals(round) : { total: deck.kps.length, done: 0, left: deck.kps.length };
  const due = round ? dueRechecks(round, now).length : 0;
  const nodes = stages.flatMap((s) => s.nodes);
  const weakest = nodes.filter((n) => n.state !== 'done' && n.state !== 'skipped' && n.errors > 0).sort((a, b) => b.errors - a.errors)[0];
  const active = items.find((i) => i.id === activeId);
  const recallDeck = items.find((i) => i.recall);
  const q = query.trim().toLowerCase();
  const found = q ? nodes.filter((n) => n.kp.title.toLowerCase().includes(q)).slice(0, 12) : [];
  const started = Boolean(round?.answered);
  /* 和 stageTitleOf 一致：考点带科目就按科目分，否则按档位分 */
  const byGroup = deck.kps.some((k) => k.group);
  /* 还没掌握的考点里，每种题型各有几道题 */
  const openIds = new Set(nodes.filter((n) => n.state !== 'done' && n.state !== 'skipped').map((n) => n.kp.id));
  const typeCount = (type: QuestionType): number => deck.questions.filter((x) => x.type === type && openIds.has(x.primaryKpId)).length;
  const goTo = (hash: string) => () => {
    window.location.hash = hash;
  };

  return (
    <Page wide>
      <PageTitle title="刷题" sub={`接着上次的练，或者挑一个${byGroup ? '科目' : '档位'}、一个考点专门练。`} />

      <SearchInput value={query} onChange={setQuery} label="搜考点" placeholder={`在「${deck.title}」里搜考点`} className="mb-5" />

      {q ? (
        <section aria-label="搜索结果" data-search-results={found.length} className="animate-fade">
          {found.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              {found.map((n) => (
                <li key={n.kp.id}>
                  <ListRow href={formatRoute({ name: 'kp', id: n.kp.id })} title={n.kp.title} sub={n.state === 'done' ? '已掌握' : n.errors ? `错过 ${n.errors} 次` : n.state === 'new' ? '还没学过' : '还没掌握'} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="没有搜到这个考点" icon="search">
              没有考点的名字里带「{query.trim()}」，换个词试试。
            </Empty>
          )}
        </section>
      ) : (
        <>
          {/* 正在练的题库 */}
          <Card data-deck={deck.id}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="brand">正在练</Badge>
                  {active?.recall ? <Badge>真题 · 回忆版</Badge> : null}
                  {active?.mock ? <Badge>机构模拟题</Badge> : null}
                  {active?.mine ? <Badge>我的资料</Badge> : null}
                  {active?.pending ? <Badge tone="warn">{active.mock ? '待审' : '待审 · AI 生成'}</Badge> : null}
                </div>
                <h2 className="mt-2 truncate text-xl font-bold leading-7 text-ink">{deck.title}</h2>
                <p className="num mt-0.5 text-[13px] text-ink-3">
                  {deck.kps.length} 个考点 · {deck.questions.length} 道题 · 第 {round?.round ?? 1} 轮
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <ProgressBar done={sum.done} total={sum.total} thick label="这一轮的掌握进度" />
                  <span className="num shrink-0 text-[13px] font-semibold text-ink">{percent(sum.done, sum.total)}%</span>
                </div>
                <p className="num mt-1.5 text-xs text-ink-3">
                  已掌握 {sum.done} / {sum.total} 个考点
                </p>
              </div>
              <div className="flex shrink-0 gap-2.5 sm:flex-col">
                <Button className="flex-1 sm:w-36 sm:flex-none" data-continue-round onClick={onRound}>
                  {sum.left === 0 && round ? '开始下一轮' : started ? '继续练习' : '开始练习'}
                </Button>
                <a href={formatRoute({ name: 'library' })} className={buttonClass('secondary', 'md', 'flex-1 sm:w-36 sm:flex-none')}>
                  换题库
                </a>
              </div>
            </div>
          </Card>

          {/* 练习方式 */}
          <section className="mt-6" aria-label="练习方式">
            <SectionTitle title="练习方式" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <Mode icon="listChecks" title="顺序练习" text={`一组 ${settings.sessionSize} 题，约 ${minutesFor(settings.sessionSize)} 分钟`} primary data-mode="round" onClick={onRound} />
              <Mode icon="sparkle" title="智能组卷" text={openIds.size ? '按薄弱点和考频挑一组题' : '这一轮的考点都掌握了'} disabled={!openIds.size} data-mode="smart" onClick={onSmart} />
              <Mode
                icon="crosshair"
                title="薄弱强化"
                text={weakest ? `先练：${weakest.kp.title}` : '还没有错过的考点'}
                tag={weakest ? `错 ${weakest.errors} 次` : undefined}
                disabled={!weakest}
                data-mode="weak"
                onClick={() => weakest && onPractice(weakest.kp.id)}
              />
              <Mode icon="review" title="到期抽查" text={due ? '掌握过的考点，该再考一次了' : '现在没有到期的考点'} tag={due ? `${due} 个` : undefined} disabled={!due} data-mode="recheck" onClick={onRecheck} />
              <Mode icon="clipboard" title="模拟考试" text="限时做一套，交卷前不看答案" data-mode="exam" onClick={goTo(formatRoute({ name: 'exam' }))} />
              {recallDeck ? (
                <Mode
                  icon="file"
                  title="历年真题"
                  text={recallDeck.id === activeId ? '现在练的就是这一份' : `换到「${recallDeck.title}」`}
                  tag="回忆版"
                  disabled={recallDeck.id === activeId}
                  data-mode="recall"
                  onClick={() => onSwitch(recallDeck.id)}
                />
              ) : (
                <Mode
                  icon="scale"
                  title="法条出题"
                  text="在法条库里挑条文，让 AI 出题"
                  data-mode="law"
                  onClick={goTo(formatRoute({ name: 'law' }))}
                />
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="按题型练">
              <span className="mr-1 text-[13px] text-ink-3">按题型练</span>
              {TYPES.map((type) => {
                const n = typeCount(type);
                if (!deck.questions.some((x) => x.type === type)) return null;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={!n}
                    data-type={type}
                    onClick={() => onType(type)}
                    className={cx(
                      'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors',
                      FOCUS,
                      n ? 'cursor-pointer border-line bg-surface text-ink-2 hover:border-brand-line hover:bg-brand-soft hover:text-brand-ink active:scale-[0.97]' : 'cursor-not-allowed border-line bg-surface text-ink-4',
                    )}
                  >
                    {TYPE_LABEL[type]}
                    <span className="num text-xs text-ink-4">{n}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 按科目练习；题库没给考点分科目时，分组就是档位 */}
          <section className="mt-6" aria-label={byGroup ? '按科目练习' : '按档位练习'}>
            <SectionTitle
              title={byGroup ? '按科目练习' : '按档位练习'}
              action={
                <a href={formatRoute({ name: 'kps' })} className={cx('inline-flex h-8 items-center gap-0.5 rounded-lg px-1.5 text-[13px] font-medium text-ink-3 hover:text-brand-ink', FOCUS)}>
                  全部 {deck.kps.length} 个考点
                  <Icon name="next" className="h-4 w-4" />
                </a>
              }
            />
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stages.map((s, i) => {
                const wrong = s.nodes.filter((n) => n.state === 'weak').length;
                return (
                  <li key={s.title} className="animate-rise" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                    <a href={formatRoute({ name: 'kps', group: s.title })} data-stage={s.title} className={cx('tap group flex items-center gap-3.5 rounded-2xl border border-line bg-surface p-4 shadow-card', FOCUS)}>
                      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-lg font-bold text-brand transition-transform duration-200 group-hover:scale-105">
                        {s.title.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[15px] font-semibold leading-6 text-ink">{s.title}</span>
                          {wrong ? <span className="num shrink-0 text-xs font-medium text-brand-ink">{wrong} 个待补</span> : null}
                        </span>
                        <span className="mt-1.5 flex items-center gap-2.5">
                          <ProgressBar done={s.done} total={s.total} tone={s.total > 0 && s.done >= s.total ? 'ok' : 'brand'} />
                          <span className="num shrink-0 text-xs text-ink-3">
                            {s.done}/{s.total}
                          </span>
                        </span>
                      </span>
                      <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* 题库和资料 */}
          <section className="mt-6" aria-label="题库和资料">
            <SectionTitle title="题库和资料" />
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              <ListRow href={formatRoute({ name: 'library' })} icon="layers" title="换题库" sub="公共题库和我导入的题库" value={`${items.length} 份`} data-entry="library" />
              <ListRow href={formatRoute({ name: 'import' })} icon="upload" title="导入我的资料" sub="把笔记、讲义变成只有自己能看到的题库" data-entry="import" />
              <ListRow href={formatRoute({ name: 'law' })} icon="scale" title="法条库" sub="官方条文原文，按条号或关键词查" data-entry="law" />
            </div>
          </section>
        </>
      )}
    </Page>
  );
}
