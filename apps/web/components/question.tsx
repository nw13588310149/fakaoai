import type { ContentKp, ContentQuestion } from '@fakao/content';
import { highlight, nodeText, TYPE_HINT, TYPE_LABEL } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { Mindmap } from './mindmap';
import { Badge, Card, cx } from './ui';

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
        let look = 'bg-white ring-1 ring-slate-200 hover:bg-slate-50';
        let note = '';
        if (!done && chosen) look = 'bg-indigo-50 ring-2 ring-indigo-600';
        if (done) {
          if (o.correct && chosen) {
            look = 'bg-emerald-50 ring-2 ring-emerald-500';
            note = '选对了';
          } else if (o.correct) {
            look = 'bg-white outline-2 -outline-offset-2 outline-dashed outline-emerald-500';
            note = single ? '正确答案' : '该选没选';
          } else if (chosen) {
            look = 'bg-rose-50 ring-2 ring-rose-500';
            note = '选错了';
          } else {
            look = 'bg-white ring-1 ring-slate-200';
          }
        }
        const node = wrong && index ? nodeText(index.kp.get(o.kpId), o.nodeId) : '';
        const mark = question.type === 'judge' ? null : (
          <span
            className={cx(
              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-semibold',
              done ? (o.correct ? 'bg-emerald-600 text-white' : chosen ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-500') : chosen ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600',
            )}
          >
            {o.id}
          </span>
        );
        const body = (
          <>
            {mark}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-7 text-slate-900">{o.text}</span>
              {done ? (
                <span className="mt-1.5 block text-[13px] leading-6 text-slate-600">
                  {note ? <span className={cx('mr-2 font-semibold', wrong ? 'text-rose-700' : 'text-emerald-700')}>{note}</span> : null}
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
              <div className={cx('flex gap-3 rounded-2xl px-4 py-3', look)}>{body}</div>
            ) : (
              <button
                type="button"
                data-option
                role={single ? 'radio' : 'checkbox'}
                aria-checked={chosen}
                title={`按数字键 ${position + 1} 也能选`}
                onClick={() => onToggle?.(o.id)}
                className={cx('flex min-h-14 w-full gap-3 rounded-2xl px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600', look)}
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

/** 题干那一块：题型、提示、题干 */
export function Stem({ question, lead }: { question: ContentQuestion; lead?: string }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="indigo">{TYPE_LABEL[question.type]}</Badge>
        <span className="text-xs text-slate-500">{TYPE_HINT[question.type]}</span>
        <span className="ml-auto">
          <ReviewBadge review={question.review} />
        </span>
      </div>
      {lead ? <p className="mt-3 text-[13px] font-medium leading-6 text-indigo-700">{lead}</p> : null}
      <p className="mt-3 whitespace-pre-line text-[17px] font-medium leading-8 text-slate-900">{question.stem}</p>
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
        {title ? <span className="text-xs font-medium text-slate-500">{title}</span> : null}
        {tier ? <Badge>{tier.label}</Badge> : null}
        <span className="ml-auto">
          <ReviewBadge review={kp.review} />
        </span>
      </div>
      <h2 className="mt-2 text-xl font-bold leading-8 text-slate-900">{kp.title}</h2>
      <p className="mt-2 rounded-xl bg-indigo-50 px-4 py-3 text-[15px] leading-7 text-slate-800">{kp.summary}</p>
      {kp.mnemonic ? <p className="mt-2 text-sm leading-6 text-slate-600">口诀：{kp.mnemonic}</p> : null}
      <div className="mt-5">
        <Mindmap root={kp.mindmap} hit={marks.hit} path={marks.path} />
      </div>
      {kp.lawRefs.length ? (
        <details className="mt-5 rounded-xl bg-slate-50 px-4 py-3" open={openSource}>
          <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">法条原文（{kp.lawRefs.length} 条）</summary>
          <dl className="mt-3 space-y-3">
            {kp.lawRefs.map((ref) => (
              <div key={ref.law + ref.article}>
                <dt className="text-[13px] font-semibold text-slate-800">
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
        <details className="mt-5 rounded-xl bg-slate-50 px-4 py-3" open={openSource}>
          <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">你的资料原文（{kp.source.excerpt.length} 字）</summary>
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
