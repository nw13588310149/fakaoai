'use client';

import { useEffect, useRef, useState } from 'react';
import type { ContentKp, ContentQuestion } from '@fakao/content';
/* 只引入类型：lib/tutor.ts 里有给模型的提示词，不要打进浏览器的代码 */
import type { ChatMessage } from '@/lib/tutor';
import { Badge, Button, Card, cx } from './ui';

export interface TutorStatus {
  enabled: boolean;
  provider: string;
  model: string;
  filing: string;
  dailyLimit: number;
  /** 一次提问最多多少字 */
  questionChars: number;
}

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

const SUGGEST_WRONG = ['我为什么错了？', '这几个选项怎么区分？', '举个生活里的例子'];
const SUGGEST_RIGHT = ['有没有容易混的情形？', '举个生活里的例子', '这个考点怎么记？'];

interface TutorProps {
  /** 公共题库的编号：服务端按它和题号找题 */
  deckId: string;
  questionId: string;
  selected: string[];
  guessed: boolean;
  wrong: boolean;
  /** 考生自己的题库：服务端没有这道题，要把题和它的考点一起带过去 */
  context?: { kp: ContentKp; question: ContentQuestion };
}

/** 答完一道题以后的 AI 追问。模型只看得到这道题、它的考点和原文，回答标明是 AI 生成的 */
export function Tutor({ deckId, questionId, selected, guessed, wrong, context }: TutorProps) {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);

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

  const ask = async (text: string) => {
    const question = text.trim().slice(0, status?.questionChars ?? 300);
    if (!question || busy) return;
    const history = messages;
    setError('');
    setInput('');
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
        throw new Error(data?.message || '出错了，稍后再试。');
      }
      const remaining = res.headers.get('X-Tutor-Remaining');
      if (remaining !== null) setLeft(Number(remaining));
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
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-base font-bold text-slate-900">还没懂？问 AI</h2>
      <Badge tone="amber">AI 生成</Badge>
    </div>
  );

  if (status === undefined) {
    return (
      <Card>
        {header}
        <div className="mt-3 h-10 animate-pulse rounded-xl bg-slate-100" />
      </Card>
    );
  }
  if (!status?.enabled) {
    return (
      <Card>
        {header}
        <p className="mt-2 text-sm leading-6 text-slate-500">AI 追问还没开通（服务器上没有配置模型密钥，或者暂时连不上）。</p>
      </Card>
    );
  }

  const suggestions = wrong ? SUGGEST_WRONG : SUGGEST_RIGHT;
  return (
    <Card>
      {header}
      <p className="mt-1 text-[13px] leading-6 text-slate-500">
        只回答和这道题、这个考点有关的问题，依据是{context ? '你的资料原文' : '法条原文'}和这道题的解析。
      </p>

      {messages.length ? (
        <ol className="mt-4 space-y-3" aria-live="polite">
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <li key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-[15px] leading-7 text-white">{m.content}</p>
              </li>
            ) : (
              <li key={i} data-tutor-answer className="rounded-2xl rounded-bl-md bg-slate-50 px-4 py-3 ring-1 ring-inset ring-slate-200">
                <p className="mb-1 text-[11px] font-semibold tracking-wide text-amber-800">AI 生成 · 可能有误</p>
                {m.content ? (
                  <p className="whitespace-pre-wrap text-[15px] leading-7 text-slate-800">{m.content}</p>
                ) : (
                  <p className="text-sm text-slate-500">正在想……</p>
                )}
              </li>
            ),
          )}
        </ol>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void ask(s)}
              className="h-10 rounded-full bg-white px-4 text-sm text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <p className="mt-3 rounded-xl bg-rose-50 px-4 py-2.5 text-sm leading-6 text-rose-800" role="alert">
          {error}
        </p>
      ) : null}

      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">你的问题</span>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              /* 回车发送，Shift 加回车换行；输入法还在选字时不发 */
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void ask(input);
              }
            }}
            rows={1}
            maxLength={status.questionChars}
            placeholder="写下你没懂的地方"
            className={cx(
              'block max-h-32 min-h-11 w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] leading-6 text-slate-900',
              'placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-600/15',
            )}
          />
        </label>
        {busy ? (
          <Button variant="secondary" onClick={() => abort.current?.abort()}>
            停止
          </Button>
        ) : (
          <Button type="submit" disabled={!input.trim()}>
            发送
          </Button>
        )}
      </form>

      <p className="mt-3 text-xs leading-5 text-slate-500">
        回答由 {status.provider} 的 {status.model} 模型生成{status.filing ? `（备案号 ${status.filing}）` : ''}，可能有误，以{context ? '资料' : '法条'}原文为准。提问和回答会被记录，用来检查回答质量。
        {left !== null ? ` 今天还能问 ${left} 次。` : ` 每天最多问 ${status.dailyLimit} 次。`}
      </p>
    </Card>
  );
}
