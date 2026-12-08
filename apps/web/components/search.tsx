'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import { searchDeck } from '@/lib/record';
import type { SearchHit } from '@/lib/record';
import { cx, Dialog, Icon, inputClass } from './ui';
import type { IconName } from './ui';

interface LawHit {
  lawId: string;
  law: string;
  no: number;
  label: string;
  text: string;
}

interface SearchProps {
  deck: ContentDeck | null;
  onClose: () => void;
  onKp: (kpId: string) => void;
  onQuestion: (kpId: string, questionId: string) => void;
  onLaw: (lawId: string) => void;
}

/**
 * 全局搜索：考点和题目在正在练的这份题库里搜（浏览器里直接算），法条在法库里搜（调 /api/search）。
 * 设计稿的首页顶部有搜索框；这里做成一个对话框，哪个页面都能用 Ctrl+K 打开。
 */
export function SearchDialog({ deck, onClose, onKp, onQuestion, onLaw }: SearchProps) {
  const [query, setQuery] = useState('');
  const [laws, setLaws] = useState<LawHit[] | null>(null);
  const [lawState, setLawState] = useState<'idle' | 'loading' | 'error'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const word = query.trim();

  /* 对话框打开时会把焦点放到它的第一个按钮（关闭）上，稍等一下再把焦点拿到输入框 */
  useEffect(() => {
    const timer = window.setTimeout(() => input.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

  const local = useMemo(() => (deck ? searchDeck(deck, word) : { kps: [], questions: [] }), [deck, word]);

  /* 法条要问服务器：停手 300 毫秒再发，新的词发出去以后旧的结果不要 */
  useEffect(() => {
    if (word.length < 2) {
      setLaws(null);
      setLawState('idle');
      return;
    }
    let alive = true;
    setLawState('loading');
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(word)}`)
        .then((res) => (res.ok ? (res.json() as Promise<{ results: LawHit[] }>) : Promise.reject(new Error('bad'))))
        .then((data) => {
          if (!alive) return;
          setLaws(data.results.slice(0, 6));
          setLawState('idle');
        })
        .catch(() => {
          if (!alive) return;
          setLaws(null);
          setLawState('error');
        });
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [word]);

  const nothingLocal = word.length > 0 && !local.kps.length && !local.questions.length;

  return (
    <Dialog title="搜索" onClose={onClose} wide tall>
      <div className="relative" data-search>
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-4" />
        <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜考点、题目、法条" aria-label="搜索" maxLength={40} className={cx(inputClass, 'h-12 pl-10 text-base')} />
      </div>

      <div className="mt-4 space-y-5" aria-live="polite">
        {!word ? <p className="py-6 text-center text-sm leading-6 text-ink-3">考点和题目在正在练的题库里搜，法条在法库里搜。多个词用空格隔开。</p> : null}

        {nothingLocal ? (
          <p className="px-1 text-[13px] leading-6 text-ink-3" data-search-empty>
            {deck ? '这份题库里没有搜到考点和题目。' : '还没有题库，只能搜法条。'}
            {word.length < 2 ? '法条至少要打两个字。' : ''}
          </p>
        ) : null}
        <Group title="考点" icon="target" hits={local.kps} onPick={(h) => onKp(h.id)} />
        <Group title="题目" icon="listChecks" hits={local.questions} onPick={(h) => onQuestion(h.kpId, h.id)} />

        {word.length >= 2 ? (
          <section data-search-group="law">
            <GroupTitle icon="scale">法条</GroupTitle>
            {lawState === 'loading' ? <p className="px-1 text-[13px] text-ink-3">正在搜法条……</p> : null}
            {lawState === 'error' ? <p className="px-1 text-[13px] text-warn-ink">法条没搜成，检查一下网络再试。</p> : null}
            {lawState === 'idle' && laws && !laws.length ? <p className="px-1 text-[13px] text-ink-3">法库里没有搜到。</p> : null}
            {laws?.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {laws.map((hit) => (
                  <li key={`${hit.lawId}-${hit.no}`}>
                    <Row title={`${hit.law} ${hit.label}`} sub={hit.text} onClick={() => onLaw(hit.lawId)} data-search-hit="law" />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

      </div>
    </Dialog>
  );
}

function GroupTitle({ icon, children }: { icon: IconName; children: string }) {
  return (
    <h3 className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-semibold text-ink-2">
      <Icon name={icon} className="h-4 w-4 text-ink-4" />
      {children}
    </h3>
  );
}

function Group({ title, icon, hits, onPick }: { title: string; icon: IconName; hits: SearchHit[]; onPick: (hit: SearchHit) => void }) {
  if (!hits.length) return null;
  return (
    <section data-search-group={hits[0].kind}>
      <GroupTitle icon={icon}>{title}</GroupTitle>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {hits.map((hit) => (
          <li key={hit.id}>
            <Row title={hit.title} sub={hit.sub} onClick={() => onPick(hit)} data-search-hit={hit.kind} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ title, sub, onClick, ...rest }: { title: string; sub: string; onClick: () => void } & Record<`data-${string}`, unknown>) {
  return (
    <button type="button" onClick={onClick} {...rest} className="group flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium leading-6 text-ink">{title}</span>
        {sub ? <span className="line-clamp-1 text-xs leading-5 text-ink-3">{sub}</span> : null}
      </span>
      <Icon name="next" className="h-4 w-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}
