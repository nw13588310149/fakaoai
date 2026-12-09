import assert from 'node:assert/strict';
import { test } from 'node:test';

/* 用内存里的数据库，不碰真文件：要在导入 lib/db.ts 之前设好 */
process.env.FAKAO_DB = ':memory:';

const { createSession, createUser, sessionOf, userById } = await import('../lib/auth.ts');
const { cancelOrder, changePoints, confirmOrder, createOrder, DEFAULT_CONFIG, getConfig, LIMITS, listOrders, listPlans, listUsers, overview, pointLog, savePlan, setConfig, setDisabled, setRole } = await import('../lib/billing.ts');

const T0 = new Date(2026, 11, 9, 12).getTime();
const PASS = 'abc12345';
let seq = 0;
const newUser = (name = '用户') => {
  seq++;
  const user = createUser(`1380000${String(1000 + seq)}`, PASS, name, T0 + seq);
  assert.ok(user);
  return user;
};

test('套餐：默认两档（入门 199、旗舰 499），管理员能改、能下架、能新加，写得不对的不收', () => {
  const plans = listPlans(false, T0);
  assert.deepEqual(
    plans.map((p) => [p.id, p.name, p.price]),
    [
      ['starter', '入门', 19900],
      ['flagship', '旗舰', 49900],
    ],
  );
  assert.ok(plans.every((p) => p.points > 0 && p.enabled));

  const changed = savePlan({ id: 'starter', name: '入门', price: 19900, points: 2500, blurb: '改过', features: ['送 2500 个问答点', '', '  '], enabled: true, sort: 1 }, T0);
  assert.ok(typeof changed !== 'string');
  assert.equal(listPlans(false, T0).find((p) => p.id === 'starter')?.points, 2500);
  assert.deepEqual(listPlans(false, T0).find((p) => p.id === 'starter')?.features, ['送 2500 个问答点'], '空的条目丢掉');

  /* 下架：用户看不到，管理端还看得到 */
  savePlan({ id: 'flagship', name: '旗舰', price: 49900, points: 6000, blurb: '', features: [], enabled: false, sort: 2 }, T0);
  assert.deepEqual(
    listPlans(false, T0).map((p) => p.id),
    ['starter'],
  );
  assert.equal(listPlans(true, T0).length, 2);
  savePlan({ id: 'flagship', name: '旗舰', price: 49900, points: 6000, blurb: '', features: [], enabled: true, sort: 2 }, T0);

  /* 新加一档 */
  assert.ok(typeof savePlan({ id: 'pro', name: '专业', price: 29900, points: 3500, sort: 3 }, T0) !== 'string');
  assert.equal(listPlans(true, T0).length, 3);
  savePlan({ id: 'pro', name: '专业', price: 29900, points: 3500, sort: 3, enabled: false }, T0);

  for (const bad of [null, {}, { id: 'A b', name: 'x', price: 1, points: 1 }, { id: 'ok', name: '', price: 1, points: 1 }, { id: 'ok', name: 'x', price: -1, points: 1 }, { id: 'ok', name: 'x', price: 1.5, points: 1 }, { id: 'ok', name: 'x', price: 1, points: -3 }]) {
    assert.equal(typeof savePlan(bad, T0), 'string', JSON.stringify(bad));
  }
});

test('配置：注册送多少点、问一次扣多少点、收款说明、统一法考日期都能改，写得不对的不收', () => {
  assert.deepEqual(getConfig(), DEFAULT_CONFIG);
  assert.equal(setConfig({ signupPoints: 50, askCost: 2, payNote: '  微信转账后把订单号发给客服  ', examDate: '2027-09-19' }), null);
  assert.deepEqual(getConfig(), { signupPoints: 50, askCost: 2, payNote: '微信转账后把订单号发给客服', examDate: '2027-09-19' });
  assert.equal(typeof setConfig({ signupPoints: -1 }), 'string');
  assert.equal(typeof setConfig({ askCost: 1.5 }), 'string');
  assert.equal(typeof setConfig({ examDate: '2027-02-30' }), 'string');
  assert.equal(typeof setConfig({ examDate: '明年九月' }), 'string');
  assert.equal(typeof setConfig('x'), 'string');
  assert.equal(getConfig().signupPoints, 50, '没收的不动原来的');
  assert.equal(getConfig().examDate, '2027-09-19', '格式不对的日期不动原来的');
  assert.equal(setConfig({ examDate: '' }), null, '留空表示暂未公布');
  assert.equal(getConfig().examDate, '');
  assert.equal(setConfig({ payNote: '字'.repeat(LIMITS.payNote + 50) }), null);
  assert.equal(getConfig().payNote.length, LIMITS.payNote, '太长的截断');
  setConfig({ signupPoints: DEFAULT_CONFIG.signupPoints, askCost: DEFAULT_CONFIG.askCost, payNote: '', examDate: DEFAULT_CONFIG.examDate });
});

test('问答点：加减都记流水，不够扣时一点都不动', () => {
  const user = newUser();
  assert.equal(changePoints(user.id, 20, 'signup', '', user.id, T0), 20);
  assert.equal(changePoints(user.id, -1, 'ask', 'q1', user.id, T0 + 1), 19);
  assert.equal(changePoints(user.id, -30, 'ask', 'q2', user.id, T0 + 2), null, '不够扣');
  assert.equal(userById(user.id)?.points, 19, '不够扣时余额不变');
  assert.equal(changePoints(user.id, 1, 'refund', 'q1', user.id, T0 + 3), 20, '没问成退回');
  assert.equal(changePoints('没有这个人', 5, 'admin', '', 'x', T0), null);
  assert.deepEqual(
    pointLog(user.id).map((e) => [e.delta, e.balance, e.reason]),
    [
      [1, 20, 'refund'],
      [-1, 19, 'ask'],
      [20, 20, 'signup'],
    ],
    '流水从新到旧，没扣成的那次不记',
  );
});

