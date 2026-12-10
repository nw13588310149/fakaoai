'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { changePassword, deleteAccount, kickDevice, rename, sendFeedback } from '@/lib/account';
import type { Me } from '@/lib/account';
import { agoText } from '@/lib/today';
import { Badge, Button, buttonClass, Card, Chip, cx, Dialog, Icon, inputClass, Notice } from './ui';

/** 同步现在的状态，给「我的」页显示 */
export interface SyncInfo {
  state: 'idle' | 'syncing' | 'ok' | 'error';
  /** 上次同步成功的时间 */
  at?: number;
  message?: string;
}

function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs leading-5 text-ink-3">{hint}</span> : null}
    </label>
  );
}

/** 「我的」个人卡片里的账号那一行：没登录时是登录入口，登录后是同步状态 */
export function AccountRow({ me, sync, now, onSync }: { me: Me | null | undefined; sync: SyncInfo; now: number; onSync: () => void }) {
  if (me === undefined) return <div className="skeleton mt-4 h-11 animate-shimmer rounded-xl" aria-hidden />;
  if (!me?.user) {
    return (
      <div className="mt-4 border-t border-line pt-4" data-account="out">
        <p className="text-[13px] leading-6 text-ink-3">还没有登录。登录后才能练题，进度、错题和收藏跟着账号走。</p>
        <a href="/login" className={buttonClass('dark', 'md', 'mt-3 w-full')} data-login-open>
          登录 / 注册
        </a>
      </div>
    );
  }
  const text = sync.state === 'syncing' ? '正在同步……' : sync.state === 'error' ? (sync.message ?? '同步没成功') : sync.at ? `已同步 · ${agoText(sync.at, now) === '今天' ? timeText(sync.at) : agoText(sync.at, now)}` : '已登录，改动会自动同步';
  return (
    <div className="mt-4 flex items-center gap-2 border-t border-line pt-4" data-account="in" data-sync={sync.state}>
      <Icon name={sync.state === 'error' ? 'warn' : 'refresh'} className={cx('h-4 w-4', sync.state === 'error' ? 'text-warn' : 'text-ink-4', sync.state === 'syncing' ? 'animate-spin' : '')} />
      <span className={cx('min-w-0 flex-1 truncate text-[13px]', sync.state === 'error' ? 'text-warn-ink' : 'text-ink-3')}>{text}</span>
      <Button size="sm" variant="secondary" disabled={sync.state === 'syncing'} data-sync-now onClick={onSync}>
        立即同步
      </Button>
    </div>
  );
}

const timeText = (at: number): string => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 设置里的「账号与安全」：改昵称、改密码、登录设备、退出、注销 */
export function SecurityBlock({ me, now, onMe, onSignOut, onLoggedOut }: { me: Me; now: number; onMe: (me: Me) => void; onSignOut: () => void; onLoggedOut: () => void }) {
  const user = me.user;
  const [name, setName] = useState(user?.name ?? '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [note, setNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  if (!user) return null;

  const run = async (what: string, action: () => Promise<{ ok: boolean; text: string }>) => {
    if (busy) return;
    setBusy(what);
    setNote(null);
    const result = await action();
    setBusy('');
    setNote({ tone: result.ok ? 'ok' : 'bad', text: result.text });
  };

  return (
    <Card data-security>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-6 text-ink">账号与安全</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-3">账号 {user.account}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          data-logout
          disabled={Boolean(busy)}
          onClick={onSignOut}
        >
          退出登录
        </Button>
      </div>

      {note ? (
        <Notice tone={note.tone} className="mt-4" data-security-note={note.tone}>
          {note.text}
        </Notice>
      ) : null}

      <form
        className="mt-5 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run('name', async () => {
            const r = await rename(name);
            if (r.ok) onMe(r.data);
            return r.ok ? { ok: true, text: '昵称改好了。' } : { ok: false, text: r.message };
          });
        }}
      >
        <div className="min-w-0 flex-1">
          <Labeled label="昵称">
            <input name="name" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} className={cx(inputClass, 'mt-1.5 h-11 py-0')} />
          </Labeled>
        </div>
        <Button type="submit" variant="secondary" disabled={Boolean(busy) || !name.trim() || name.trim() === user.name} data-save-name>
          保存
        </Button>
      </form>

      <form
        className="mt-5 space-y-3 border-t border-line pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          void run('password', async () => {
            const r = await changePassword(oldPassword, newPassword);
            if (!r.ok) return { ok: false, text: r.message };
            onMe(r.data);
            setOldPassword('');
            setNewPassword('');
            return { ok: true, text: '密码改好了，其他设备已经下线。' };
          });
        }}
      >
        <p className="text-[15px] font-medium text-ink">修改密码</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="原来的密码">
            <input type="password" autoComplete="current-password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} className={cx(inputClass, 'mt-1.5 h-11 py-0')} />
          </Labeled>
          <Labeled label="新密码">
            <input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="至少 8 位，有字母和数字" className={cx(inputClass, 'mt-1.5 h-11 py-0')} />
          </Labeled>
        </div>
        <Button type="submit" variant="secondary" disabled={Boolean(busy) || !oldPassword || !newPassword} data-save-password>
          改密码
        </Button>
      </form>

      <div className="mt-5 border-t border-line pt-5">
        <p className="text-[15px] font-medium text-ink">登录着的设备</p>
        <ul className="mt-2 divide-y divide-line" data-devices={me.sessions.length}>
          {me.sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <Icon name="monitor" className="h-5 w-5 text-ink-4" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{s.device}</span>
                <span className="block text-xs text-ink-3">最近使用：{agoText(s.seenAt, now)}</span>
              </span>
              {s.current ? (
                <Badge tone="ok">这台设备</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void run('kick', async () => {
                      const r = await kickDevice(s.id);
                      if (r.ok) onMe({ user, sessions: r.data.sessions });
                      return r.ok ? { ok: true, text: '那台设备已经下线。' } : { ok: false, text: r.message };
                    })
                  }
                >
                  下线
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-2 border-t border-line pt-5">
        {deleting ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run('delete', async () => {
                const r = await deleteAccount(confirmPassword);
                if (!r.ok) return { ok: false, text: r.message };
                onLoggedOut();
                return { ok: true, text: '账号注销了。' };
              });
            }}
          >
            <p className="text-[13px] leading-6 text-ink-2">注销会删掉账号和账号里的学习数据，没用完的问答点也一起作废，不能恢复。这台设备上现有的数据会留着，下次在这台设备登录或注册时带进那个账号。输入密码确认：</p>
            <input type="password" autoComplete="current-password" aria-label="密码" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={cx(inputClass, 'h-11 py-0 sm:max-w-xs')} />
            <div className="flex gap-2.5">
              <Button type="submit" variant="danger" size="sm" disabled={Boolean(busy) || !confirmPassword} data-confirm-delete-account>
                确认注销
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setDeleting(false)}>
                不注销了
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="ghost" size="sm" className="-ml-3 text-ink-3" data-delete-account onClick={() => setDeleting(true)}>
            注销账号
          </Button>
        )}
      </div>
    </Card>
  );
}

