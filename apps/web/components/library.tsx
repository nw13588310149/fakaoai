'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { totals } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { percent } from '@/lib/today';
import { ExamCard, LawEntry } from './law';
import { Badge, Button, buttonClass, Card, cx, Dialog, FOCUS, Icon, Notice, Page, PageTitle, ProgressBar, SectionTitle } from './ui';
import type { IconName } from './ui';

/** 题库清单里的一份：公共题库只有清单上的信息（内容要练的时候才取），自己的题库按内容算出来 */
export interface DeckItem {
  id: string;
  title: string;
  blurb: string;
  kps: number;
  questions: number;
  pending: boolean;
  /** 题目是回忆版真题 */
  recall: boolean;
  /** 题目是机构模拟题 */
  mock: boolean;
  /** 自己导入的 */
  mine: boolean;
}

interface LibraryProps {
  items: DeckItem[];
  activeId: string | null;
  /** 某份题库存着的进度，没有返回 null */
  progressOf: (deckId: string) => Saved | null;
  onSwitch: (deckId: string) => void;
  onDelete: (deckId: string) => void;
}

/** 题库上的标记：来源、回忆版、待审 */
function DeckBadges({ item }: { item: DeckItem }) {
  return (
    <>
      <Badge>{item.mine ? '我的资料' : '公共题库'}</Badge>
      {item.recall ? <Badge>真题 · 回忆版</Badge> : null}
      {item.mock ? <Badge>机构模拟题</Badge> : null}
      {/* 机构题是照录机构原稿，不是 AI 写的：只标待审 */}
      {item.pending ? <Badge tone="warn">{item.mock ? '待审' : '待审 · AI 生成'}</Badge> : null}
    </>
  );
}

