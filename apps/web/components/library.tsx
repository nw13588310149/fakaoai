'use client';

import { useState } from 'react';
import { totals } from '@/lib/logic';
import type { Saved } from '@/lib/progress-store';
import { formatRoute } from '@/lib/route';
import { ExamCard, LawEntry } from './law';
import { Badge, Button, buttonClass, Card, Dialog, Icon, Page, PageTitle, ProgressBar } from './ui';

/** 资料页上的一份题库：公共题库只有清单上的信息（内容要闯的时候才取），自己的题库按内容算出来 */
export interface DeckItem {
  id: string;
  title: string;
  blurb: string;
  kps: number;
  questions: number;
  pending: boolean;
  /** 题目是回忆版真题 */
  recall: boolean;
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

/** 资料页：公共题库和自己导入的题库都在这里，可以切换、删除、再导入一份；下面是法条库和考试信息 */
export function Library({ items, activeId, progressOf, onSwitch, onDelete }: LibraryProps) {
  const [deleting, setDeleting] = useState<DeckItem | null>(null);
  return (
    <Page>
      <PageTitle title="资料" sub="选一份题库来闯，或者导入你自己的资料。" />

      <div className="space-y-4">
        {items.map((item) => {
          const active = item.id === activeId;
          const saved = progressOf(item.id);
          const sum = saved ? totals(saved.round) : null;
          return (
            <Card key={item.id} accent={active ? 'indigo' : 'none'}>
              <div data-deck={item.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.mine ? 'indigo' : 'slate'}>{item.mine ? '我的资料' : '公共题库'}</Badge>
                  {item.recall ? <Badge tone="violet">真题 · 回忆版</Badge> : null}
                  {item.pending ? <Badge tone="amber">待审 · AI 生成</Badge> : null}
                  {active ? <span className="ml-auto text-xs font-extrabold text-indigo-700">正在闯</span> : null}
                </div>
                <h2 className="mt-2 text-lg font-extrabold leading-7 text-slate-900">{item.title}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {item.kps} 个考点，{item.questions} 道题。{item.mine ? '只存在这台设备上。' : item.blurb}
                </p>
                {sum ? (
                  <div className="mt-3">
                    <ProgressBar done={sum.done} total={sum.total} tone={sum.left ? 'indigo' : 'emerald'} />
                    <p className="mt-1.5 text-xs font-semibold text-slate-500">
                      第 {saved?.round.round} 轮，已消灭 {sum.done} / {sum.total}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">还没开始闯。</p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  {active ? (
                    <a href={formatRoute({ name: 'today' })} className={buttonClass('secondary', 'sm')}>
                      回地图
                    </a>
                  ) : (
                    <Button size="sm" onClick={() => onSwitch(item.id)}>
                      闯这一份
                    </Button>
                  )}
                  {item.mine ? (
                    <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setDeleting(item)}>
                      删除
                    </Button>
                  ) : null}
                </div>
              </div>
            </Card>
          );
        })}

        <section data-import-entry className="rounded-3xl border-2 border-dashed border-slate-300 p-5 sm:p-6">
          <h2 className="text-lg font-extrabold leading-7 text-slate-900">导入我的资料</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">把自己的笔记、讲义里的文字贴进来（或者传 .txt、.md、.docx），AI 按资料里的原话切考点、出题，生成一份只有你自己能看到的题库。</p>
          <a href={formatRoute({ name: 'import' })} className={buttonClass('primary', 'md', 'mt-4')}>
            <Icon name="plus" />
            导入资料
          </a>
        </section>

        <LawEntry />
        <ExamCard />

        <Card>
          <h2 className="text-base font-extrabold text-slate-900">资料从哪来</h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
            {items.some((i) => !i.mine && !i.recall) ? (
              <li>
                <span className="font-bold text-slate-900">样本题库：</span>按公开的法条原文出的原创题，每个考点都附条文原文。
              </li>
            ) : null}
            {items.some((i) => i.recall) ? (
              <li data-recall-note>
                <span className="font-bold text-slate-900">真题（回忆版）：</span>法考真题和答案官方不公布。题干和答案来自公开流传的考生回忆版，可能和原卷有出入；考点卡和每个选项的解析由 AI 写，只收了 AI 独立作答和回忆版答案一致的题。没有经过人工审核的都标了「待审」。
              </li>
            ) : null}
            <li>
              <span className="font-bold text-slate-900">考频：</span>用同一批回忆版统计「哪一年考了哪一条」，由 AI 标注，没有经过人工核对，只能当参考。
            </li>
            <li>
              <span className="font-bold text-slate-900">你的资料：</span>导入时发给模型处理，服务器不保存；生成的题库只存在这台设备的浏览器里，别人看不到。请只导入你有权使用的资料。
            </li>
          </ul>
        </Card>
      </div>

      {deleting ? (
        <Dialog title="删除这份题库？" onClose={() => setDeleting(null)}>
          <p className="text-[15px] leading-7 text-slate-700">
            「{deleting.title}」的 {deleting.kps} 个考点、{deleting.questions} 道题，连同它的进度和错题本，都会从这台设备上删掉，不能恢复。经验值和成就不受影响。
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
