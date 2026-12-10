'use client';

import { useCallback, useEffect, useState } from 'react';
import { cancelMyOrder, fetchOrders, fetchWallet, placeOrder, yuan } from '@/lib/account';
import type { MyOrder, PlanInfo, Wallet } from '@/lib/account';
import { formatRoute } from '@/lib/route';
import { loadTutorStatus } from './tutor';
import { Badge, Button, Card, cx, Dialog, Icon, Notice, Page, PageTitle, Skeleton } from './ui';

const STATUS: Record<MyOrder['status'], { text: string; tone: 'warn' | 'ok' | 'neutral' }> = {
  pending: { text: '待确认', tone: 'warn' },
  paid: { text: '已到账', tone: 'ok' },
  cancelled: { text: '已取消', tone: 'neutral' },
};
const REASON: Record<string, string> = { signup: '注册赠送', order: '购买套餐', ask: '问 AI', refund: '没问成，退回', admin: '管理员调整' };

const dateText = (at: number): string => {
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * 套餐与问答点：我还剩多少问答点、有哪几档套餐、下单、我的订单、问答点的来去。
 * 现在没有接在线支付：下单后按管理员写的收款说明付款，管理员确认收到以后问答点才到账，页面上写明。
 * onPoints = 余额变了（打开页面时取到最新的），告诉上层更新顶部栏里的数。
 */
export function Plans({ onPoints }: { onPoints: (points: number, plan: string) => void }) {
  const [wallet, setWallet] = useState<Wallet | null | undefined>(undefined);
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const [placed, setPlaced] = useState<MyOrder | null>(null);
  const [buying, setBuying] = useState<PlanInfo | null>(null);

  const load = useCallback(async () => {
    const [w, o] = await Promise.all([fetchWallet(), fetchOrders()]);
    if (!w.ok) {
      setWallet(null);
      setProblem(w.message);
      return;
    }
    setWallet(w.data);
    setProblem('');
    onPoints(w.data.points, w.data.plan);
    if (o.ok) setOrders(o.data.orders);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* 问答点只能用来问 AI：AI 暂时用不了的时候，买之前要让人知道（不拦着买，可能只是一时连不上） */
  const [aiDown, setAiDown] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadTutorStatus().then((s) => {
      if (alive) setAiDown(!s?.enabled);
    });
    return () => {
      alive = false;
    };
  }, []);

  const buy = async (plan: PlanInfo) => {
    setBusy(plan.id);
    setProblem('');
    const r = await placeOrder(plan.id);
    setBusy('');
    setBuying(null);
    if (!r.ok) {
      setProblem(r.message);
      return;
    }
    setPlaced(r.data.order);
    void load();
  };

  const cancel = async (id: string) => {
    setBusy(id);
    const r = await cancelMyOrder(id);
    setBusy('');
    if (!r.ok) setProblem(r.message);
    void load();
  };

  const back = { href: formatRoute({ name: 'me' }), label: '我的' };

  if (wallet === undefined) {
    return (
      <Page width="normal">
        <PageTitle title="套餐与问答点" back={back} />
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-28" />
          <Skeleton className="h-64" />
        </div>
      </Page>
    );
  }
  if (wallet === null) {
    return (
      <Page width="normal">
        <PageTitle title="套餐与问答点" back={back} />
        <Notice tone="bad">{problem || '没取到，稍后再试。'}</Notice>
        <Button className="mt-4" variant="secondary" onClick={() => void load()}>
          再试一次
        </Button>
      </Page>
    );
  }

  const mine = wallet.plans.find((p) => p.id === wallet.plan);
  const payNote = wallet.payNote.trim();

  return (
    <Page width="normal">
      <PageTitle title="套餐与问答点" sub="问答点用来问 AI：答完题还有不懂的，问一次扣几点。刷题、看解析、错题本这些不用问答点。" back={back} />

      <Card data-wallet={wallet.points}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-ink-3">我的问答点</p>
            <p className="num mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-bold leading-none tracking-tight text-ink">{wallet.points}</span>
              <span className="text-sm text-ink-3">点</span>
              {mine ? <Badge tone="gold">{mine.name}</Badge> : null}
            </p>
          </div>
          <p className="num text-[13px] leading-6 text-ink-3">
            问 AI 一次扣 {wallet.askCost} 点{wallet.askCost > 0 ? `，还能问大约 ${Math.floor(wallet.points / wallet.askCost)} 次` : ''}
          </p>
        </div>
      </Card>

      {problem ? (
        <Notice tone="bad" className="mt-4">
          {problem}
        </Notice>
      ) : null}

      <h2 className="mb-3 mt-6 text-base font-bold text-ink">套餐</h2>
      {aiDown && wallet.plans.length ? (
        <Notice tone="warn" className="mb-4" data-ai-down>
          问 AI 现在暂时用不了，买了问答点也要等恢复以后才能用。不急的话可以晚点再买。
        </Notice>
      ) : null}
      {wallet.plans.length ? (
        <div className="grid gap-4 sm:grid-cols-2" data-plans={wallet.plans.length}>
          {wallet.plans.map((p, i) => (
            <section key={p.id} data-plan={p.id} className={cx('relative flex flex-col rounded-2xl border bg-surface p-5 shadow-card sm:p-6', i === wallet.plans.length - 1 && wallet.plans.length > 1 ? 'border-brand-line' : 'border-line')}>
              {i === wallet.plans.length - 1 && wallet.plans.length > 1 ? <Badge tone="brand" className="absolute right-4 top-4">点数更多</Badge> : null}
              <h3 className="text-lg font-bold text-ink">{p.name}</h3>
              {p.blurb ? <p className="mt-0.5 text-[13px] leading-6 text-ink-3">{p.blurb}</p> : null}
              <p className="num mt-4 flex items-baseline gap-1">
                <span className="text-sm text-ink-2">¥</span>
                <span className="text-4xl font-bold leading-none tracking-tight text-ink">{yuan(p.price)}</span>
              </p>
              <p className="num mt-2 text-sm font-semibold text-brand-ink">含 {p.points} 个问答点</p>
              <ul className="mt-4 flex-1 space-y-1.5 text-[13px] leading-6 text-ink-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-ok" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button className="mt-5 w-full" size="lg" variant={i === wallet.plans.length - 1 ? 'primary' : 'dark'} disabled={busy !== ''} data-buy={p.id} aria-label={`购买${p.name}套餐，¥${yuan(p.price)}`} onClick={() => setBuying(p)}>
                购买
              </Button>
            </section>
          ))}
        </div>
      ) : (
        <Card>
          <p className="text-sm leading-6 text-ink-3">现在没有在卖的套餐。</p>
        </Card>
      )}

      <Notice tone="info" className="mt-4" title="怎么付款">
        现在还没有接在线支付。下单后按下面的说明付款，管理员确认收到以后，问答点才会到账。
        <span className="mt-1 block whitespace-pre-wrap text-ink" data-pay-note>
          {payNote || '管理员还没有填写收款说明，下单后请联系管理员。'}
        </span>
      </Notice>

      <h2 className="mb-3 mt-6 text-base font-bold text-ink">我的订单</h2>
      {orders.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-my-orders={orders.length}>
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5" data-order={o.status}>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">
                  {o.planName} · ¥{yuan(o.price)} · {o.points} 点
                </span>
                <span className="num block text-xs text-ink-3">
                  订单号 {o.id} · {dateText(o.createdAt)}
                </span>
              </span>
              <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].text}</Badge>
              {o.status === 'pending' ? (
                <Button size="sm" variant="ghost" disabled={busy !== ''} data-cancel-order onClick={() => void cancel(o.id)}>
                  取消
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <p className="text-sm leading-6 text-ink-3">还没有订单。</p>
        </Card>
      )}

      <h2 className="mb-3 mt-6 text-base font-bold text-ink">问答点记录</h2>
      {wallet.log.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-point-log={wallet.log.length}>
          {wallet.log.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">{REASON[e.reason] ?? e.reason}</span>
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
        <Card>
          <p className="text-sm leading-6 text-ink-3">还没有记录。</p>
        </Card>
      )}
      <p className="mt-2 px-1 text-xs leading-5 text-ink-4">只显示最近 20 条。</p>

      {buying ? (
        <Dialog title={`购买「${buying.name}」`} onClose={() => setBuying(null)}>
          <p className="text-sm leading-7 text-ink-2">
            ¥{yuan(buying.price)}，含 {buying.points} 个问答点。点「下单」只是生成一个订单，还不会扣钱；按收款说明付款、管理员确认后点数才到账。
          </p>
          {aiDown ? <p className="mt-2 text-[13px] leading-6 text-warn-ink">提醒：问 AI 现在暂时用不了，点数要等恢复以后才能用。</p> : null}
          <div className="mt-5 flex gap-3">
            <Button className="flex-1" size="lg" disabled={busy !== ''} data-buy-confirm onClick={() => void buy(buying)}>
              {busy ? '请稍等……' : '下单'}
            </Button>
            <Button className="flex-1" size="lg" variant="secondary" onClick={() => setBuying(null)}>
              再想想
            </Button>
          </div>
        </Dialog>
      ) : null}

      {placed ? (
        <Dialog title="订单生成了" onClose={() => setPlaced(null)}>
          <div data-order-placed={placed.id}>
            <p className="text-sm leading-7 text-ink-2">
              {placed.planName} · ¥{yuan(placed.price)}。订单号：
              <strong className="num font-semibold text-ink">{placed.id}</strong>
            </p>
            <p className="mt-3 text-[13px] font-medium text-ink">接下来：</p>
            <p className="mt-1 whitespace-pre-wrap rounded-xl bg-sunken px-3.5 py-3 text-sm leading-7 text-ink">{payNote || '管理员还没有填写收款说明，请联系管理员，并把订单号告诉他。'}</p>
            <p className="mt-3 text-xs leading-5 text-ink-3">付款时把订单号告诉管理员。管理员确认后，这一页的订单会变成「已到账」，问答点同时加上。</p>
            <Button className="mt-5 w-full" size="lg" onClick={() => setPlaced(null)}>
              知道了
            </Button>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}
