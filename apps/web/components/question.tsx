import type { ContentKp, ContentQuestion } from '@fakao/content';
import { highlight, nodeText, TYPE_HINT, TYPE_LABEL } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { Mindmap } from './mindmap';
import { Badge, Card, cx, Icon } from './ui';

/** 还没经过人工审核、或者是 AI 生成的内容，要标出来 */
export function ReviewBadge({ review }: { review: { status: string; aiGenerated: boolean } }) {
  if (review.status === 'approved' && !review.aiGenerated) return null;
  const parts = [review.status === 'approved' ? '' : '待审', review.aiGenerated ? 'AI 生成' : ''].filter(Boolean);
  return <Badge tone="amber">{parts.join(' · ')}</Badge>;
}

interface OptionListProps {
  question: ContentQuestion;
  selected: string[];
  /** 传了 misjudgedIds 就是已经交卷：锁定选项，标出对错，显示每个选项为什么对或错 */
  misjudgedIds?: string[];
  /** 交卷以后用：在判错的选项下面写明它考的是导图上的哪一节 */
  index?: DeckIndex;
  onToggle?: (id: string) => void;
}

export function OptionList({ question, selected, misjudgedIds, index, onToggle }: OptionListProps) {
  const done = misjudgedIds !== undefined;
  const single = question.type === 'single' || question.type === 'judge';
  return (
    <ul className="space-y-3" role={single ? 'radiogroup' : 'group'} aria-label="选项">
      {question.options.map((o, position) => {
        const chosen = selected.includes(o.id);
        const wrong = done && misjudgedIds.includes(o.id);
        let look = 'border-slate-200 bg-white shadow-[0_3px_0_0_#e2e8f0] hover:bg-slate-50 active:translate-y-[2px] active:shadow-[0_1px_0_0_#e2e8f0]';
        let badge = 'border-slate-200 bg-white text-slate-500';
        let note = '';
        if (!done && chosen) {
          look = 'border-indigo-500 bg-indigo-50 shadow-[0_3px_0_0_#a5b4fc] active:translate-y-[2px] active:shadow-[0_1px_0_0_#a5b4fc]';
          badge = 'border-indigo-500 bg-indigo-600 text-white';
        }
        if (done) {
          if (o.correct && chosen) {
            look = 'border-emerald-400 bg-emerald-50';
            badge = 'border-emerald-500 bg-emerald-500 text-white';
            note = '选对了';
          } else if (o.correct) {
            look = 'border-dashed border-emerald-400 bg-white';
            badge = 'border-emerald-500 bg-emerald-500 text-white';
            note = single ? '正确答案' : '该选没选';
          } else if (chosen) {
            look = 'border-rose-400 bg-rose-50';
            badge = 'border-rose-500 bg-rose-500 text-white';
            note = '选错了';
          } else {
            look = 'border-slate-200 bg-white';
          }
        }
        const node = wrong && index ? nodeText(index.kp.get(o.kpId), o.nodeId) : '';
        const mark = (
          <span className={cx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 text-sm font-extrabold', badge)}>
            {done && o.correct ? <Icon name="check" className="h-4 w-4" /> : done && chosen ? <Icon name="close" className="h-4 w-4" /> : o.id}
          </span>
        );
        const body = (
          <>
            {mark}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium leading-7 text-slate-900">{o.text}</span>
              {done ? (
                <span className="mt-1.5 block text-[13px] leading-6 text-slate-600">
                  {note ? <span className={cx('mr-2 font-bold', wrong ? 'text-rose-700' : 'text-emerald-700')}>{note}</span> : null}
                  {o.why}
                </span>
              ) : null}
              {node ? (
                <span data-option-node className="mt-2 block rounded-lg bg-rose-100/70 px-2.5 py-1.5 text-xs leading-5 text-rose-900">
                  错在导图的这一节：{node}
                </span>
              ) : null}
            </span>
          </>
        );
        return (
          <li key={o.id}>
            {done ? (
              <div className={cx('flex gap-3 rounded-2xl border-2 px-4 py-3', look)}>{body}</div>
            ) : (
              <button
                type="button"
                data-option
                role={single ? 'radio' : 'checkbox'}
                aria-checked={chosen}
                title={`按数字键 ${position + 1} 也能选`}
                onClick={() => onToggle?.(o.id)}
                className={cx('flex min-h-14 w-full gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-[transform,box-shadow,background-color] duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600', look)}
              >
                {body}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 题干那一块：题型、出处、提示、题干 */
export function Stem({ question, lead }: { question: ContentQuestion; lead?: string }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="indigo">{TYPE_LABEL[question.type]}</Badge>
        <span className="text-xs text-slate-500">{TYPE_HINT[question.type]}</span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          {question.origin?.kind === 'recall' ? (
            <span data-origin>
              <Badge tone="violet">{question.origin.year} 真题 · 回忆版</Badge>
            </span>
          ) : null}
          <ReviewBadge review={question.review} />
        </span>
      </div>
      {lead ? <p className="mt-3 text-[13px] font-bold leading-6 text-indigo-700">{lead}</p> : null}
      <p className="mt-3 whitespace-pre-line text-[17px] font-semibold leading-8 text-slate-900">{question.stem}</p>
    </div>
  );
}

interface KpProps {
  kp: ContentKp;
  /** 要标红的导图节点 */
  nodeIds: string[];
  index: DeckIndex;
  title?: string;
  /** 原文（法条或考生自己的资料）一开始就展开 */
  openSource?: boolean;
}

/** 急救卡的内容：这个考点的一句话结论、标红失分节点的导图、法条原文或考生资料的原文 */
export function KpBody({ kp, nodeIds, index, title, openSource }: KpProps) {
  const marks = highlight(kp, nodeIds);
  const tier = index.tier.get(kp.tier);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {title ? <span className="text-xs font-bold text-slate-500">{title}</span> : null}
        {kp.group ? <Badge tone="indigo">{kp.group}</Badge> : null}
        {tier ? <Badge>{tier.label}</Badge> : null}
        <span className="ml-auto">
          <ReviewBadge review={kp.review} />
        </span>
      </div>
      <h2 className="mt-2 text-xl font-extrabold leading-8 text-slate-900">{kp.title}</h2>
      <p className="mt-2 rounded-2xl bg-indigo-50 px-4 py-3 text-[15px] leading-7 text-slate-800">{kp.summary}</p>
      {kp.mnemonic ? <p className="mt-2 text-sm leading-6 text-slate-600">口诀：{kp.mnemonic}</p> : null}
      <div className="mt-5">
        <Mindmap root={kp.mindmap} hit={marks.hit} path={marks.path} />
      </div>
      {kp.lawRefs.length ? (
        <details className="mt-5 rounded-2xl bg-slate-50 px-4 py-3" open={openSource}>
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-700">法条原文（{kp.lawRefs.length} 条）</summary>
          <dl className="mt-3 space-y-3">
            {kp.lawRefs.map((ref) => (
              <div key={ref.law + ref.article}>
                <dt className="text-[13px] font-bold text-slate-800">
                  {ref.law}
                  {ref.article}
                </dt>
                <dd className="mt-1 whitespace-pre-line text-[13px] leading-6 text-slate-600">{ref.text ?? '（没有附原文）'}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {kp.source.excerpt ? (
        <details className="mt-5 rounded-2xl bg-slate-50 px-4 py-3" open={openSource}>
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-700">你的资料原文（{kp.source.excerpt.length} 字）</summary>
          <p className="mt-3 whitespace-pre-line text-[13px] leading-6 text-slate-600">{kp.source.excerpt}</p>
        </details>
      ) : null}
    </>
  );
}

export function KpCard(props: KpProps) {
  return (
    <Card>
      <KpBody {...props} />
    </Card>
  );
}
