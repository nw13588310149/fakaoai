'use client';

import { useEffect, useRef, useState } from 'react';
import type { ContentKp, ContentQuestion } from '@fakao/content';
/* 只引入类型：lib/tutor.ts 里有给模型的提示词，不要打进浏览器的代码 */
import type { ChatMessage } from '@/lib/tutor';
import { Badge, cx, FOCUS, Icon, Notice, Skeleton } from './ui';

export interface TutorStatus {
  enabled: boolean;
  provider: string;
  model: string;
  filing: string;
  dailyLimit: number;
  /** 问一次扣几个问答点 */
  askCost: number;
  /** 打开页面时我还剩多少问答点 */
  points: number | null;
  /** 一次提问最多多少字 */
  questionChars: number;
}

/* 最近一次知道的问答点余额：问过以后服务器会告诉还剩多少，换一道题再打开追问时接着用这个数 */
let knownPoints: number | null = null;

/* 开没开通只问一次服务端，整个页面共用；没问到（断网）下次再问 */
let statusRequest: Promise<TutorStatus | null> | null = null;
export function loadTutorStatus(): Promise<TutorStatus | null> {
  statusRequest ??= fetch('/api/tutor')
    .then((r) => (r.ok ? (r.json() as Promise<TutorStatus>) : null))
    .catch(() => null)
    .then((s) => {
      if (!s) statusRequest = null;
      return s;
    });
  return statusRequest;
}

/* 点一下就能问的问题：答错时先问错在哪，答对时往外推一步（举一反三） */
const SUGGEST_WRONG = ['我为什么错了？', '这几个选项怎么区分？', '换个情形还成立吗？'];
const SUGGEST_RIGHT = ['有没有容易混的情形？', '换个情形还成立吗？', '这个考点怎么记？'];

interface TutorProps {
  /** 公共题库的编号：服务端按它和题号找题 */
  deckId: string;
  questionId: string;
  selected: string[];
  guessed: boolean;
  wrong: boolean;
  /** 考生自己的题库：服务端没有这道题，要把题和它的考点一起带过去 */
  context?: { kp: ContentKp; question: ContentQuestion };
  /** 放在弹层里：占满父容器的高度，聊天区自己滚动 */
  fill?: boolean;
}

/**
 * 答完一道题以后的 AI 追问，嵌在解析里，不是单独的聊天页。
 * 模型只看得到这道题、它的考点和原文；回答标明是 AI 生成的，和题目自带的解析区分开。
 */
