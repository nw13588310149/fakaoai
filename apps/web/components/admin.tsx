'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, fetchMe, yuan } from '@/lib/account';
import type { Account, PlanInfo, PointEntry } from '@/lib/account';
import { Badge, Button, buttonClass, Card, Chip, cx, Dialog, FOCUS, Icon, inputClass, Logo, Notice, SearchInput, Skeleton, Stat, Toggle, Wordmark } from './ui';
import type { IconName } from './ui';

/*
 * 管理端（地址 /admin）：概览、用户、订单、套餐、设置、反馈。只有管理员能进，数据都从 /api/admin/* 取（那边也验身份，页面只是显示）。
 * 用的是项目自己的组件，没有引外部的后台框架。价格在接口里按分算，页面上按元填。
 */

type Tab = 'overview' | 'users' | 'orders' | 'plans' | 'config' | 'feedback';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'overview', label: '概览', icon: 'chart' },
  { id: 'users', label: '用户', icon: 'user' },
  { id: 'orders', label: '订单', icon: 'clipboard' },
  { id: 'plans', label: '套餐', icon: 'layers' },
  { id: 'config', label: '设置', icon: 'settings' },
  { id: 'feedback', label: '反馈', icon: 'message' },
];

interface AdminUser {
  id: string;
  account: string;
  name: string;
  role: 'user' | 'admin';
  points: number;
  plan: string;
  disabled: boolean;
  createdAt: number;
  seenAt: number | null;
}
interface AdminOrder {
  id: string;
  account: string;
  planName: string;
  price: number;
  points: number;
  status: 'pending' | 'paid' | 'cancelled';
  createdAt: number;
  handledAt: number | null;
}
interface Overview {
  users: number;
  usersToday: number;
  pendingOrders: number;
  paidOrders: number;
  revenue: number;
  pointsGranted: number;
  pointsUsed: number;
  asksToday: number;
  feedback: number;
}
interface Config {
  signupPoints: number;
  askCost: number;
  payNote: string;
  examDate: string;
}
interface FeedbackItem {
  id: number;
  at: number;
  kind: string;
  text: string;
  contact: string;
  page: string;
  account: string;
}
interface Paged {
  total: number;
  page: number;
  pageSize: number;
}

const ORDER_STATUS: Record<AdminOrder['status'], { text: string; tone: 'warn' | 'ok' | 'neutral' }> = {
  pending: { text: '待确认', tone: 'warn' },
  paid: { text: '已到账', tone: 'ok' },
  cancelled: { text: '已取消', tone: 'neutral' },
};
const REASON: Record<string, string> = { signup: '注册赠送', order: '购买套餐', ask: '问 AI', refund: '没问成，退回', admin: '管理员调整' };
const KIND: Record<string, string> = { idea: '建议', content: '题目有错', bug: '用着出问题', other: '其他' };

