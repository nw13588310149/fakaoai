'use client';

import { useEffect, useRef, useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import { assembleDeck, INGEST_LIMITS } from '@/lib/ingest-shared';
import type { Dropped, GeneratedKp, OutlineItem } from '@/lib/ingest-shared';
import { formatRoute } from '@/lib/route';
import { loadTutorStatus } from './tutor';
import type { TutorStatus } from './tutor';
import { Badge, Button, Card, cx, Icon, Page, PageTitle, ProgressBar } from './ui';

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

const field =
  'block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] leading-6 text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-600/15';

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

  return (
    <Page>
      <a href={formatRoute({ name: 'library' })} className="-ml-2 mb-1 inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-indigo-600">
        <Icon name="back" className="h-4 w-4" />
        资料
      </a>
      <PageTitle title={seed ? '用法条出题' : '导入我的资料'} />

      <ol className="mb-5 flex items-center gap-2 text-sm" aria-label="步骤">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2" aria-current={i === stepIndex ? 'step' : undefined}>
            <span
              className={cx(
                'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                i < stepIndex ? 'bg-emerald-500 text-white' : i === stepIndex ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600',
              )}
            >
              {i < stepIndex ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cx(i === stepIndex ? 'font-semibold text-slate-900' : 'text-slate-500')}>{s.label}</span>
            {i < STEPS.length - 1 ? <span aria-hidden className="mx-1 h-px w-6 bg-slate-300" /> : null}
          </li>
        ))}
      </ol>

      {status === null || (status && !status.enabled) ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900 ring-1 ring-inset ring-amber-200">导入要用到 AI 模型，现在还没开通（服务器上没有配置模型密钥，或者暂时连不上）。</p>
      ) : null}
      {error ? (
        <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800" role="alert">
          {error}
        </p>
      ) : null}

      {step === 'input' ? (
        <Card>
          {seed ? <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">从法条库带过来的条文已经填好，可以直接下一步，也可以先删改。</p> : null}
          <label className="block">
            <span className="text-sm font-medium text-slate-900">给这份题库起个名字</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={30} placeholder="比如：刑法总则笔记" className={cx(field, 'mt-1.5 h-11')} />
          </label>

          <div className="mt-5 flex items-end justify-between gap-3">
            <label htmlFor="ingest-text" className="text-sm font-medium text-slate-900">
              把资料的文字贴在这里
            </label>
            <input
              ref={fileInput}
              type="file"
              accept=".txt,.md,.markdown,.docx"
              className="sr-only"
              aria-label="上传文件"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
            <Button variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>
              <Icon name="upload" className="h-4 w-4" />
              上传文件
            </Button>
          </div>
          <textarea
            id="ingest-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            placeholder="笔记、讲义、法条整理……直接粘贴文字。也可以点右上角上传 .txt、.md、.docx 文件。"
            className={cx(field, 'mt-1.5 min-h-56 resize-y')}
          />
          <p className={cx('mt-1.5 text-xs leading-5 tabular-nums', tooLong ? 'font-semibold text-rose-700' : 'text-slate-500')}>
            {chars.toLocaleString('zh-CN')} / {INGEST_LIMITS.textChars.toLocaleString('zh-CN')} 字
            {tooLong ? '，太长了，分几次导入。' : chars > 0 && tooShort ? `，至少要 ${INGEST_LIMITS.minTextChars} 个字。` : ''}
          </p>

          <ul className="mt-4 space-y-1.5 rounded-xl bg-slate-50 px-4 py-3 text-[13px] leading-6 text-slate-600">
            <li>资料会发给 {status?.provider ?? 'AI'} 的模型处理，我们的服务器不保存；生成的题库只存在这台设备上。</li>
            <li>请只导入你有权使用的资料。生成的题只供你自己练习。</li>
            <li>PDF 和扫描件现在还不支持，可以先把文字复制出来。</li>
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button size="lg" disabled={tooShort || tooLong || Boolean(busy) || !status?.enabled} onClick={() => void makeOutline()}>
              下一步：切考点
            </Button>
            {busy ? (
              <span className="text-sm text-slate-600" role="status">
                {busy}
              </span>
            ) : null}
          </div>
        </Card>
      ) : null}

      {step === 'outline' ? (
        <Card>
          <h2 className="text-base font-bold text-slate-900">切出了 {items.length} 个考点</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">不想要的取消勾选。每个考点下面是它在你资料里对应的那一段，题只会按这一段的原话出。</p>
          <ul className="mt-4 space-y-2">
            {items.map((item, i) => (
              <li key={i}>
                <label className={cx('flex cursor-pointer gap-3 rounded-xl px-4 py-3 ring-1 ring-inset', picked[i] ? 'bg-indigo-50/60 ring-indigo-200' : 'bg-white ring-slate-200')}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-indigo-600"
                    checked={picked[i] ?? false}
                    onChange={(e) => setPicked((prev) => prev.map((v, n) => (n === i ? e.target.checked : v)))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-6 text-slate-900">{item.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-slate-500">{item.section}</span>
                    <span className="mt-1 block text-xs tabular-nums text-slate-400">{item.section.length} 字</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button size="lg" disabled={!picked.some(Boolean)} onClick={startGenerate}>
              生成题目（{picked.filter(Boolean).length} 个考点）
            </Button>
            <Button size="lg" variant="secondary" onClick={() => setStep('input')}>
              返回改资料
            </Button>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">每个考点要过四道检查（格式、原文依据、另一个模型重做、审稿），大约一分钟，三个考点同时做。出题过程中不要离开这一页。</p>
        </Card>
      ) : null}

      {step === 'generate' ? (
        <>
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">{running ? '正在出题和审题' : '做完了'}</h2>
              <span className="text-sm tabular-nums text-slate-500">
                {settled} / {jobs.length}
              </span>
            </div>
            <div className="mt-3">
              <ProgressBar done={settled} total={jobs.length} tone={running ? 'indigo' : 'emerald'} />
            </div>
            <ul className="mt-4 divide-y divide-slate-200">
              {jobs.map((job, i) => (
                <li key={i} data-job={job.state} className="flex items-start gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-6 text-slate-900">{job.item.title}</span>
                    {job.state === 'ok' && job.kp ? <span className="text-xs text-slate-500">{job.kp.questions.length} 道题通过了检查</span> : null}
                    {job.state === 'empty' ? <span className="text-xs text-slate-500">没有一道题通过检查，这个考点不进题库</span> : null}
                    {job.state === 'fail' ? <span className="text-xs text-rose-700">{job.error}</span> : null}
                  </span>
                  {job.state === 'wait' ? <Badge>排队</Badge> : null}
                  {job.state === 'run' ? <Badge tone="indigo">正在做</Badge> : null}
                  {job.state === 'ok' ? <Badge tone="emerald">好了</Badge> : null}
                  {job.state === 'empty' ? <Badge tone="amber">没用上</Badge> : null}
                  {job.state === 'fail' ? <Badge tone="rose">没做成</Badge> : null}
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
                  <h2 data-ingest-result className="text-lg font-bold leading-7 text-slate-900">
                    生成了 {good.length} 个考点、{questions} 道题
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {droppedTotal
                      ? `另有 ${droppedTotal} 道题没通过检查，已经丢掉：格式不合规 ${dropped.invalid} 道，在你的资料里找不到依据 ${dropped.unsupported} 道，另一个模型重做答案不一样 ${dropped.disagreed} 道，审稿时被挑出问题 ${dropped.rejected} 道。`
                      : '所有题都通过了检查。'}
                    通过检查不等于一定正确：刷题时发现不对，点右上角的旗子可以删掉那道题。
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold leading-7 text-slate-900">没有生成出能用的题</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">可能资料太简略，或者刚才模型服务出错了。可以重试，或者回去换一段资料。</p>
                </>
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                {good.length ? (
                  <Button size="lg" onClick={save}>
                    存为我的题库，开始刷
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
