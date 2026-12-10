'use client';

import { useRef, useState } from 'react';
import type { ContentKp, ContentQuestion, QuestionOrigin } from '@fakao/content';
import { difficultyOf, DIFFICULTY_LABEL, highlight, nodeText, TYPE_HINT, TYPE_LABEL } from '@/lib/logic';
import type { DeckIndex } from '@/lib/logic';
import { Mindmap } from './mindmap';
import { Badge, cx, Icon, Tabs } from './ui';

/**
 * 机构模拟题的出处：机构名 + 套次，点得回原文。
 * 它和真题不是一个级别的东西：答案是机构给的，所以徽章文字必须带「机构」两个字，不能只写年份。
 */
function OriginBadge({ origin }: { origin: QuestionOrigin }) {
  const label = `${origin.institution ?? '机构'} · 模拟题`;
  const tip = [origin.series, origin.year ? `${origin.year} 年` : '', '题干与答案是机构给的，不是司法部答案；点开核对原文'].filter(Boolean).join('｜');
  return origin.url ? (
    <a href={origin.url} target="_blank" rel="noreferrer noopener" title={tip} className="inline-flex rounded-md outline-offset-2 hover:opacity-80">
      <Badge>{label}</Badge>
    </a>
  ) : (
    <span title={tip}>
      <Badge>{label}</Badge>
    </span>
  );
}

/** 没经过人工审核、或者是 AI 生成的内容，都要标出来，和审过的内容区分开 */
export function ReviewBadge({ review }: { review: { status: string; aiGenerated: boolean } }) {
  if (review.status === 'approved' && !review.aiGenerated) return null;
  const parts = [review.status === 'approved' ? '' : '待审', review.aiGenerated ? 'AI 生成' : ''].filter(Boolean);
  return <Badge tone="warn">{parts.join(' · ')}</Badge>;
}

interface OptionListProps {
  question: ContentQuestion;
  selected: string[];
  /** 交卷以后才有：判错的选项（该选没选、不该选却选了）。有它就是「已交卷」的样子 */
  misjudgedIds?: string[];
  /** 只是回看（收藏的题）：没有「我选了什么」，只标出正确答案 */
  answerOnly?: boolean;
  onToggle?: (id: string) => void;
}

/** 长按多久算「排除」。比系统长按菜单（约 500ms）早一点，免得先弹出菜单 */
const LONG_PRESS_MS = 420;
/** 手指挪动超过这么多像素就当成在滚动，不算长按 */
const LONG_PRESS_SLOP = 10;

/**
 * 选项。没交卷：点一下选中（朱砂红描边，字母圆圈变红，右边打勾）。
 * 排除法：长按（电脑上也可以右键）把一项划掉、变灰，再点一下恢复。只是做题时的草稿，
 * 不算作答、不存、不同步，换题就清空；被排除的项如果用键盘又选上了，按选中显示。
 * 交卷以后：对的绿、误选的红，每一项都用图标加文字说明（选对了 / 正确答案 / 漏选 / 误选），不只靠颜色。
 */
