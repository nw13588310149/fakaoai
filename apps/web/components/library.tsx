'use client';

import { useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import { totals } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { ExamCard, LawEntry } from './law';
import { Badge, Button, Card, cx, Dialog, Icon, Page, PageTitle, ProgressBar } from './ui';

interface LibraryProps {
  decks: ContentDeck[];
  activeId: string | null;
  /** 某份题库存着的进度，没有返回 null */
  progressOf: (deckId: string) => Saved | null;
  onSwitch: (deckId: string) => void;
  onDelete: (deckId: string) => void;
}

const importLink =
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-[15px] font-medium text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

/** 资料页：公共题库和自己导入的题库都在这里，可以切换、删除、再导入一份 */
export function Library({ decks, activeId, progressOf, onSwitch, onDelete }: LibraryProps) {
  const [deleting, setDeleting] = useState<ContentDeck | null>(null);
  return (
    <Page>
      <PageTitle title="资料" sub="公共题库，和你自己导入的资料。" />

      <div className="space-y-4">
        {decks.map((deck) => {
          const active = deck.id === activeId;
          const mine = deck.visibility === 'private';
          const saved = progressOf(deck.id);
          const sum = saved ? totals(saved.round) : null;
          const pending = deck.kps.some((k) => k.review.status !== 'approved') || deck.questions.some((q) => q.review.status !== 'approved');
          return (
            <Card key={deck.id} accent={active ? 'indigo' : 'none'}>
              <div data-deck={deck.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={mine ? 'indigo' : 'slate'}>{mine ? '我的资料' : '公共题库'}</Badge>
                  {pending ? <Badge tone="amber">待审 · AI 生成</Badge> : null}
                  {active ? <span className="ml-auto text-xs font-semibold text-indigo-700">正在刷</span> : null}
                </div>
                <h2 className="mt-2 text-lg font-bold leading-7 text-slate-900">{deck.title}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {deck.kps.length} 个考点，{deck.questions.length} 道题
                  {mine ? '。只存在这台设备上。' : `。依据：${deck.lawVersion}`}
                </p>
                {sum ? (
                  <div className="mt-3">
                    <ProgressBar done={sum.done} total={sum.total} tone={sum.left ? 'indigo' : 'emerald'} />
                    <p className="mt-1.5 text-xs text-slate-500">
                      第 {saved?.round.round} 轮，已消灭 {sum.done} / {sum.total}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">还没开始刷。</p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  {active ? (
                    <a href={formatRoute({ name: 'today' })} className="inline-flex h-9 items-center rounded-xl bg-white px-3 text-sm font-medium text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
                      去刷题
                    </a>
                  ) : (
                    <Button size="sm" onClick={() => onSwitch(deck.id)}>
                      刷这一份
                    </Button>
                  )}
                  {mine ? (
                    <Button size="sm" variant="danger" onClick={() => setDeleting(deck)}>
                      删除
                    </Button>
                  ) : null}
                </div>
              </div>
            </Card>
          );
        })}

        <section data-import-entry className="rounded-2xl border-2 border-dashed border-slate-300 p-5 sm:p-6">
          <h2 className="text-lg font-bold leading-7 text-slate-900">导入我的资料</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            把自己的笔记、讲义里的文字贴进来（或者传 .txt、.md、.docx），AI 按资料里的原话切考点、出题，生成一份只有你自己能看到的题库。
          </p>
          <a href={formatRoute({ name: 'import' })} className={cx(importLink, 'mt-4')}>
            <Icon name="plus" />
            导入资料
          </a>
        </section>

        <LawEntry />
        <ExamCard />

        <Card>
          <h2 className="text-base font-bold text-slate-900">资料从哪来</h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
            <li>
              <span className="font-semibold text-slate-900">公共题库：</span>只用公开的法条原文和我们自己出的题，每个考点都附条文原文。不收录培训机构的讲义，也不收录考生回忆版真题的题目原文。
            </li>
            <li>
              <span className="font-semibold text-slate-900">考频：</span>法考真题官方不公布。我们只用公开流传的考生回忆版统计「哪一年考了哪一条」，由 AI 标注，没有经过人工核对，只能当参考。
            </li>
            <li>
              <span className="font-semibold text-slate-900">你的资料：</span>导入时发给模型处理，服务器不保存；生成的题库只存在这台设备的浏览器里，别人看不到。请只导入你有权使用的资料。
            </li>
          </ul>
        </Card>
      </div>

      {deleting ? (
        <Dialog title="删除这份题库？" onClose={() => setDeleting(null)}>
          <p className="text-[15px] leading-7 text-slate-700">
            「{deleting.title}」的 {deleting.kps.length} 个考点、{deleting.questions.length} 道题，连同它的刷题进度，都会从这台设备上删掉，不能恢复。
          </p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleting(null)}>
              不删
            </Button>
            <Button
              variant="danger"
              className="flex-1"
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
