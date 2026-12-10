'use client';

import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { ContentDeck } from '@fakao/content';
import { assembleDeck, INGEST_LIMITS } from '@/lib/ingest-shared';
import type { Dropped, GeneratedKp, OutlineItem } from '@/lib/ingest-shared';
import { formatRoute } from '@/lib/route';
import { loadTutorStatus } from './tutor';
import type { TutorStatus } from './tutor';
import { Badge, Button, Card, cx, FOCUS, Icon, inputClass, Notice, Page, PageTitle, SegBar, Stat } from './ui';

type Step = 'input' | 'outline' | 'generate';

interface Job {
  item: OutlineItem;
  /** wait 排队 / run 正在做 / ok 做好了 / empty 没做出能用的题 / fail 出错了，可以重试 */
  state: 'wait' | 'run' | 'ok' | 'empty' | 'fail';
  kp?: GeneratedKp;
  dropped?: Dropped;
  error?: string;
}

const STEPS: { id: Step; label: string }[] = [
  { id: 'input', label: '放资料' },
  { id: 'outline', label: '看考点' },
  { id: 'generate', label: '出题' },
];

const CHECKS = ['格式', '原文依据', '另一个模型重做', '审稿'] as const;

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.message || '出错了，稍后再试。');
  return data;
}

/**
 * 导入自己的资料，三步：放资料 → 看切出来的考点 → 一个考点一个考点出题。
 * 题只认资料里的原话：选项在原文里找不到依据的、另一个模型重做答案不一样的、审稿时被挑出问题的，都会被丢掉。
 */