export function OptionList({ question, selected, misjudgedIds, answerOnly, onToggle }: OptionListProps) {
  const done = misjudgedIds !== undefined;
  const single = question.type === 'single' || question.type === 'judge';
  const [struck, setStruck] = useState<{ qid: string; ids: string[] }>({ qid: question.id, ids: [] });
  const eliminated = done || struck.qid !== question.id ? [] : struck.ids.filter((id) => !selected.includes(id));
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean }>({ x: 0, y: 0, fired: false });

  const setOut = (id: string, out: boolean) => {
    setStruck((prev) => {
      const ids = prev.qid === question.id ? prev.ids : [];
      return { qid: question.id, ids: out ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id) };
    });
  };
  /** 排除一项：已经选上的先取消选择 */
  const strike = (id: string) => {
    const out = !eliminated.includes(id);
    setOut(id, out);
    if (out && selected.includes(id)) onToggle?.(id);
    if (out && typeof navigator !== 'undefined') navigator.vibrate?.(12);
  };
  const cancelPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer);
    press.current.timer = undefined;
  };

  return (
    <>
    <ul className="space-y-2.5" role={single ? 'radiogroup' : 'group'} aria-label="选项">
      {question.options.map((o, position) => {
        const out = eliminated.includes(o.id);
        const chosen = selected.includes(o.id);
        let box = 'border-line bg-surface hover:border-line-strong';
        let letter = 'border-line-strong bg-surface text-ink-2';
        let note = '';
        let noteTone = '';
        let mark: 'check' | 'close' | null = null;
        if (!done && chosen) {
          box = 'border-brand bg-brand-soft';
          letter = 'border-brand bg-brand text-brand-fg';
          mark = 'check';
        }
        if (out) {
          box = 'border-line border-dashed bg-sunken opacity-55 hover:border-line-strong';
          letter = 'border-line bg-sunken text-ink-4 line-through';
          note = '已排除';
          noteTone = 'text-ink-4';
        }
        if (done) {
          if (o.correct && chosen) {
            box = 'border-ok bg-ok-soft';
            letter = 'border-ok bg-ok text-white';
            note = '选对了';
            noteTone = 'text-ok-ink';
            mark = 'check';
          } else if (o.correct) {
            box = 'border-ok border-dashed bg-surface';
            letter = 'border-ok bg-ok text-white';
            note = single || answerOnly ? '正确答案' : '漏选了';
            noteTone = 'text-ok-ink';
            mark = 'check';
          } else if (chosen) {
            box = 'border-bad bg-bad-soft';
            letter = 'border-bad bg-bad text-white';
            note = '误选了';
            noteTone = 'text-bad-ink';
            mark = 'close';
          } else {
            box = answerOnly ? 'border-line bg-surface' : 'border-line bg-surface opacity-70';
          }
        }
        const body = (
          <>
            <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold transition-[background-color,border-color,color,transform] duration-150', !done && chosen ? 'scale-105' : 'group-hover:border-ink-3', letter)}>{o.id}</span>
            <span className={cx('min-w-0 flex-1 pt-px text-[15px] leading-7 sm:text-base', out ? 'text-ink-3 line-through decoration-ink-3' : 'text-ink')}>{o.text}</span>
            {note ? <span className={cx('hidden shrink-0 pt-1 text-xs font-semibold sm:block', noteTone)}>{note}</span> : null}
            {mark ? (
              <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 animate-pop items-center justify-center rounded-full text-white', mark === 'close' ? 'bg-bad' : done ? 'bg-ok' : 'bg-brand')}>
                <Icon name={mark} className="h-3.5 w-3.5" />
                <span className="sr-only">{note || '已选'}</span>
              </span>
            ) : out ? (
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line text-ink-4">
                <Icon name="close" className="h-3.5 w-3.5" />
              </span>
            ) : !done ? (
              <kbd aria-hidden className="mt-0.5 hidden h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-line bg-sunken px-1.5 font-sans text-[11px] font-medium text-ink-4 lg:inline-flex">
                {position + 1}
              </kbd>
            ) : null}
          </>
        );
        return (
          <li key={o.id}>
            {done ? (
              <div data-option-done={o.id} className={cx('flex gap-3 rounded-xl border px-4 py-3.5', box)}>
                {body}
              </div>
            ) : (
              <button
                type="button"
                data-option
                data-eliminated={out ? '' : undefined}
                role={single ? 'radio' : 'checkbox'}
                aria-checked={chosen}
                aria-description={out ? '已排除，点一下恢复' : '长按可排除这一项'}
                title={out ? '已排除，点一下恢复' : `按数字键 ${position + 1} 或字母 ${o.id} 也能选；长按或右键排除`}
                onPointerDown={(e) => {
                  press.current.fired = false;
                  if (e.button !== 0) return;
                  cancelPress();
                  press.current.x = e.clientX;
                  press.current.y = e.clientY;
                  press.current.timer = setTimeout(() => {
                    press.current.timer = undefined;
                    press.current.fired = true;
                    strike(o.id);
                  }, LONG_PRESS_MS);
                }}
                onPointerMove={(e) => {
                  if (press.current.timer && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > LONG_PRESS_SLOP) cancelPress();
                }}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={(e) => {
                  // 手机长按会弹系统菜单、电脑右键会弹浏览器菜单：都拦下来，当成「排除」
                  e.preventDefault();
                  if (press.current.fired) return;
                  cancelPress();
                  press.current.fired = true;
                  strike(o.id);
                }}
                onClick={() => {
                  // 长按松手后浏览器还会补一个 click，吞掉它，免得刚排除又被选上
                  if (press.current.fired) {
                    press.current.fired = false;
                    return;
                  }
                  if (out) setOut(o.id, false);
                  else onToggle?.(o.id);
                }}
                className={cx('group flex min-h-14 w-full cursor-pointer select-none gap-3 rounded-xl border px-4 py-3.5 text-left transition-[border-color,background-color,box-shadow,transform,opacity] duration-150 [-webkit-touch-callout:none] [touch-action:manipulation] hover:shadow-card active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand', box)}
              >
                {body}
              </button>
            )}
          </li>
        );
      })}
    </ul>
    {!done && onToggle ? (
      <p className="mt-2.5 text-center text-xs text-ink-4" data-eliminate-hint>
        {eliminated.length ? `已排除 ${eliminated.length} 项，点一下可恢复` : '长按选项可排除（电脑上右键）'}
      </p>
    ) : null}
    </>
  );
}