/** 题库与资料：换题库、删自己的题库、导入资料；旁边是法条库、考试信息和各类内容的来源 */
export function Library({ items, activeId, progressOf, onSwitch, onDelete }: LibraryProps) {
  const [deleting, setDeleting] = useState<DeckItem | null>(null);

  return (
    <Page wide>
      <PageTitle title="题库与资料" sub="选一份题库来练，或者把自己的笔记、讲义导入成题库。" back={{ href: formatRoute({ name: 'practice' }), label: '刷题' }} />

      <div className="grid items-start gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <section aria-label="题库">
            <SectionTitle title="题库" action={<span className="num text-[13px] text-ink-3">共 {items.length} 份</span>} />
            {items.length ? (
              <ul className="space-y-3">
                {items.map((item) => {
                  const on = item.id === activeId;
                  const saved = progressOf(item.id);
                  const sum = saved ? totals(saved.round) : null;
                  return (
                    <li key={item.id} data-deck={item.id} data-active={on} className={cx('rounded-2xl border bg-surface p-4 shadow-card transition-colors sm:p-5', on ? 'border-brand' : 'border-line')}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {on ? <Badge tone="brand">正在练</Badge> : null}
                        <DeckBadges item={item} />
                      </div>
                      <h3 className="mt-2 text-lg font-bold leading-7 text-ink">{item.title}</h3>
                      <p className="mt-0.5 text-[13px] leading-6 text-ink-3">
                        <span className="num">
                          {item.kps.toLocaleString('zh-CN')} 个考点 · {item.questions.toLocaleString('zh-CN')} 道题
                        </span>
                        {item.mine ? '。你自己的题库，别人看不到。' : item.blurb ? `。${item.blurb}` : ''}
                      </p>
                      <div className="mt-3 flex items-center gap-3">
                        <ProgressBar done={sum?.done ?? 0} total={sum?.total ?? item.kps} label="掌握进度" />
                        <span className="num shrink-0 text-xs text-ink-3">{sum && saved ? `第 ${saved.round.round} 轮 · 已掌握 ${sum.done}/${sum.total}（${percent(sum.done, sum.total)}%）` : '还没开始'}</span>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2.5">
                        {on ? (
                          <a href={formatRoute({ name: 'today' })} className={buttonClass('primary', 'sm')}>
                            去练习
                          </a>
                        ) : (
                          <Button size="sm" variant="secondary" data-switch aria-label={`练这一份：${item.title}`} onClick={() => onSwitch(item.id)}>
                            练这一份
                          </Button>
                        )}
                        {on ? (
                          <a href={formatRoute({ name: 'kps' })} className={buttonClass('secondary', 'sm')}>
                            看考点
                          </a>
                        ) : null}
                        {item.mine ? (
                          <Button size="sm" variant="ghost" className="ml-auto text-bad-ink hover:bg-bad-soft hover:text-bad-ink" data-delete onClick={() => setDeleting(item)}>
                            <Icon name="trash" className="h-4 w-4" />
                            删除
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Card>
                <p className="text-sm leading-6 text-ink-3">还没有可以用的题库。公共题库要等人工审核通过才开放，可以先导入自己的资料。</p>
              </Card>
            )}
          </section>

          <a href={formatRoute({ name: 'import' })} data-import-entry className={cx('tap group flex items-center gap-4 rounded-2xl border border-dashed border-line-strong bg-surface p-4 sm:p-5', FOCUS)}>
            <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand sm:hidden">
              <Icon name="upload" className="h-6 w-6" />
            </span>
            <span aria-hidden className="hidden h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-line bg-paper sm:block">
              <img src="/assets/v1/editorial-empty-study.jpg" alt="" className="editorial-paper-art h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold text-ink">导入我的资料</span>
              <span className="mt-0.5 block text-[13px] leading-6 text-ink-3">把笔记、讲义的文字贴进来（或者传 .txt、.md、.docx），AI 按资料里的原话切考点、出题，生成一份只有你自己能看到的题库。</span>
            </span>
            <Icon name="next" className="h-5 w-5 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
          </a>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <LawEntry />
          <ExamCard />
          <SourcesCard items={items} />
        </div>
      </div>

      {deleting ? (
        <Dialog title="删除这份题库？" onClose={() => setDeleting(null)}>
          <Notice tone="bad" title={deleting.title} className="mb-3">
            {deleting.kps.toLocaleString('zh-CN')} 个考点、{deleting.questions.toLocaleString('zh-CN')} 道题。
          </Notice>
          <p className="text-sm leading-6 text-ink-2">这份题库连同它的进度、错题本和收藏，都会从这台设备上删掉，不能恢复。经验值和成就不受影响。</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleting(null)}>
              不删
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              data-confirm-delete
              onClick={() => {
                onDelete(deleting.id);
                setDeleting(null);
              }}
            >
              删除
            </Button>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}

/** 「内容从哪来」：每一类内容的来源和能信到什么程度 */
function SourcesCard({ items }: { items: DeckItem[] }) {
  const row = (icon: IconName, title: string, children: ReactNode, note?: boolean) => (
    <li className="flex gap-3" data-recall-note={note ? '' : undefined}>
      <Icon name={icon} className="mt-1 h-4 w-4 text-ink-4" />
      <p className="min-w-0 flex-1 text-[13px] leading-6 text-ink-2">
        <span className="font-semibold text-ink">{title}</span>
        {children}
      </p>
    </li>
  );
  return (
    <Card>
      <h2 className="text-base font-bold text-ink">内容从哪来</h2>
      <p className="mt-0.5 text-xs leading-5 text-ink-3">每一类内容的出处，和它能信到什么程度</p>
      <ul className="mt-4 space-y-3">
        {items.some((i) => !i.mine && !i.recall && !i.mock) ? row('scale', '样本题库：', '按公开的法条原文出的原创题，每个考点都附条文原文。') : null}
        {items.some((i) => i.recall)
          ? row('file', '真题（回忆版）：', '法考真题和答案官方不公布。题干和答案来自公开流传的考生回忆版，可能和原卷有出入；考点卡和每个选项的解析由 AI 写，只收了 AI 独立作答和回忆版答案一致的题。没有经过人工审核的都标了「待审」。', true)
          : null}
        {items.some((i) => i.mock)
          ? row(
              'file',
              '机构模拟题：',
              '各家培训机构自己出的模拟题/模考卷，不是真题。题干、选项、答案、解析都照录机构公开发布稿，没有改写；答案是机构答案。每道题都标了机构、期次和原文链接（题库里点题目上的标记可以核对），没有经过人工复核的一律标「待审」。',
              true,
            )
          : null}
        {row('trend', '考频：', '用同一批回忆版统计「哪一年考了哪一条」，由 AI 标注，没有经过人工核对，只能当参考。')}
        {row('lock', '你的资料：', '导入时发给模型处理，服务器不保存资料原文；生成的题库存在这台设备的浏览器里，登录后会同步到你的账号，别人看不到。请只导入你有权使用的资料。')}
      </ul>
    </Card>
  );
}