const dateText = (at: number | null): string => {
  if (!at) return '—';
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const th = 'whitespace-nowrap px-3 py-2.5 text-left text-xs font-medium text-ink-3';
const td = 'px-3 py-3 align-middle text-sm text-ink';

export function AdminPage() {
  /* undefined = 还在确认身份；null = 没登录或不是管理员 */
  const [me, setMe] = useState<Account | null | undefined>(undefined);
  const [denied, setDenied] = useState('');
  const [tab, setTab] = useState<Tab>('overview');

  useEffect(() => {
    let alive = true;
    void fetchMe().then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setMe(null);
        setDenied(r.message);
      } else if (!r.data.user) {
        window.location.replace(`/login?next=${encodeURIComponent('/admin')}`);
      } else if (r.data.user.role !== 'admin') {
        setMe(null);
        setDenied('这个账号不是管理员，进不了管理端。');
      } else setMe(r.data.user);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (me === undefined) {
    return (
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-10" aria-busy="true" aria-label="正在确认身份">
        <Skeleton className="h-12" />
        <Skeleton className="h-64" />
      </main>
    );
  }
  if (me === null) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center" data-admin-denied>
        <Logo size={44} />
        <h1 className="mt-5 text-xl font-bold text-ink">进不了管理端</h1>
        <p className="mt-2 text-sm leading-6 text-ink-3">{denied}</p>
        <a href="/" className={buttonClass('secondary', 'md', 'mt-6')}>
          回到应用
        </a>
      </main>
    );
  }

  return (
    <div className="min-h-dvh lg:pl-56" data-admin={tab}>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <a href="/" className={cx('flex items-center gap-3 rounded-xl px-2 py-1', FOCUS)}>
          <Logo size={36} />
          <Wordmark size="md" />
        </a>
        <p className="mt-5 px-3 text-xs font-medium text-ink-4">管理后台</p>
        <nav className="mt-2 space-y-1" aria-label="管理后台导航">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-admin-tab={t.id}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
              className={cx('flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors', FOCUS, tab === t.id ? 'bg-brand text-brand-fg shadow-cta' : 'text-ink-2 hover:bg-sunken hover:text-ink')}
            >
              <Icon name={t.icon} className="h-[18px] w-[18px]" />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2 px-1">
          <p className="truncate text-xs text-ink-3">
            {me.name} · {me.account}
          </p>
          <a href="/" className={buttonClass('secondary', 'sm', 'w-full')}>
            回到应用
          </a>
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center gap-2 px-4">
          <Logo size={28} />
          <span className="text-sm font-bold text-ink">管理后台</span>
          <a href="/" className={cx('ml-auto rounded text-[13px] text-ink-3 underline-offset-2 hover:underline', FOCUS)}>
            回到应用
          </a>
        </div>
        <nav className="flex gap-1.5 overflow-x-auto px-4 pb-2.5" aria-label="管理后台导航">
          {TABS.map((t) => (
            <Chip key={t.id} active={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </Chip>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <h1 className="mb-5 text-2xl font-bold tracking-tight text-ink">{TABS.find((t) => t.id === tab)?.label}</h1>
        <div key={tab} className="animate-rise">
          {tab === 'overview' ? <OverviewPane onGo={setTab} /> : null}
          {tab === 'users' ? <UsersPane selfId={me.id} /> : null}
          {tab === 'orders' ? <OrdersPane /> : null}
          {tab === 'plans' ? <PlansPane /> : null}
          {tab === 'config' ? <ConfigPane /> : null}
          {tab === 'feedback' ? <FeedbackList /> : null}
        </div>
      </main>
    </div>
  );
}

/* ---------- 共用的小东西 ---------- */

function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
      <table className="w-full min-w-[640px] border-collapse">
        <thead>
          <tr className="border-b border-line bg-sunken/50">
            {head.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty ? <p className="px-4 py-8 text-center text-sm text-ink-3">没有数据。</p> : null}
    </div>
  );
}

function Pager({ paged, onPage }: { paged: Paged; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(paged.total / paged.pageSize));
  return (
    <div className="mt-3 flex items-center justify-between gap-3 text-[13px] text-ink-3">
      <span className="num">
        共 {paged.total} 条 · 第 {paged.page} / {pages} 页
      </span>
      <span className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={paged.page <= 1} onClick={() => onPage(paged.page - 1)}>
          上一页
        </Button>
        <Button size="sm" variant="secondary" disabled={paged.page >= pages} onClick={() => onPage(paged.page + 1)}>
          下一页
        </Button>
      </span>
    </div>
  );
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

const field = cx(inputClass, 'mt-1.5 h-10 py-0');
/* 输入框里的字转成 0 或正整数；不是就返回 null */
const wholeNumber = (text: string): number | null => (/^\d{1,8}$/.test(text.trim()) ? Number(text.trim()) : null);

/* ---------- 概览 ---------- */

function OverviewPane({ onGo }: { onGo: (tab: Tab) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    void api<Overview>('/api/admin/overview').then((r) => (r.ok ? setData(r.data) : setProblem(r.message)));
  }, []);
  if (problem) return <Notice tone="bad">{problem}</Notice>;
  if (!data) return <Skeleton className="h-48" />;
  return (
    <div data-overview>
      {data.pendingOrders > 0 ? (
        <Notice tone="warn" className="mb-4" title={`有 ${data.pendingOrders} 个订单等你确认`}>
          收到款以后到「订单」里点「确认到账」，问答点才会加给用户。
          <button type="button" onClick={() => onGo('orders')} className="ml-1 cursor-pointer font-semibold underline underline-offset-2">
            去处理
          </button>
        </Notice>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="用户" value={data.users} unit="人" hint={`今天新增 ${data.usersToday}`} />
        <Stat label="已到账订单" value={data.paidOrders} unit="单" hint={`待确认 ${data.pendingOrders}`} />
        <Stat label="收款合计" value={`¥${yuan(data.revenue)}`} tone="ok" hint="按已到账的订单算" />
        <Stat label="今天问 AI" value={data.asksToday} unit="次" />
        <Stat label="发出的问答点" value={data.pointsGranted} unit="点" hint="注册赠送、套餐、手动加的" />
        <Stat label="用掉的问答点" value={data.pointsUsed} unit="点" />
        <Stat label="用户反馈" value={data.feedback} unit="条" />
      </div>
      <p className="mt-4 text-xs leading-5 text-ink-4">现在没有接在线支付：用户下单后按「设置」里的收款说明付款，由管理员在「订单」里确认。</p>
    </div>
  );
}

/* ---------- 用户 ---------- */

function UsersPane({ selfId }: { selfId: string }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<({ users: AdminUser[] } & Paged) | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [adjust, setAdjust] = useState<AdminUser | null>(null);
  const [logOf, setLogOf] = useState<AdminUser | null>(null);
  /* 档位存的是套餐编号，表里显示套餐的名字 */
  const [planNames, setPlanNames] = useState<Record<string, string>>({});
  useEffect(() => {
    void api<{ plans: PlanInfo[] }>('/api/admin/plans').then((r) => (r.ok ? setPlanNames(Object.fromEntries(r.data.plans.map((p) => [p.id, p.name]))) : undefined));
  }, []);

  const load = useCallback(async () => {
    const r = await api<{ users: AdminUser[] } & Paged>(`/api/admin/users?q=${encodeURIComponent(q)}&page=${page}`);
    if (r.ok) {
      setData(r.data);
      setProblem('');
    } else setProblem(r.message);
  }, [q, page]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), q ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, q]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    const r = await api('/api/admin/users', 'POST', body);
    setBusy(false);
    if (!r.ok) setProblem(r.message);
    await load();
    return r.ok;
  };

  return (
    <div data-admin-users={data?.total ?? ''}>
      <SearchInput
        value={q}
        onChange={(v) => {
          setQ(v);
          setPage(1);
        }}
        placeholder="按手机号、邮箱或昵称搜"
        label="搜用户"
        className="mb-3 max-w-sm"
      />
      {problem ? (
        <Notice tone="bad" className="mb-3">
          {problem}
        </Notice>
      ) : null}
      {data ? (
        <>
          <Table head={['账号 / 昵称', '身份', '问答点', '档位', '注册 / 最近使用', '操作']} empty={!data.users.length}>
            {data.users.map((u) => (
              <tr key={u.id} data-user-row={u.account}>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <span className="num block font-medium">{u.account}</span>
                  <span className="block text-xs text-ink-3">{u.name}</span>
                </td>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <span className="flex gap-1.5">
                    {u.role === 'admin' ? <Badge tone="brand">管理员</Badge> : <Badge>用户</Badge>}
                    {u.disabled ? <Badge tone="bad">已停用</Badge> : null}
                  </span>
                </td>
                <td className={cx(td, 'num font-semibold')} data-user-points>
                  {u.points}
                </td>
                <td className={cx(td, 'whitespace-nowrap')}>{u.plan ? (planNames[u.plan] ?? u.plan) : '—'}</td>
                <td className={cx(td, 'num whitespace-nowrap text-xs text-ink-3')}>
                  <span className="block">{dateText(u.createdAt)}</span>
                  <span className="block">{dateText(u.seenAt)}</span>
                </td>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <span className="flex gap-1">
                    <Button size="sm" variant="secondary" data-adjust-points onClick={() => setAdjust(u)}>
                      加减点
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setLogOf(u)}>
                      记录
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act({ id: u.id, action: 'role', role: u.role === 'admin' ? 'user' : 'admin' })}>
                      {u.role === 'admin' ? '取消管理员' : '设为管理员'}
                    </Button>
                    {u.id !== selfId ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act({ id: u.id, action: 'disable', disabled: !u.disabled })}>
                        {u.disabled ? '恢复' : '停用'}
                      </Button>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
          <Pager paged={data} onPage={setPage} />
        </>
      ) : (
        <Skeleton className="h-64" />
      )}

      {adjust ? <AdjustDialog user={adjust} onClose={() => setAdjust(null)} onSubmit={(delta, note) => act({ id: adjust.id, action: 'points', delta, note })} /> : null}
      {logOf ? <PointLogDialog user={logOf} onClose={() => setLogOf(null)} /> : null}
    </div>
  );
}

function AdjustDialog({ user, onClose, onSubmit }: { user: AdminUser; onClose: () => void; onSubmit: (delta: number, note: string) => Promise<boolean> }) {
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const n = wholeNumber(amount);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!n) return;
    setBusy(true);
    const ok = await onSubmit(sign * n, note);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={`给 ${user.account} 加减问答点`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)} data-adjust-form>
        <p className="num text-sm text-ink-3">现在有 {user.points} 点。</p>
        <div className="flex gap-2" role="group" aria-label="加还是减">
          <Chip active={sign === 1} onClick={() => setSign(1)}>
            加
          </Chip>
          <Chip active={sign === -1} onClick={() => setSign(-1)}>
            减
          </Chip>
        </div>
        <Labeled label="多少点">
          <input name="amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
        </Labeled>
        <Labeled label="备注（选填，只有管理员看得到）">
          <input name="note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </Labeled>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !n} data-adjust-submit>
          {busy ? '请稍等……' : `${sign === 1 ? '加' : '减'} ${n ?? 0} 点`}
        </Button>
      </form>
    </Dialog>
  );
}

function PointLogDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [log, setLog] = useState<PointEntry[] | null>(null);
  useEffect(() => {
    void api<{ log: PointEntry[] }>(`/api/admin/points?user=${encodeURIComponent(user.id)}`).then((r) => setLog(r.ok ? r.data.log : []));
  }, [user.id]);
  return (
    <Dialog title={`${user.account} 的问答点记录`} onClose={onClose} tall>
      {log === null ? (
        <Skeleton className="h-40" />
      ) : log.length ? (
        <ul className="divide-y divide-line">
          {log.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">
                  {REASON[e.reason] ?? e.reason}
                  {e.reason === 'admin' && e.ref ? <span className="text-ink-3">（{e.ref}）</span> : null}
                </span>
                <span className="num block text-xs text-ink-3">{dateText(e.at)}</span>
              </span>
              <span className={cx('num text-sm font-semibold', e.delta > 0 ? 'text-ok-ink' : 'text-ink-2')}>
                {e.delta > 0 ? '+' : ''}
                {e.delta}
              </span>
              <span className="num w-20 text-right text-xs text-ink-3">余 {e.balance}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-ink-3">还没有记录。</p>
      )}
      <p className="mt-3 text-xs text-ink-4">只显示最近 50 条。</p>
    </Dialog>
  );
}