/** 逐项解析：每个选项对还是错、为什么；判错的选项写明错在导图的哪一节 */
export function OptionAnalysis({ question, selected, misjudgedIds, index }: { question: ContentQuestion; selected: string[]; misjudgedIds: string[]; index?: DeckIndex }) {
  return (
    <ul className="space-y-1.5" data-analysis>
      {question.options.map((o, idx) => {
        const wrong = misjudgedIds.includes(o.id);
        const chosen = selected.includes(o.id);
        const node = wrong && index ? nodeText(index.kp.get(o.kpId), o.nodeId) : '';
        return (
          <li key={o.id} className={cx('flex animate-rise gap-3 rounded-lg px-3 py-2.5', o.correct ? 'bg-ok-soft' : wrong ? 'bg-bad-soft' : '')} style={{ animationDelay: `${idx * 45}ms` }}>
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', o.correct ? 'bg-ok text-white' : 'bg-sunken text-ink-2')}>{o.id}</span>
            <div className="min-w-0 flex-1 text-sm leading-6">
              <p className="text-ink">
                <strong className={cx('mr-1.5 font-semibold', o.correct ? 'text-ok-ink' : 'text-ink-2')}>{o.correct ? '正确。' : '错误。'}</strong>
                {o.why}
              </p>
              {wrong ? (
                <p className="mt-1 flex items-start gap-1.5 text-xs font-medium leading-5 text-bad-ink" data-option-node={node ? '' : undefined}>
                  <Icon name="closeCircle" className="mt-0.5 h-3.5 w-3.5" />
                  <span>
                    {chosen ? '你选了这一项' : question.type === 'single' || question.type === 'judge' ? '正确答案是这一项' : '你漏了这一项'}
                    {node && (chosen || (question.type !== 'single' && question.type !== 'judge')) ? `，错在：${node}` : ''}
                  </span>
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** 难度：三格条加文字。没人标过的写明是估算 */
export function DifficultyBadge({ question }: { question: ContentQuestion }) {
  const { level, estimated } = difficultyOf(question);
  const tip = estimated ? '按题型和题干长短估算的难度，不是按考生的正确率统计的' : '以法考客观题真题为准标的难度';
  return (
    <span title={tip} data-difficulty={level} data-estimated={estimated} className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md bg-sunken px-2 text-xs font-medium text-ink-2">
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3].map((n) => (
          <span key={n} className={cx('w-[3px] rounded-full', n <= level ? 'bg-ink-2' : 'bg-line-strong')} style={{ height: 4 + n * 3 }} />
        ))}
      </span>
      {DIFFICULTY_LABEL[level]}
      {estimated ? <span className="text-ink-4">· 估</span> : null}
      <span className="sr-only">{`难度：${DIFFICULTY_LABEL[level]}${estimated ? '（估算）' : ''}`}</span>
    </span>
  );
}

export function Stem({ question, lead }: { question: ContentQuestion; lead?: string }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">{TYPE_LABEL[question.type]}</Badge>
        <DifficultyBadge question={question} />
        <span className="text-xs text-ink-3">{TYPE_HINT[question.type]}</span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          {question.origin?.kind === 'recall' ? (
            <span data-origin>
              <Badge>{question.origin.year} 年真题 · 回忆版</Badge>
            </span>
          ) : null}
          {question.origin?.kind === 'mock' ? (
            <span data-origin data-mock-origin>
              <OriginBadge origin={question.origin} />
            </span>
          ) : null}
          <ReviewBadge review={question.review} />
        </span>
      </div>
      {lead ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-sunken px-3 py-2 text-[13px] leading-5 text-ink-2">
          <Icon name="refresh" className="mt-0.5 h-3.5 w-3.5 text-ink-3" />
          {lead}
        </p>
      ) : null}
      <p className="mt-4 whitespace-pre-line text-[17px] font-semibold leading-8 text-ink sm:text-lg sm:leading-8">{question.stem}</p>
    </div>
  );
}

/** 法条原文、考生自己资料的原文 */
export function Sources({ kp }: { kp: ContentKp }) {
  return (
    <div className="space-y-2.5" data-sources>
      {kp.lawRefs.map((ref) => (
        <div key={ref.law + ref.article} className="rounded-xl border border-line px-4 py-3">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-ink">
            <Icon name="scale" className="h-4 w-4" />
            《{ref.law}》{ref.article}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-ink-2">{ref.text ?? '（没有附原文）'}</p>
        </div>
      ))}
      {kp.source.excerpt ? (
        <div className="rounded-xl border border-line px-4 py-3">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Icon name="file" className="h-4 w-4 text-ink-3" />
            你的资料原文（{kp.source.excerpt.length} 字）
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-ink-2">{kp.source.excerpt}</p>
        </div>
      ) : null}
    </div>
  );
}

interface KpProps {
  kp: ContentKp;
  /** 要在导图上标红的节点（判错的选项对应的） */
  nodeIds: string[];
  index: DeckIndex;
  /** 标题上方的小字：「失分考点」「关联考点」 */
  eyebrow?: string;
  /** 一打开就看原文 */
  openSource?: boolean;
  /** 不显示标题（调用的地方自己有标题） */
  bare?: boolean;
}

/** 考点卡的内容：一句话结论、口诀、导图和原文（分两页签） */
export function KpBody({ kp, nodeIds, index, eyebrow, openSource, bare }: KpProps) {
  const marks = highlight(kp, nodeIds);
  const tier = index.tier.get(kp.tier);
  const hasSource = kp.lawRefs.length > 0 || Boolean(kp.source.excerpt);
  const [tab, setTab] = useState<'map' | 'source'>(openSource && hasSource ? 'source' : 'map');
  return (
    <div data-kp-body={kp.id}>
      {bare ? null : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {eyebrow ? <Badge tone="bad">{eyebrow}</Badge> : null}
            {kp.group ? <Badge>{kp.group}</Badge> : null}
            {tier ? <Badge>{tier.label}</Badge> : null}
            <span className="ml-auto">
              <ReviewBadge review={kp.review} />
            </span>
          </div>
          <h3 className="mt-2 text-lg font-bold leading-7 text-ink">{kp.title}</h3>
        </>
      )}

      <div className={cx('rounded-xl border-l-[3px] border-brand bg-sunken/70 px-4 py-3', bare ? '' : 'mt-3')}>
        <p className="text-xs font-semibold text-ink-3">一句话结论</p>
        <p className="mt-1 text-[15px] leading-7 text-ink">{kp.summary}</p>
      </div>

      {kp.mnemonic ? (
        <p className="mt-2.5 flex items-start gap-2 rounded-xl bg-gold-soft px-4 py-2.5 text-sm leading-6 text-gold-ink">
          <Icon name="lightbulb" className="mt-1 h-4 w-4" />
          <span>
            <strong className="font-semibold">口诀：</strong>
            {kp.mnemonic}
          </span>
        </p>
      ) : null}

      {hasSource ? (
        <div className="mt-4">
          <Tabs
            label="考点内容"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'map', label: '结构导图' },
              { id: 'source', label: kp.lawRefs.length ? `法条原文（${kp.lawRefs.length}）` : '资料原文' },
            ]}
          />
          <div className="mt-4">{tab === 'map' ? <Mindmap root={kp.mindmap} hit={marks.hit} path={marks.path} /> : <Sources kp={kp} />}</div>
        </div>
      ) : (
        <div className="mt-4">
          <Mindmap root={kp.mindmap} hit={marks.hit} path={marks.path} />
        </div>
      )}
    </div>
  );
}