test('订单：下单是待确认，管理员确认到账才给点，重复确认不会重复给', () => {
  const user = newUser();
  const admin = newUser('管理员');
  const starter = listPlans(false, T0).find((p) => p.id === 'starter');
  assert.ok(starter);

  assert.equal(createOrder(user, 'no-such-plan', T0), 'no_plan');
  assert.equal(createOrder(user, 'pro', T0), 'no_plan', '下架的套餐买不了');
  const order = createOrder(user, 'starter', T0);
  assert.ok(typeof order !== 'string');
  assert.deepEqual([order.status, order.price, order.points, order.planName], ['pending', starter.price, starter.points, '入门']);
  assert.match(order.id, /^\d{8}-[A-Z0-9]+$/, '订单号是日期加一串字母数字');
  assert.equal(userById(user.id)?.points, 0, '下单还没给点');

  /* 改了套餐以后，已经下的单按下单时的算 */
  savePlan({ ...starter, points: starter.points + 999 }, T0 + 1);
  const paid = confirmOrder(order.id, admin.id, T0 + 10);
  assert.ok(typeof paid !== 'string');
  assert.equal(paid.status, 'paid');
  assert.equal(userById(user.id)?.points, starter.points, '给的是下单时的点数');
  assert.equal(userById(user.id)?.plan, 'starter', '记下档位');
  assert.equal(confirmOrder(order.id, admin.id, T0 + 11), 'not_pending');
  assert.equal(userById(user.id)?.points, starter.points, '重复确认不重复给点');
  assert.equal(confirmOrder('没有这个单', admin.id, T0), 'not_found');
  savePlan(starter, T0 + 12);

  /* 再买旗舰：档位记贵的那个，点数累加 */
  const second = createOrder(user, 'flagship', T0 + 20);
  assert.ok(typeof second !== 'string');
  confirmOrder(second.id, admin.id, T0 + 21);
  assert.equal(userById(user.id)?.plan, 'flagship');
  assert.equal(userById(user.id)?.points, starter.points + second.points);

  /* 取消：只能取消待确认的；用户只能取消自己的 */
  const third = createOrder(user, 'starter', T0 + 30);
  assert.ok(typeof third !== 'string');
  assert.equal(cancelOrder(third.id, admin.id, T0 + 31, admin.id), false, '别人的单取消不了');
  assert.equal(cancelOrder(third.id, user.id, T0 + 31, user.id), true);
  assert.equal(cancelOrder(third.id, user.id, T0 + 32, user.id), false);
  assert.equal(confirmOrder(third.id, admin.id, T0 + 33), 'not_pending', '取消了的单不能再确认');
  assert.equal(cancelOrder(order.id, admin.id, T0 + 34), false, '已到账的单不能取消');

  /* 没处理的单太多就不让再下 */
  for (let i = 0; i < LIMITS.pendingOrders; i++) assert.ok(typeof createOrder(user, 'starter', T0 + 40 + i) !== 'string');
  assert.equal(createOrder(user, 'starter', T0 + 50), 'too_many');

  const mine = listOrders({ userId: user.id }, 20, 0);
  assert.equal(mine.total, 3 + LIMITS.pendingOrders);
  assert.equal(listOrders({ userId: user.id, status: 'paid' }, 20, 0).total, 2);
  assert.equal(listOrders({ q: order.id }, 20, 0).total, 1, '能按订单号搜');
  assert.equal(listOrders({ userId: user.id }, 2, 0).orders.length, 2, '分页');

  const stats = overview(T0 + 60);
  assert.equal(stats.paidOrders, 2);
  assert.equal(stats.revenue, starter.price + second.price);
  assert.equal(stats.pendingOrders, LIMITS.pendingOrders);
});

test('管理员身份和停用：至少留一个管理员；停用后已经登录的也算没登录', () => {
  const a = newUser('甲');
  const b = newUser('乙');
  assert.equal(userById(a.id)?.role, 'user');
  assert.equal(setRole(a.id, 'admin'), true);
  assert.equal(userById(a.id)?.role, 'admin');
  assert.equal(setRole(a.id, 'user'), false, '最后一个管理员不能降');
  assert.equal(setRole(b.id, 'admin'), true);
  assert.equal(setRole(a.id, 'user'), true, '还有别的管理员就能降');
  assert.equal(setRole('没有这个人', 'admin'), false);

  const session = createSession(a.id, 'Chrome', T0);
  assert.ok(sessionOf(session.token, T0 + 1));
  assert.equal(setDisabled(a.id, true), true);
  assert.equal(sessionOf(session.token, T0 + 2), null, '停用后会话不认了');
  assert.equal(userById(a.id)?.disabled, true);
  assert.equal(setDisabled(a.id, false), true);
  assert.equal(userById(a.id)?.disabled, false);

  const found = listUsers('乙', 20, 0);
  assert.equal(found.total, 1);
  assert.deepEqual([found.users[0].name, found.users[0].role], ['乙', 'admin']);
  assert.ok(listUsers('', 3, 0).users.length <= 3);
  assert.equal(listUsers('', 100, 0).total, seq, '前面的测试一共建了这么多个账号');
});
