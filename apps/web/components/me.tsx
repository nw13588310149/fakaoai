'use client';

import { useEffect, useRef, useState } from 'react';
import type { ContentDeck } from '@fakao/content';
import { DAY } from '@/lib/logic';
import { SESSION_SIZES } from '@/lib/progress-store';
import type { Saved, Settings } from '@/lib/progress-store';
import { loadTutorStatus } from './tutor';
import type { TutorStatus } from './tutor';
import { Button, Card, cx, Dialog, Page, PageTitle } from './ui';

interface MeProps {
  deck: ContentDeck | null;
  saved: Saved | null;
  settings: Settings;
  preview: boolean;
  /** 演示状态下不读写本地数据，备份和恢复都关掉 */
  demo: boolean;
  onSettings: (next: Settings) => void;
  onReset: () => void;
  onFastForward: () => void;
  onExport: () => void;
  /** 读备份文件并写回这台设备。返回给用户看的一句话；成功以后页面会重新加载 */
  onImport: (file: File) => Promise<string>;
}

export function Me({ deck, saved, settings, preview, demo, onSettings, onReset, onFastForward, onExport, onImport }: MeProps) {
  const [status, setStatus] = useState<TutorStatus | null | undefined>(undefined);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    void loadTutorStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Page>
      <PageTitle title="我的" />

      <div className="space-y-4">
        <Card>
          <h2 className="text-base font-bold text-slate-900">一局做几道题</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">做满这么多道就提醒你歇一下。时间碎就选少一点。</p>
          <div className="mt-3 inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="一局做几道题">
            {SESSION_SIZES.map((size) => {
              const on = settings.sessionSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onSettings({ ...settings, sessionSize: size })}
                  className={cx(
                    'h-10 min-w-16 rounded-lg px-4 text-[15px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
                    on ? 'bg-white font-semibold text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  {size} 道
                </button>
              );
            })}
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-slate-900">我的数据</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">进度和你导入的题库都只存在这台设备的浏览器里，清除浏览器数据就没了。换设备之前，先导出一份备份，到新设备上导入。</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="secondary" disabled={demo} onClick={onExport}>
              导出备份
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              aria-label="选择备份文件"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) setPendingFile(file);
              }}
            />
            <Button variant="secondary" disabled={demo} onClick={() => fileInput.current?.click()}>
              导入备份
            </Button>
          </div>
          {message ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-2.5 text-sm leading-6 text-slate-700" role="status">
              {message}
            </p>
          ) : null}
          {deck && saved ? (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="text-sm leading-6 text-slate-600">
                正在刷：{deck.title}（第 {saved.round.round} 轮，累计做了 {saved.round.answered} 道题）
              </p>
              <Button variant="danger" size="sm" className="mt-2" onClick={() => setConfirmReset(true)}>
                清空这份题库的进度
              </Button>
            </div>
          ) : null}
        </Card>

        <Card>
          <h2 className="text-base font-bold text-slate-900">关于 AI</h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
            <li>
              {status === undefined
                ? '正在查询模型状态……'
                : status?.enabled
                  ? `追问和导入资料用的是 ${status.provider} 的模型（追问：${status.model}${status.filing ? `，备案号 ${status.filing}` : ''}）。追问每天最多 ${status.dailyLimit} 次。`
                  : 'AI 功能还没开通（服务器上没有配置模型密钥，或者暂时连不上）。'}
            </li>
            <li>AI 生成的内容都标了「AI 生成」，可能有错，以法条原文为准。没有经过人工审核的题标了「待审」。</li>
            <li>追问的问题和回答会被记录，用来检查回答质量。导入的资料只发给模型处理，我们的服务器不保存。</li>
          </ul>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-slate-900">关于法考消盲</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">只盯该拿分的考点，错了当场看懂，掌握一个少一个，清零为止。</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">版本 0.2 · 试用版。这不是官方考试系统，内容不构成法律意见。</p>
          {preview && saved ? (
            <Button variant="ghost" size="sm" className="-ml-3 mt-3" onClick={onFastForward}>
              调试：把时间往后拨一天{saved.clockOffset ? `（已拨 ${Math.round(saved.clockOffset / DAY)} 天）` : ''}
            </Button>
          ) : null}
        </Card>
      </div>

      {confirmReset && deck ? (
        <Dialog title="清空这份题库的进度？" onClose={() => setConfirmReset(false)}>
          <p className="text-[15px] leading-7 text-slate-700">「{deck.title}」的轮次、累计的错误次数和抽查记录都会删掉，不能恢复。题库本身不会删。</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmReset(false)}>
              不清
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={() => {
                setConfirmReset(false);
                onReset();
                setMessage('进度清空了。');
              }}
            >
              清空
            </Button>
          </div>
        </Dialog>
      ) : null}

      {pendingFile ? (
        <Dialog title="导入这份备份？" onClose={() => setPendingFile(null)}>
          <p className="text-[15px] leading-7 text-slate-700">备份里的题库、进度和设置会写到这台设备上。这台设备上同一份题库现有的进度会被备份里的覆盖，不能恢复。</p>
          <p className="mt-2 truncate text-sm text-slate-500">文件：{pendingFile.name}</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setPendingFile(null)}>
              取消
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                const file = pendingFile;
                setPendingFile(null);
                void onImport(file).then(setMessage);
              }}
            >
              导入
            </Button>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}