export function ImportWizard({ seed, onDone }: { seed?: { title: string; text: string } | null; onDone: (deck: ContentDeck) => boolean }) {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  const [step, setStep] = useState<Step>('input');
  /* seed = 从法条库挑好带过来的条文：先填进去，还可以改 */
  const [title, setTitle] = useState(seed?.title ?? '');
  const [text, setText] = useState(seed?.text ?? '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [items, setItems] = useState<OutlineItem[]>([]);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  const chars = text.trim().length;
  const tooShort = chars < INGEST_LIMITS.minTextChars;
  const tooLong = chars > INGEST_LIMITS.textChars;

  const upload = async (file: File) => {
    setError('');
    if (file.size > INGEST_LIMITS.fileBytes) {
      setError(`文件太大了，最多 ${Math.round(INGEST_LIMITS.fileBytes / 1024 / 1024)} MB。`);
      return;
    }
    setBusy('正在读文件……');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/ingest/extract', { method: 'POST', body: form });
      const data = (await res.json().catch(() => null)) as { text?: string; message?: string } | null;
      if (!res.ok || !data?.text) throw new Error(data?.message || '这个文件读不出文字。');
      const got = data.text;
      setText((prev) => (prev.trim() ? `${prev.trim()}\n\n${got}` : got));
      setTitle((prev) => prev || file.name.replace(/\.[^.]+$/, '').slice(0, 30));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '这个文件读不出文字。');
    } finally {
      setBusy('');
    }
  };

  const makeOutline = async () => {
    setError('');
    setBusy('正在切考点，大约要半分钟……');
    const controller = new AbortController();
    abort.current = controller;
    try {
      const data = await postJson<{ items: OutlineItem[] }>('/api/ingest/outline', { text: text.trim() }, controller.signal);
      setItems(data.items);
      setPicked(data.items.map(() => true));
      setStep('outline');
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error && e.message ? e.message : '出错了，稍后再试。');
    } finally {
      setBusy('');
      abort.current = null;
    }
  };

  const patch = (i: number, change: Partial<Job>) => setJobs((prev) => prev.map((job, n) => (n === i ? { ...job, ...change } : job)));

  /** 三个三个地做：给定要做的那几个考点（第一次是全部，重试时是失败的那几个） */
  const run = async (list: Job[], which: number[]) => {
    const controller = new AbortController();
    abort.current = controller;
    setRunning(true);
    let cursor = 0;
    const worker = async () => {
      for (;;) {
        const i = which[cursor++];
        if (i === undefined || controller.signal.aborted) return;
        patch(i, { state: 'run', error: undefined });
        try {
          const data = await postJson<{ kp: GeneratedKp | null; dropped: Dropped }>('/api/ingest/kp', list[i].item, controller.signal);
          patch(i, data.kp ? { state: 'ok', kp: data.kp, dropped: data.dropped } : { state: 'empty', dropped: data.dropped });
        } catch (e) {
          if (controller.signal.aborted) {
            patch(i, { state: 'fail', error: '停下了，还没做。' });
            return;
          }
          patch(i, { state: 'fail', error: e instanceof Error && e.message ? e.message : '出错了。' });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (controller.signal.aborted) setJobs((prev) => prev.map((job) => (job.state === 'wait' ? { ...job, state: 'fail', error: '停下了，还没做。' } : job)));
    setRunning(false);
    abort.current = null;
  };

  const startGenerate = () => {
    const list: Job[] = items.filter((_, i) => picked[i]).map((item) => ({ item, state: 'wait' }));
    if (!list.length) return;
    setError('');
    setJobs(list);
    setStep('generate');
    void run(
      list,
      list.map((_, i) => i),
    );
  };

  const retryFailed = () => {
    const which = jobs.flatMap((job, i) => (job.state === 'fail' ? [i] : []));
    setJobs((prev) => prev.map((job) => (job.state === 'fail' ? { ...job, state: 'wait', error: undefined } : job)));
    void run(jobs, which);
  };

  const good = jobs.flatMap((job) => (job.state === 'ok' && job.kp ? [job.kp] : []));
  const settled = jobs.filter((job) => job.state !== 'wait' && job.state !== 'run').length;
  const failed = jobs.filter((job) => job.state === 'fail').length;
  const questions = good.reduce((n, kp) => n + kp.questions.length, 0);
  const dropped = jobs.reduce(
    (sum, job) => ({
      invalid: sum.invalid + (job.dropped?.invalid ?? 0),
      unsupported: sum.unsupported + (job.dropped?.unsupported ?? 0),
      disagreed: sum.disagreed + (job.dropped?.disagreed ?? 0),
      rejected: sum.rejected + (job.dropped?.rejected ?? 0),
    }),
    { invalid: 0, unsupported: 0, disagreed: 0, rejected: 0 },
  );
  const droppedTotal = dropped.invalid + dropped.unsupported + dropped.disagreed + dropped.rejected;

  const save = () => {
    if (!good.length) return;
    const deck = assembleDeck(title, good, Date.now());
    if (!onDone(deck)) setError('存不下：浏览器留给这个网站的空间满了，或者开着无痕模式。删掉不用的题库再试。');
  };

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const pickedCount = picked.filter(Boolean).length;
  const runningCount = jobs.filter((job) => job.state === 'run').length;
  const okCount = jobs.filter((job) => job.state === 'ok').length;
  const emptyCount = jobs.filter((job) => job.state === 'empty').length;

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void upload(file);
  };

  return (
    <Page width="normal">
      <PageTitle title={seed ? '用法条出题' : '导入我的资料'} sub="AI 只按资料里的原话切考点、出题。生成的题库存在这台设备上，登录后会同步到你的账号，别人看不到。" back={{ href: formatRoute({ name: 'library' }), label: '题库与资料' }} />

      {/* 三步的进度 */}
      <ol className="mb-6 flex items-center" aria-label="步骤">
        {STEPS.map((s, i) => {
          const done = i < stepIndex;
          const current = i === stepIndex;
          return (
            <li key={s.id} aria-current={current ? 'step' : undefined} className={cx('flex items-center', i < STEPS.length - 1 ? 'flex-1' : '')}>
              <span className={cx('num flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold transition-colors', done ? 'bg-ok text-white' : current ? 'bg-brand text-brand-fg' : 'bg-sunken text-ink-4')}>
                {done ? <Icon name="check" className="h-4 w-4" /> : i + 1}
              </span>
              <span className={cx('ml-2 whitespace-nowrap text-sm', current ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-ink-4')}>{s.label}</span>
              {i < STEPS.length - 1 ? <span aria-hidden className={cx('mx-3 h-0.5 flex-1 rounded-full transition-colors', done ? 'bg-ok' : 'bg-line')} /> : null}
            </li>
          );
        })}
      </ol>

      {status === null || (status && !status.enabled) ? (
        <Notice tone="warn" className="mb-4">
          导入资料要用 AI 出题，AI 现在暂时用不了，过一会儿再来试。已有的题库照常能练。
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="bad" className="mb-4">
          {error}
        </Notice>
      ) : null}

      {step === 'input' ? (
        <Card>
          {seed ? (
            <Notice tone="ok" className="mb-5">
              从法条库带过来的条文已经填好，可以直接下一步，也可以先删改。
            </Notice>
          ) : null}

          <label className="block">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-ink">给这份题库起个名字</span>
              <span className="num text-xs text-ink-4">{title.length} / 30</span>
            </span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={30} placeholder="比如：刑法总则笔记" className={cx(inputClass, 'mt-1.5 h-11 py-0')} />
          </label>

          <input
            ref={fileInput}
            type="file"
            accept=".txt,.md,.markdown,.docx"
            className="sr-only"
            aria-label="上传文件"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              'group mt-5 flex w-full cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:p-5',
              FOCUS,
              dragging ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface hover:border-brand-line hover:bg-brand-soft/50',
            )}
          >
            <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2 transition-colors group-hover:bg-brand-soft group-hover:text-brand">
              <Icon name="upload" className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-ink">{dragging ? '松开就上传' : '拖一个文件到这里，或者点这里选'}</span>
              <span className="mt-0.5 block text-xs leading-5 text-ink-3">支持 .txt、.md、.docx，最大 {Math.round(INGEST_LIMITS.fileBytes / 1024 / 1024)} MB。读出来的文字会接在下面的文本框里。</span>
            </span>
          </button>

          <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor="ingest-text" className="text-sm font-semibold text-ink">
              或者把资料的文字贴在这里
            </label>
            <span className={cx('num text-xs', tooLong ? 'font-medium text-bad-ink' : chars > 0 && tooShort ? 'font-medium text-warn-ink' : 'text-ink-4')}>
              {chars.toLocaleString('zh-CN')} / {INGEST_LIMITS.textChars.toLocaleString('zh-CN')} 字
            </span>
          </div>
          <textarea id="ingest-text" value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder="笔记、讲义、法条整理……直接粘贴文字。" className={cx(inputClass, 'mt-1.5 min-h-56 resize-y leading-7')} />
          {tooLong || (chars > 0 && tooShort) ? <p className={cx('mt-1.5 text-xs font-medium leading-5', tooLong ? 'text-bad-ink' : 'text-warn-ink')}>{tooLong ? '太长了，分几次导入。' : `至少要 ${INGEST_LIMITS.minTextChars} 个字才切得出考点。`}</p> : null}

          <ul className="mt-5 space-y-2 rounded-xl bg-sunken/70 p-4 text-[13px] leading-6 text-ink-2">
            <li className="flex items-start gap-2.5">
              <Icon name="lock" className="mt-1 h-4 w-4 text-ink-4" />
              <span>资料会发给 {status?.provider ?? 'AI'} 的模型处理，我们的服务器不保存资料原文；生成的题库存在这台设备上，登录后会同步到你的账号。</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="shield" className="mt-1 h-4 w-4 text-ink-4" />
              <span>请只导入你有权使用的资料。生成的题只供你自己练习。</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="info" className="mt-1 h-4 w-4 text-ink-4" />
              <span>PDF 和扫描件现在还不支持，可以先把文字复制出来。</span>
            </li>
          </ul>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button size="lg" disabled={tooShort || tooLong || Boolean(busy) || !status?.enabled} data-outline onClick={() => void makeOutline()}>
              下一步：切考点
              <Icon name="next" className="h-4 w-4" />
            </Button>
            {busy ? (
              <span className="inline-flex items-center gap-2 text-[13px] text-ink-2" role="status">
                <span aria-hidden className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping-soft rounded-full bg-brand" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
                </span>
                {busy}
              </span>
            ) : null}
          </div>
        </Card>
      ) : null}

      {step === 'outline' ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-ink">切出了 {items.length} 个考点</h2>
              <Badge tone="brand">
                已选 {pickedCount} / {items.length}
              </Badge>
            </div>
            <span className="flex items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => setPicked(items.map(() => true))} disabled={pickedCount === items.length}>
                全选
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(items.map(() => false))} disabled={pickedCount === 0}>
                全不选
              </Button>
            </span>
          </div>
          <p className="mt-1.5 text-[13px] leading-6 text-ink-3">不想要的取消勾选。每个考点下面是它在你资料里对应的那一段，题只会按这一段的原话出。</p>

          <ul className="mt-4 space-y-2.5">
            {items.map((item, i) => {
              const on = picked[i] ?? false;
              return (
                <li key={i}>
                  <label className={cx('flex min-h-14 cursor-pointer gap-3.5 rounded-xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand', on ? 'border-brand bg-brand-soft/50' : 'border-line bg-surface hover:border-line-strong')}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={(e) => setPicked((prev) => prev.map((v, n) => (n === i ? e.target.checked : v)))} />
                    <span aria-hidden className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors', on ? 'border-brand bg-brand text-brand-fg' : 'border-line-strong bg-surface')}>
                      {on ? <Icon name="check" className="h-3.5 w-3.5" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold leading-6 text-ink">{item.title}</span>
                        <span className="num text-xs text-ink-4">{item.section.length} 字</span>
                      </span>
                      <span className="mt-1.5 line-clamp-2 block text-[13px] leading-5 text-ink-3">{item.section}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="mt-5 rounded-xl bg-sunken/70 p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {CHECKS.map((gate, idx) => (
                <span key={gate} className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-6 items-center gap-1 rounded-md bg-surface px-2 text-xs font-medium text-ink-2">
                    <span className="num text-[11px] font-semibold text-brand-ink">{idx + 1}</span>
                    {gate}
                  </span>
                  {idx < CHECKS.length - 1 ? <Icon name="next" className="h-3.5 w-3.5 text-ink-4" /> : null}
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-ink-3">每个考点要过四道检查，大约一分钟，三个考点同时做。出题过程中不要离开这一页。</p>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <Button size="lg" disabled={!pickedCount} data-generate onClick={startGenerate}>
              生成题目（{pickedCount} 个考点）
            </Button>
            <Button size="lg" variant="secondary" onClick={() => setStep('input')}>
              返回改资料
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 'generate' ? (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {running ? (
                  <span aria-hidden className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping-soft rounded-full bg-brand" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand" />
                  </span>
                ) : (
                  <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-ok text-white">
                    <Icon name="check" className="h-3.5 w-3.5" />
                  </span>
                )}
                <h2 className="text-lg font-bold text-ink">{running ? '正在出题和检查' : '做完了'}</h2>
              </div>
              <span className="num text-[13px] font-semibold text-ink-2">
                {settled} / {jobs.length}
              </span>
            </div>

            <div className="mt-3">
              <SegBar
                height="h-2"
                total={jobs.length}
                label={`已处理 ${settled} / ${jobs.length}`}
                parts={[
                  { value: okCount, tone: 'ok' },
                  { value: emptyCount, tone: 'warn' },
                  { value: failed, tone: 'bad' },
                  { value: runningCount, tone: 'muted' },
                ]}
              />
            </div>

            <ul className="mt-4 divide-y divide-line">
              {jobs.map((job, i) => (
                <li key={i} data-job={job.state} className="flex items-start gap-3 py-3">
                  <span
                    aria-hidden
                    className={cx(
                      'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                      job.state === 'ok' ? 'bg-ok-soft text-ok' : job.state === 'empty' ? 'bg-warn-soft text-warn' : job.state === 'fail' ? 'bg-bad-soft text-bad' : job.state === 'run' ? 'bg-brand-soft text-brand' : 'bg-sunken text-ink-4',
                    )}
                  >
                    {job.state === 'ok' ? <Icon name="check" className="h-3.5 w-3.5" /> : null}
                    {job.state === 'empty' || job.state === 'fail' ? <Icon name="warn" className="h-3.5 w-3.5" /> : null}
                    {job.state === 'run' ? <Icon name="refresh" className="h-3.5 w-3.5 animate-spin" /> : null}
                    {job.state === 'wait' ? <Icon name="clock" className="h-3.5 w-3.5" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-[15px] font-medium leading-6', job.state === 'wait' ? 'text-ink-3' : 'text-ink')}>{job.item.title}</span>
                    {job.state === 'run' ? <span className="text-xs text-ink-3">正在出题、核对原文、让另一个模型重做</span> : null}
                    {job.state === 'ok' && job.kp ? <span className="num text-xs text-ok-ink">{job.kp.questions.length} 道题通过了全部四道检查</span> : null}
                    {job.state === 'empty' ? <span className="text-xs text-ink-3">没有一道题通过检查，这个考点不进题库</span> : null}
                    {job.state === 'fail' ? <span className="text-xs text-bad-ink">{job.error}</span> : null}
                  </span>
                  {job.state === 'wait' ? <Badge>排队</Badge> : null}
                  {job.state === 'run' ? <Badge tone="brand">正在做</Badge> : null}
                  {job.state === 'ok' ? <Badge tone="ok">好了</Badge> : null}
                  {job.state === 'empty' ? <Badge tone="warn">没用上</Badge> : null}
                  {job.state === 'fail' ? <Badge tone="bad">没做成</Badge> : null}
                </li>
              ))}
            </ul>
            {running ? (
              <Button variant="secondary" className="mt-4" onClick={() => abort.current?.abort()}>
                停下
              </Button>
            ) : null}
          </Card>

          {!running ? (
            <Card className="mt-4">
              {good.length ? (
                <>
                  <h2 data-ingest-result className="text-lg font-bold leading-7 text-ink">
                    生成了 {good.length} 个考点、{questions} 道题
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <Stat label="能用的考点" value={good.length} tone="ok" />
                    <Stat label="通过检查的题" value={questions} tone="ok" />
                  </div>
                  <p className="mt-3 text-[13px] leading-6 text-ink-2">
                    {droppedTotal
                      ? `另有 ${droppedTotal} 道题没通过检查，已经丢掉：格式不合规 ${dropped.invalid} 道，在你的资料里找不到依据 ${dropped.unsupported} 道，另一个模型重做答案不一样 ${dropped.disagreed} 道，审稿时被挑出问题 ${dropped.rejected} 道。`
                      : '所有题都通过了四道检查。'}
                  </p>
                  <Notice tone="warn" title="AI 生成，可能有误" className="mt-3">
                    通过检查不等于一定正确：答题时发现不对，点右上角的旗子可以删掉那道题。
                  </Notice>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold leading-7 text-ink">没有生成出能用的题</h2>
                  <p className="mt-1 text-[13px] leading-6 text-ink-3">可能资料太简略，或者刚才模型服务出错了。可以重试，或者回去换一段资料。</p>
                </>
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                {good.length ? (
                  <Button size="lg" data-save-deck onClick={save}>
                    存为我的题库，开始练
                  </Button>
                ) : null}
                {failed ? (
                  <Button size="lg" variant="secondary" onClick={retryFailed}>
                    重试没做成的（{failed} 个）
                  </Button>
                ) : null}
                <Button size="lg" variant="ghost" onClick={() => setStep('input')}>
                  返回改资料
                </Button>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