const KINDS: { id: string; label: string }[] = [
  { id: 'idea', label: '功能建议' },
  { id: 'content', label: '内容有错' },
  { id: 'bug', label: '用着出问题' },
  { id: 'other', label: '其他' },
];

/** 帮助反馈：几个常见问题，和一个提意见的表单（存到服务器的数据库里） */
export function FeedbackPane({ page }: { page: string }) {
  const [kind, setKind] = useState('idea');
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  /* 提交后表单整个换成「收到了」：刚点的按钮没了，焦点放到这条提示上，读屏也会念出来 */
  const doneBox = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (done) doneBox.current?.focus();
  }, [done]);
  const [error, setError] = useState('');
  const faq: { q: string; a: string }[] = [
    { q: '为什么答对了考点还没掌握？', a: '一个考点要确定地答对够数（常考的要两道不同的题）才算掌握。点「没把握」答对的不算。' },
    { q: '数据存在哪？换手机怎么办？', a: '存在你的账号里，这台设备的浏览器里也留一份。换设备登录就能接着用；退出登录时，这台设备上的那份会清掉。也可以在「设置」里导出备份。' },
    { q: '题目或解析有错怎么办？', a: '答题页右上角的旗子可以直接报错，会带上题号。这里也可以说。' },
    { q: 'AI 说的能信吗？', a: 'AI 只围绕当前这道题和它的法条回答，可能有错，以法条原文为准。没经过人工审核的内容都标了「待审」。' },
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const r = await sendFeedback(kind, text, contact, page);
    setBusy(false);
    if (!r.ok) setError(r.message);
    else {
      setDone(true);
      setText('');
    }
  };

  return (
    <>
      <Card>
        <h2 className="text-base font-bold text-ink">常见问题</h2>
        <div className="mt-2 divide-y divide-line">
          {faq.map((item) => (
            <details key={item.q} className="group py-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded text-[15px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                {item.q}
                <Icon name="down" className="h-4 w-4 text-ink-4 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-sm leading-6 text-ink-2">{item.a}</p>
            </details>
          ))}
        </div>
      </Card>

      <Card data-feedback>
        <h2 className="text-base font-bold text-ink">提意见</h2>
        {done ? (
          <div ref={doneBox} tabIndex={-1} role="status" className="outline-none">
            <Notice tone="ok" title="收到了，谢谢" className="mt-3" data-feedback-done>
              我们会看每一条。
              <button type="button" className="ml-1 inline-flex min-h-10 items-center font-medium underline" onClick={() => setDone(false)}>
                再提一条
              </button>
            </Notice>
          </div>
        ) : (
          <form className="mt-3 space-y-4" onSubmit={(e) => void submit(e)}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="类型">
              {KINDS.map((k) => (
                <Chip key={k.id} active={kind === k.id} onClick={() => setKind(k.id)}>
                  {k.label}
                </Chip>
              ))}
            </div>
            <Labeled label="说说看">
              <textarea name="text" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="哪里不好用、想要什么、哪道题有问题" className={cx(inputClass, 'mt-1.5 resize-y')} />
            </Labeled>
            <Labeled label="联系方式（选填）" hint="想收到回复就留一个微信、手机号或邮箱。">
              <input name="contact" maxLength={80} value={contact} onChange={(e) => setContact(e.target.value)} className={cx(inputClass, 'mt-1.5 h-11 py-0 sm:max-w-sm')} />
            </Labeled>
            {error ? <Notice tone="bad">{error}</Notice> : null}
            <Button type="submit" disabled={busy || text.trim().length < 5} data-feedback-submit>
              {busy ? '正在提交……' : '提交'}
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}