/* ---------- 订单 ---------- */

function OrdersPane() {
  const [status, setStatus] = useState('pending');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<({ orders: AdminOrder[] } & Paged) | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<AdminOrder | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ orders: AdminOrder[] } & Paged>(`/api/admin/orders?status=${status}&q=${encodeURIComponent(q)}&page=${page}`);
    if (r.ok) {
      setData(r.data);
      setProblem('');
    } else setProblem(r.message);
  }, [status, q, page]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), q ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, q]);

  const act = async (id: string, action: 'confirm' | 'cancel') => {
    setBusy(true);
    const r = await api('/api/admin/orders', 'POST', { id, action });
    setBusy(false);
    setConfirming(null);
    if (!r.ok) setProblem(r.message);
    await load();
  };

  const filters = [
    { id: 'pending', label: '待确认' },
    { id: 'paid', label: '已到账' },
    { id: 'cancelled', label: '已取消' },
    { id: '', label: '全部' },
  ];

  return (
    <div data-admin-orders={data?.total ?? ''}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <Chip
            key={f.id}
            active={status === f.id}
            onClick={() => {
              setStatus(f.id);
              setPage(1);
            }}
          >
            {f.label}
          </Chip>
        ))}
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="按账号或订单号搜"
          label="搜订单"
          className="ml-auto w-full max-w-xs"
        />
      </div>
      {problem ? (
        <Notice tone="bad" className="mb-3">
          {problem}
        </Notice>
      ) : null}
      {data ? (
        <>
          <Table head={['订单号 / 下单时间', '账号', '套餐', '金额', '状态', '操作']} empty={!data.orders.length}>
            {data.orders.map((o) => (
              <tr key={o.id} data-order-row={o.status}>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <span className="num block font-medium">{o.id}</span>
                  <span className="num block text-xs text-ink-3">{dateText(o.createdAt)}</span>
                </td>
                <td className={cx(td, 'num whitespace-nowrap')}>{o.account}</td>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <span className="block">{o.planName}</span>
                  <span className="num block text-xs text-ink-3">{o.points} 点</span>
                </td>
                <td className={cx(td, 'num whitespace-nowrap font-semibold')}>¥{yuan(o.price)}</td>
                <td className={cx(td, 'whitespace-nowrap')}>
                  <Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].text}</Badge>
                  {o.handledAt ? <span className="num mt-1 block text-xs text-ink-3">{dateText(o.handledAt)}</span> : null}
                </td>
                <td className={cx(td, 'whitespace-nowrap')}>
                  {o.status === 'pending' ? (
                    <span className="flex gap-1.5">
                      <Button size="sm" data-confirm-order onClick={() => setConfirming(o)}>
                        确认到账
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(o.id, 'cancel')}>
                        取消
                      </Button>
                    </span>
                  ) : (
                    <span className="text-ink-4">—</span>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pager paged={data} onPage={setPage} />
        </>
      ) : (
        <Skeleton className="h-64" />
      )}

      {confirming ? (
        <Dialog title="确认收到这笔款？" onClose={() => setConfirming(null)}>
          <p className="text-sm leading-7 text-ink-2">
            订单 <strong className="num font-semibold text-ink">{confirming.id}</strong>，{confirming.account}，{confirming.planName} ¥{yuan(confirming.price)}。确认后会立刻给这个账号加 <strong className="num font-semibold text-ink">{confirming.points}</strong> 个问答点，不能撤回（加错了只能到「用户」里手动减）。
          </p>
          <div className="mt-5 flex gap-3">
            <Button className="flex-1" size="lg" disabled={busy} data-confirm-order-yes onClick={() => void act(confirming.id, 'confirm')}>
              {busy ? '请稍等……' : '收到了，确认到账'}
            </Button>
            <Button className="flex-1" size="lg" variant="secondary" onClick={() => setConfirming(null)}>
              先不确认
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/* ---------- 套餐 ---------- */

interface PlanDraft {
  id: string;
  name: string;
  price: string;
  points: string;
  blurb: string;
  features: string;
  sort: string;
  enabled: boolean;
}
const toDraft = (p: PlanInfo): PlanDraft => ({ id: p.id, name: p.name, price: yuan(p.price), points: String(p.points), blurb: p.blurb, features: p.features.join('\n'), sort: String(p.sort), enabled: p.enabled });
const EMPTY_DRAFT: PlanDraft = { id: '', name: '', price: '', points: '', blurb: '', features: '', sort: '9', enabled: true };

function PlansPane() {
  const [plans, setPlans] = useState<PlanInfo[] | null>(null);
  const [problem, setProblem] = useState('');
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    const r = await api<{ plans: PlanInfo[] }>('/api/admin/plans');
    if (r.ok) setPlans(r.data.plans);
    else setProblem(r.message);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (problem) return <Notice tone="bad">{problem}</Notice>;
  if (!plans) return <Skeleton className="h-64" />;
  return (
    <div data-admin-plans={plans.length}>
      <p className="mb-4 text-[13px] leading-6 text-ink-3">改了马上生效，用户在「套餐与问答点」里看到的就是这里的内容。已经下的单按下单时的价格和点数算，不受影响。套餐不能删，不卖了就下架。</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {plans.map((p) => (
          <PlanForm key={p.id} initial={toDraft(p)} isNew={false} onSaved={load} />
        ))}
        {adding ? (
          <PlanForm
            initial={EMPTY_DRAFT}
            isNew
            onSaved={async () => {
              setAdding(false);
              await load();
            }}
            onCancel={() => setAdding(false)}
          />
        ) : null}
      </div>
      {adding ? null : (
        <Button className="mt-4" variant="secondary" data-plan-add onClick={() => setAdding(true)}>
          <Icon name="plus" className="h-4 w-4" />
          新加一档
        </Button>
      )}
    </div>
  );
}

function PlanForm({ initial, isNew, onSaved, onCancel }: { initial: PlanDraft; isNew: boolean; onSaved: () => Promise<void>; onCancel?: () => void }) {
  const [d, setD] = useState<PlanDraft>(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (patch: Partial<PlanDraft>) => {
    setD((prev) => ({ ...prev, ...patch }));
    setNote(null);
  };
  const priceOk = /^\d{1,6}(\.\d{1,2})?$/.test(d.price.trim());
  const points = wholeNumber(d.points);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!priceOk || points === null) {
      setNote({ ok: false, text: '价格要是数字（最多两位小数），问答点要是整数。' });
      return;
    }
    setBusy(true);
    const body = { id: d.id.trim(), name: d.name, price: Math.round(Number(d.price) * 100), points, blurb: d.blurb, features: d.features.split('\n'), sort: wholeNumber(d.sort) ?? 9, enabled: d.enabled };
    const r = await api('/api/admin/plans', 'POST', body);
    setBusy(false);
    if (!r.ok) {
      setNote({ ok: false, text: r.message });
      return;
    }
    setNote({ ok: true, text: '保存了。' });
    await onSaved();
  };
  return (
    <Card data-plan-form={isNew ? 'new' : d.id}>
      <form className="space-y-3.5" onSubmit={(e) => void submit(e)}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">{isNew ? '新的一档' : d.name || d.id}</h2>
          {isNew ? null : <Badge tone={d.enabled ? 'ok' : 'neutral'}>{d.enabled ? '上架中' : '已下架'}</Badge>}
        </div>
        {isNew ? (
          <Labeled label="编号" hint="小写英文字母开头，定了不能改，比如 pro。">
            <input name="id" value={d.id} onChange={(e) => set({ id: e.target.value })} className={field} />
          </Labeled>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <Labeled label="名字">
            <input name="name" maxLength={20} value={d.name} onChange={(e) => set({ name: e.target.value })} className={field} />
          </Labeled>
          <Labeled label="价格（元）">
            <input name="price" inputMode="decimal" value={d.price} onChange={(e) => set({ price: e.target.value })} aria-invalid={!priceOk || undefined} className={field} />
          </Labeled>
          <Labeled label="送问答点">
            <input name="points" inputMode="numeric" value={d.points} onChange={(e) => set({ points: e.target.value })} aria-invalid={points === null || undefined} className={field} />
          </Labeled>
        </div>
        <Labeled label="一句话说明">
          <input name="blurb" maxLength={60} value={d.blurb} onChange={(e) => set({ blurb: e.target.value })} className={field} />
        </Labeled>
        <Labeled label="包含什么" hint="一行一条，最多 8 条。送多少问答点会自动显示在价格下面，这里不用再写。">
          <textarea name="features" rows={3} value={d.features} onChange={(e) => set({ features: e.target.value })} className={cx(inputClass, 'mt-1.5 resize-y')} />
        </Labeled>
        <div className="flex flex-wrap items-end gap-4">
          <Labeled label="排序">
            <input name="sort" inputMode="numeric" value={d.sort} onChange={(e) => set({ sort: e.target.value })} className={cx(field, 'w-20')} />
          </Labeled>
          <div className="min-w-40 flex-1">
            <Toggle label="上架" hint={d.enabled ? '用户能看到、能买' : '用户看不到'} checked={d.enabled} onChange={(enabled) => set({ enabled })} />
          </div>
        </div>
        {note ? (
          <Notice tone={note.ok ? 'ok' : 'bad'} data-plan-note={note.ok ? 'ok' : 'bad'}>
            {note.text}
          </Notice>
        ) : null}
        <div className="flex gap-2.5">
          <Button type="submit" disabled={busy || !d.name.trim()} data-plan-save>
            {busy ? '请稍等……' : '保存'}
          </Button>
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              不加了
            </Button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

/* ---------- 设置 ---------- */

function ConfigPane() {
  const [signup, setSignup] = useState('');
  const [cost, setCost] = useState('');
  const [payNote, setPayNote] = useState('');
  const [examDate, setExamDate] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void api<Config>('/api/admin/config').then((r) => {
      if (!r.ok) {
        setNote({ ok: false, text: r.message });
        return;
      }
      setSignup(String(r.data.signupPoints));
      setCost(String(r.data.askCost));
      setPayNote(r.data.payNote);
      setExamDate(r.data.examDate ?? '');
      setLoaded(true);
    });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const signupPoints = wholeNumber(signup);
    const askCost = wholeNumber(cost);
    if (signupPoints === null || askCost === null) {
      setNote({ ok: false, text: '两个点数都要填 0 或正整数。' });
      return;
    }
    setBusy(true);
    const r = await api<Config>('/api/admin/config', 'POST', { signupPoints, askCost, payNote, examDate });
    setBusy(false);
    setNote(r.ok ? { ok: true, text: '保存了，马上生效。' } : { ok: false, text: r.message });
  };

  if (!loaded) return note ? <Notice tone="bad">{note.text}</Notice> : <Skeleton className="h-64" />;
  return (
    <Card className="max-w-2xl" data-admin-config>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Labeled label="新注册送多少问答点" hint="只对以后注册的账号有效。填 0 就是不送。">
            <input name="signupPoints" inputMode="numeric" value={signup} onChange={(e) => setSignup(e.target.value)} className={field} />
          </Labeled>
          <Labeled label="问 AI 一次扣多少点" hint="填 0 就是问 AI 不扣点。">
            <input name="askCost" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} className={field} />
          </Labeled>
        </div>
        <Labeled label="统一法考日期" hint="全国法考统一时间（留空表示待公布）。全站首页、欢迎页、学习计划与登录页都直接从服务器读取这里计算倒计时。">
          <input type="date" name="examDate" value={examDate} onChange={(e) => setExamDate(e.target.value)} className={cx(field, 'sm:max-w-[14rem]')} />
        </Labeled>
        <Labeled label="收款说明" hint="用户下单后看到的一段话：怎么付款（比如微信、支付宝转给谁）、付完怎么联系你。最多 600 字。不要写密码这类不能公开的东西，所有登录的用户都看得到。">
          <textarea name="payNote" rows={5} maxLength={600} value={payNote} onChange={(e) => setPayNote(e.target.value)} className={cx(inputClass, 'mt-1.5 resize-y')} />
        </Labeled>
        {note ? (
          <Notice tone={note.ok ? 'ok' : 'bad'} data-config-note={note.ok ? 'ok' : 'bad'}>
            {note.text}
          </Notice>
        ) : null}
        <Button type="submit" disabled={busy} data-config-save>
          {busy ? '请稍等……' : '保存'}
        </Button>
      </form>
    </Card>
  );
}

/* ---------- 反馈 ---------- */

function FeedbackList() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<({ items: FeedbackItem[] } & Paged) | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    void api<{ items: FeedbackItem[] } & Paged>(`/api/admin/feedback?page=${page}`).then((r) => (r.ok ? setData(r.data) : setProblem(r.message)));
  }, [page]);
  if (problem) return <Notice tone="bad">{problem}</Notice>;
  if (!data) return <Skeleton className="h-64" />;
  return (
    <div data-admin-feedback={data.total}>
      {data.items.length ? (
        <ul className="space-y-3">
          {data.items.map((f) => (
            <li key={f.id} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
              <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <Badge>{KIND[f.kind] ?? f.kind}</Badge>
                <span className="num">{dateText(f.at)}</span>
                {f.account ? <span className="num">{f.account}</span> : null}
                {f.page ? <span className="num">{f.page}</span> : null}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-ink">{f.text}</p>
              {f.contact ? <p className="mt-1.5 text-xs text-ink-3">联系方式：{f.contact}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <p className="text-sm leading-6 text-ink-3">还没有人提意见。</p>
        </Card>
      )}
      <Pager paged={data} onPage={setPage} />
    </div>
  );
}