export function Tutor({ deckId, questionId, selected, guessed, wrong, context, fill }: TutorProps) {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  /* 问答点不够：报错下面给一个去购买的入口 */
  const [noPoints, setNoPoints] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const chat = useRef<HTMLOListElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let alive = true;
    void loadTutorStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);

  /* 新内容流进来时，聊天区跟到最底下 */
  useEffect(() => {
    const el = chat.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  /* 输入框的高度跟着内容长，最多四五行 */
  const syncHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 116)}px`;
  };

  const ask = async (text: string) => {
    const question = text.trim().slice(0, status?.questionChars ?? 300);
    if (!question || busy) return;
    const history = messages;
    setError('');
    setNoPoints(false);
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setBusy(true);
    setMessages([...history, { role: 'user', content: question }, { role: 'assistant', content: '' }]);
    const controller = new AbortController();
    abort.current = controller;
    let answer = '';
    try {
      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deckId, questionId, selected, guessed, history, question, context }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        if (res.status === 402) setNoPoints(true);
        throw new Error(data?.message || '出错了，稍后再试。');
      }
      const remaining = res.headers.get('X-Tutor-Points');
      if (remaining !== null) {
        knownPoints = Number(remaining);
        setLeft(knownPoints);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        const soFar = answer;
        setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: soFar }]);
      }
      if (!answer.trim()) throw new Error('模型没有返回内容，再问一次试试。');
    } catch (e) {
      if (controller.signal.aborted && answer.trim()) {
        /* 点了停止：已经收到的部分留着 */
      } else {
        /* 没问成：撤掉这一问，把字放回输入框，方便再问 */
        setMessages(history);
        setInput(question);
        if (!controller.signal.aborted) setError(e instanceof Error && e.message ? e.message : '出错了，稍后再试。');
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const header = (
    <div className="flex shrink-0 items-center gap-2">
      <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-inverse text-inverse-fg">
        <Icon name="sparkle" className="h-4 w-4" />
      </span>
      <h3 className="text-[15px] font-bold text-ink">还有不懂的，问 AI</h3>
      <Badge tone="warn">AI 生成</Badge>
      {status?.enabled ? <span className="num ml-auto shrink-0 text-xs text-ink-3">{`问答点 ${left ?? knownPoints ?? status.points ?? 0} · 问一次 ${status.askCost} 点`}</span> : null}
    </div>
  );

  const frame = cx('flex min-h-0 flex-col', fill ? 'h-full' : '');

  if (status === undefined) {
    return (
      <div className={frame} data-tutor>
        {header}
        <Skeleton className="mt-3 h-11 rounded-xl" />
      </div>
    );
  }
  if (!status?.enabled) {
    return (
      <div className={frame} data-tutor>
        {header}
        <p className="mt-3 rounded-xl bg-sunken px-3.5 py-2.5 text-[13px] leading-6 text-ink-3">问 AI 暂时用不了。先看上面的解析和法条原文，过一会儿再来问。</p>
      </div>
    );
  }

  const suggestions = wrong ? SUGGEST_WRONG : SUGGEST_RIGHT;
  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.content));
  const rest = suggestions.filter((s) => !asked.has(s));

  return (
    <div className={frame} data-tutor>
      {header}

      {messages.length ? (
        <ol ref={chat} className={cx('scroll-thin mt-3 min-h-0 space-y-3 overflow-y-auto pr-1', fill ? 'flex-1' : 'max-h-[420px]')} aria-live="polite">
          {messages.map((m, i) => {
            const streaming = busy && i === messages.length - 1;
            return m.role === 'user' ? (
              <li key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-inverse px-3.5 py-2 text-sm leading-6 text-inverse-fg">{m.content}</p>
              </li>
            ) : (
              <li key={i} data-tutor-answer className="rounded-2xl rounded-bl-md bg-sunken px-3.5 py-2.5">
                <p className="mb-1 text-[11px] font-medium text-ink-3">AI 生成 · 可能有误</p>
                {m.content ? (
                  <div className="whitespace-pre-wrap text-sm leading-6 text-ink">
                    {m.content}
                    {streaming ? <span aria-hidden className="ml-0.5 inline-block h-4 w-[2px] animate-blink bg-ink align-[-2px]" /> : null}
                  </div>
                ) : (
                  <p className="flex items-center gap-2 py-0.5 text-[13px] text-ink-3" aria-label="AI 正在想">
                    <span aria-hidden className="flex gap-1">
                      {[0, 1, 2].map((n) => (
                        <span key={n} className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-4" style={{ animationDelay: `${n * 0.12}s` }} />
                      ))}
                    </span>
                    正在查这道题的法条和解析
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-2 text-[13px] leading-6 text-ink-3">只围绕这道题和它的考点回答，依据是{context ? '你的资料原文' : '法条原文'}和题目解析。</p>
      )}

      {!busy && rest.length ? (
        <div className={cx('no-scrollbar mt-3 flex shrink-0 gap-2 overflow-x-auto', messages.length ? '' : 'flex-wrap', !messages.length && fill ? 'flex-1 content-start' : '')}>
          {rest.map((s) => (
            <button
              key={s}
              type="button"
              data-suggest
              onClick={() => void ask(s)}
              className={cx('inline-flex h-9 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium text-ink-2 transition-colors hover:border-brand-line hover:bg-brand-soft hover:text-brand-ink active:scale-[0.97]', FOCUS)}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <Notice tone="bad" className="mt-3 shrink-0" data-tutor-error={noPoints ? 'no-points' : 'other'}>
          {error}
          {noPoints ? (
            <a href="#/plans" className={cx('ml-1 rounded font-semibold underline underline-offset-2', FOCUS)} data-buy-points>
              去购买问答点
            </a>
          ) : null}
        </Notice>
      ) : null}

      <form
        className="mt-3 shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-1.5 pl-3.5 transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/15">
          <label className="min-w-0 flex-1">
            <span className="sr-only">你的问题</span>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                syncHeight(e.target);
              }}
              onKeyDown={(e) => {
                /* 回车发送，Shift 加回车换行；输入法还在选字时不发 */
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              rows={1}
              maxLength={status.questionChars}
              placeholder="问问哪个选项、哪句法条没看懂"
              className="scroll-thin block max-h-[116px] min-h-9 w-full resize-none bg-transparent py-1.5 text-sm leading-6 text-ink placeholder:text-ink-4 focus:outline-none"
            />
          </label>
          {busy ? (
            <button type="button" aria-label="停止" title="停止生成" onClick={() => abort.current?.abort()} className={cx('inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-sunken text-ink transition-colors hover:bg-line active:scale-95', FOCUS)}>
              <Icon name="stop" filled className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="发送"
              title="发送"
              disabled={!input.trim()}
              className={cx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-[background-color,transform] active:scale-95', FOCUS, input.trim() ? 'cursor-pointer bg-brand text-brand-fg hover:bg-brand-strong' : 'cursor-not-allowed bg-sunken text-ink-4')}
            >
              <Icon name="arrowUp" className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>

      <p className="mt-2 shrink-0 text-[11px] leading-[18px] text-ink-4">
        回答由 {status.provider} 的 {status.model} 模型生成{status.filing ? `（备案号 ${status.filing}）` : ''}，可能有误，以{context ? '资料' : '法条'}原文为准。提问和回答会被记录，用来检查回答质量。
      </p>
    </div>
  );
}
