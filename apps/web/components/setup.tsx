'use client';
/*
 * 制定学习计划（刷题前先定）：选方向 → 选刷题顺序 → 选每天练多少。
 * 每一步选完，下面实时写出每天几个考点、约几道题、几组、几分钟，按这个节奏哪天练完、赶不赶得上考试。确认后直接开始刷。
 * 计算都在 lib/study-setup.ts（有测试），这里只负责摆出来。
 */
import { useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import type { BoardStat, SubjectStat, Suggestion } from '@/lib/focus';
import type { Settings } from '@/lib/progress-store';
import { allPlans, dateText, PACE_LABEL, questionsPerKp, REVIEW_DAYS, SORT_MODES } from '@/lib/study-setup';
import type { DailyPlan, Pace, SortMode, StudySetup } from '@/lib/study-setup';
import { FocusPicker } from './home';
import { ActionBar, Button, Card, Notice, Page, PageTitle, SectionTitle, Segmented } from './ui';

export interface SetupProps {
  deck: ContentDeck | null;
  boards: BoardStat[];
  suggestion: Suggestion | null;
  subjects: SubjectStat[];
  subjectHint: { subject: string; label: string } | null;
  focus: string | null;
  onFocus: (subject: string | null) => void;
  onBoard: (deckId: string) => void;
  settings: Settings;
  examDays: number | null;
  now: number;
  /** 这份题库上次定的计划；第一次定是 null */
  initial: StudySetup | null;
  /** 已经开过轮：按钮写「按新计划继续」 */
  started: boolean;
  onConfirm: (setup: StudySetup) => void;
}

function spareText(p: DailyPlan): string {
  if (p.spare === null) return '还没有考试日期，按这个节奏排';
  if (p.days === 0) return '这个方向已经都掌握了';
  if (p.spare < 0) return `考试前练不完，还差 ${-p.spare} 天的量`;
  return `练完离考试还有 ${p.spare} 天，留给抽查和模拟考`;
}

export function Setup({ deck, boards, suggestion, subjects, subjectHint, focus, onFocus, onBoard, settings, examDays, now, initial, started, onConfirm }: SetupProps) {
  const [sort, setSort] = useState<SortMode>(initial?.sort ?? 'errors');
  const [pace, setPace] = useState<Pace>(initial?.pace ?? 'auto');

  if (!deck) {
    return (
      <Page>
        <PageTitle title="制定学习计划" back={{ href: '#/', label: '今日' }} />
        <Notice tone="info">题库还在加载，稍等一下。</Notice>
      </Page>
    );
  }

  const subject = focus ? subjects.find((s) => s.title === focus) ?? null : null;
  const left = subject ? subject.left : boards.find((b) => b.id === deck.id)?.left ?? deck.kps.length;
  const perKp = questionsPerKp(deck, deck.tiers, subject ? new Set(subject.kpIds) : null);
  const plans = allPlans({ left, perKp, examDays, sessionSize: settings.sessionSize, now });
  const plan = plans.find((p) => p.pace === pace) ?? plans[0];
  const scopeLabel = subject ? subject.title : deck.title;

  const confirm = (): void => onConfirm({ v: 1, deckId: deck.id, subject: subject?.title ?? null, sort, pace, at: now });

  return (
    <Page withBar>
      <PageTitle title="制定学习计划" sub="先定好练什么、怎么练、每天练多少，之后每天打开就直接刷。随时可以回来改。" back={{ href: '#/', label: '今日' }} />

      <div className="grid gap-5">
        <Card data-setup="focus">
          <SectionTitle title="1 · 练哪个方向" />
          <FocusPicker deckId={deck.id} boards={boards} suggestion={suggestion} subjects={subjects} subjectHint={subjectHint} focus={focus} onFocus={onFocus} onBoard={onBoard} />
          <p className="mt-3 text-[13px] text-ink-2">
            「{scopeLabel}」还有 <b className="text-ink">{left}</b> 个考点没掌握，平均每个考点约做 {perKp} 道题（按过关要求估，答错要重做）。
          </p>
        </Card>

        <Card data-setup="sort">
          <SectionTitle title="2 · 按什么顺序刷" />
          <Segmented label="刷题顺序" value={sort} options={SORT_MODES.map((m) => ({ value: m.value, label: m.label }))} onChange={setSort} />
          <p className="mt-2 text-[13px] text-ink-2">{SORT_MODES.find((m) => m.value === sort)?.hint}</p>
        </Card>

        <Card data-setup="pace">
          <SectionTitle title="3 · 每天练多少" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="每天练多少">
            {plans.map((p) => {
              const on = p.pace === pace;
              return (
                <button
                  key={p.pace}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-pace={p.pace}
                  onClick={() => setPace(p.pace)}
                  className={`rounded-xl border p-3 text-left transition ${on ? 'border-brand bg-brand/5 ring-1 ring-brand' : 'border-line hover:border-ink-3'}`}
                >
                  <span className="block text-[13px] font-medium text-ink">{PACE_LABEL[p.pace]}</span>
                  <span className="mt-1 block text-[20px] font-semibold text-ink">
                    {p.kpsPerDay}<span className="ml-0.5 text-[12px] font-normal text-ink-2"> 个考点/天</span>
                  </span>
                  <span className="mt-1 block text-[12px] text-ink-2">约 {p.questions} 道 · {p.minutes} 分钟</span>
                  <span className={`mt-0.5 block text-[12px] ${p.spare !== null && p.spare < 0 ? 'text-bad' : 'text-ink-3'}`}>{p.days ? `${dateText(p.finishAt)}练完` : '已练完'}</span>
                </button>
              );
            })}
          </div>
          {pace === 'auto' && examDays !== null && examDays > REVIEW_DAYS * 2 ? (
            <p className="mt-2 text-[12px] text-ink-3">按考试日期算时，考前先留出 {REVIEW_DAYS} 天做抽查和模拟考。</p>
          ) : null}
        </Card>

        <Card data-setup="summary">
          <SectionTitle title="你的计划" />
          {plan.days === 0 ? (
            <p className="text-[14px] text-ink">「{scopeLabel}」的考点都掌握了，换个方向再定计划吧。</p>
          ) : (
            <ul className="grid gap-1.5 text-[14px] text-ink">
              <li>方向：{scopeLabel}，{SORT_MODES.find((m) => m.value === sort)?.label}</li>
              <li>
                每天：掌握 <b>{plan.kpsPerDay}</b> 个考点，约 <b>{plan.questions}</b> 道题，分 {plan.sessions} 组（每组 {settings.sessionSize} 道），约 {plan.minutes} 分钟
              </li>
              <li>
                预计：{plan.days} 天，{dateText(plan.finishAt)}练完。{spareText(plan)}
              </li>
            </ul>
          )}
          {plan.spare !== null && plan.spare < 0 ? (
            <Notice tone="warn" className="mt-3">
              按「{PACE_LABEL[plan.pace]}」考试前练不完，可以换「按考试日期」或「冲刺」，或者先只练一个科目。
            </Notice>
          ) : null}
          <p className="mt-3 text-[12px] text-ink-3">题量是估算：确定答对才算过关，答错的考点要多做几道。</p>
        </Card>
      </div>

      <ActionBar>
        <Button className="w-full" size="lg" disabled={plan.days === 0} onClick={confirm} data-setup="confirm">
          {started ? '按这个计划继续练' : '确认，开始刷题'}
        </Button>
      </ActionBar>
    </Page>
  );
}
