import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changePassword,
  checkPassword,
  cleanName,
  clearCookie,
  createAttemptLimiter,
  createSession,
  createUser,
  defaultName,
  deleteUser,
  deviceOf,
  dropSession,
  hashPassword,
  listSessions,
  maskAccount,
  MAX_SESSIONS,
  normalizeAccount,
  passwordMatches,
  passwordProblem,
  publicUser,
  renameUser,
  sameOrigin,
  SESSION_COOKIE,
  SESSION_MS,
  sessionCookie,
  sessionOf,
  tokenFrom,
  userOf,
  verifyLogin,
} from '../lib/auth.ts';
import { addFeedback, countFeedback, getDb, readSync, writeSync } from '../lib/db.ts';
import { isSyncKey, mergeWrong, parseSyncItems, resolveItem, SYNC_LIMITS } from '../lib/sync-shared.ts';

/* 测试用内存里的数据库，不碰 var/fakao.db */
process.env.FAKAO_DB = ':memory:';
const T0 = Date.UTC(2026, 11, 9, 4);
const HOUR = 60 * 60 * 1000;

test('账号和密码的规矩', () => {
  assert.equal(normalizeAccount(' 138 0013 8000 '), '13800138000');
  assert.equal(normalizeAccount('138-0013-8000'), '13800138000');
  assert.equal(normalizeAccount('Someone@Example.COM '), 'someone@example.com');
  for (const bad of ['12345', '23800138000', '1380013800', 'no-at-sign', 'a@b', '', null, 42]) assert.equal(normalizeAccount(bad), null, String(bad));

  assert.equal(passwordProblem('abc12345'), null);
  assert.match(passwordProblem('abc123') ?? '', /8 位/);
  assert.match(passwordProblem('abcdefghij') ?? '', /字母又有数字/);
  assert.match(passwordProblem('1234567890') ?? '', /字母又有数字/);
  assert.match(passwordProblem(`a1${'x'.repeat(80)}`) ?? '', /72 位/);
  assert.ok(passwordProblem(undefined));

  assert.equal(maskAccount('13800138000'), '138****8000');
  assert.equal(maskAccount('someone@example.com'), 'so***@example.com');
  /* 没填昵称时的默认昵称：手机号用后 4 位，邮箱用 @ 前面的名字（以前邮箱会变成「考生.com」） */
  assert.equal(defaultName('13800138000'), '考生8000');
  assert.equal(defaultName('audit1211@test.com'), '考生audit121');
  assert.equal(defaultName('li.ming@example.com'), '考生liming');
  assert.equal(defaultName('...@example.com'), '考生');
  assert.equal(cleanName('  小明  '), '小明');
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('一'.repeat(30))?.length, 20);
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36'), 'Windows · Chrome');
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) MicroMessenger/8.0'), 'iPhone / iPad · 微信');
  assert.equal(deviceOf(''), '未知设备');

  const hashed = hashPassword('abc12345');
  assert.ok(!hashed.pass.includes('abc12345'), '库里不存明文');
  assert.ok(checkPassword('abc12345', hashed.pass, hashed.salt));
  assert.ok(!checkPassword('abc12346', hashed.pass, hashed.salt));
  assert.notEqual(hashPassword('abc12345').pass, hashed.pass, '每次的盐不一样');
});

test('注册、登录、会话：令牌只存哈希，过期就不认，能让别的设备下线', () => {
  const user = createUser('13800138000', 'abc12345', '小明', T0);
  assert.ok(user);
  assert.equal(createUser('13800138000', 'other1234', '另一个人', T0), null, '同一个账号不能注册两次');
  assert.deepEqual(publicUser(user), { id: user.id, name: '小明', account: '138****8000', createdAt: T0, role: 'user', points: 0, plan: '' }, '发给浏览器的账号信息：账号打星号，新账号是普通用户、0 点、没有档位');

  assert.equal(verifyLogin('13800138000', 'abc12345')?.id, user.id);
  assert.equal(verifyLogin('13800138000', 'wrong1234'), null);
  assert.equal(verifyLogin('13900139000', 'abc12345'), null, '没有这个账号');

  const phone = createSession(user.id, 'Mozilla/5.0 (iPhone) Safari/605', T0);
  const laptop = createSession(user.id, 'Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537', T0 + HOUR);
  assert.notEqual(phone.token, laptop.token);
  const stored = getDb().prepare('SELECT token FROM sessions').all() as { token: string }[];
  assert.ok(stored.every((row) => row.token !== phone.token && row.token !== laptop.token), '库里存的不是令牌本身');

  assert.equal(sessionOf(laptop.token, T0 + 2 * HOUR)?.user.id, user.id);
  assert.equal(sessionOf('猜的令牌', T0), null);
  assert.equal(sessionOf(undefined, T0), null);
  assert.equal(sessionOf(phone.token, T0 + SESSION_MS + 1), null, '30 天没用就过期');

  /* 用着的会话会往后续期 */
  assert.ok(sessionOf(laptop.token, T0 + SESSION_MS - HOUR));
  assert.ok(sessionOf(laptop.token, T0 + SESSION_MS + 10 * HOUR), '续期以后，原来的到期时间过了也还认');

  const sessions = listSessions(user.id, laptop.id, T0 + 2 * HOUR);
  assert.deepEqual(sessions.map((s) => [s.device, s.current]), [['Windows · Chrome', true], ['iPhone / iPad · Safari', false]]);
  assert.equal(dropSession(user.id, phone.id), true);
  assert.equal(dropSession(user.id, phone.id), false, '已经下线的再删一次返回 false');
  assert.equal(sessionOf(phone.token, T0 + 2 * HOUR), null);
  assert.equal(dropSession('别人的账号', laptop.id), false, '只能动自己账号下的设备');

  renameUser(user.id, '小明同学');
  assert.equal(sessionOf(laptop.token, T0 + 2 * HOUR)?.user.name, '小明同学');
});

test('改密码把别的设备都下线；登录设备太多时挤掉最久没用的；注销连数据一起删', () => {
  const user = createUser('someone@example.com', 'abc12345', '考生', T0);
  assert.ok(user);
  const a = createSession(user.id, 'A', T0);
  const b = createSession(user.id, 'B', T0 + 1);
  assert.equal(passwordMatches(user.id, 'abc12345'), true);
  assert.equal(passwordMatches(user.id, 'nope12345'), false);
  changePassword(user.id, 'new12345', b.id);
  assert.equal(sessionOf(a.token, T0 + 2), null, '别的设备下线了');
  assert.ok(sessionOf(b.token, T0 + 2), '改密码的这台还在');
  assert.equal(verifyLogin('someone@example.com', 'abc12345'), null);
  assert.ok(verifyLogin('someone@example.com', 'new12345'));

  const tokens = Array.from({ length: MAX_SESSIONS + 2 }, (_, i) => createSession(user.id, `设备 ${i}`, T0 + 100 + i));
  assert.equal(listSessions(user.id, '', T0 + 200).length, MAX_SESSIONS);
  assert.equal(sessionOf(b.token, T0 + 200), null, '最久没用的被挤掉了');
  assert.ok(sessionOf(tokens[tokens.length - 1].token, T0 + 200));

  writeSync(user.id, [{ key: 'settings', value: { sessionSize: 8 }, at: T0 }]);
  deleteUser(user.id);
  assert.equal(verifyLogin('someone@example.com', 'new12345'), null);
  assert.equal(sessionOf(tokens[tokens.length - 1].token, T0 + 200), null, '会话跟着账号一起删');
  assert.deepEqual(readSync(user.id), [], '同步到服务器的数据也一起删');
});

test('Cookie：脚本读不到，https 下只走 https；会改数据的请求要来自本站', () => {
  const user = createUser('13700137000', 'abc12345', '考生', T0);
  assert.ok(user);
  const session = createSession(user.id, 'Mozilla/5.0 (Macintosh) Safari/605', T0);
  const plain = new Request('http://localhost:3000/api/auth/session');
  const cookie = sessionCookie(plain, session.token, session.expiresAt, T0);
  assert.match(cookie, new RegExp(`^${SESSION_COOKIE}=`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Max-Age=2592000/);
  assert.ok(!cookie.includes('Secure'), '本机 http 不加 Secure，不然存不上');
  assert.match(sessionCookie(new Request('https://fakao.example/api'), session.token, session.expiresAt, T0), /; Secure$/);
  assert.match(sessionCookie(new Request('http://127.0.0.1/api', { headers: { 'x-forwarded-proto': 'https' } }), session.token, session.expiresAt, T0), /; Secure$/);
  assert.match(clearCookie(plain), /Max-Age=0/);

  const value = cookie.split(';')[0];
  const withCookie = new Request('http://localhost:3000/api/sync', { headers: { cookie: `theme=dark; ${value}; other=1` } });
  assert.equal(tokenFrom(withCookie), session.token);
  assert.equal(userOf(withCookie, T0)?.user.id, user.id);
  assert.equal(tokenFrom(plain), undefined);
  assert.equal(userOf(plain, T0), null);

  assert.equal(sameOrigin(new Request('http://localhost:3000/api/sync', { method: 'PUT', headers: { origin: 'http://localhost:3000', host: 'localhost:3000' } })), true);
  assert.equal(sameOrigin(new Request('http://localhost:3000/api/sync', { method: 'PUT', headers: { origin: 'https://evil.example', host: 'localhost:3000' } })), false);
  assert.equal(sameOrigin(new Request('http://localhost:3000/api/sync', { method: 'PUT', headers: { origin: 'not a url', host: 'localhost:3000' } })), false, '写得不像地址的 Origin 也拦住');
  assert.equal(sameOrigin(plain), true, '没带 Origin 的（比如命令行）不拦，Cookie 的 SameSite 已经挡住跨站表单');
});

test('密码错太多次先停一会儿', () => {
  const limiter = createAttemptLimiter(3, 10 * 60 * 1000);
  for (let i = 0; i < 3; i++) {
    assert.equal(limiter.allowed('ip|account', T0 + i), true);
    limiter.fail('ip|account', T0 + i);
  }
  assert.equal(limiter.allowed('ip|account', T0 + 5), false);
  assert.equal(limiter.allowed('ip|另一个账号', T0 + 5), true, '各记各的');
  assert.equal(limiter.allowed('ip|account', T0 + 11 * 60 * 1000), true, '过了时间窗就能再试');
  limiter.fail('ip|account', T0 + 11 * 60 * 1000);
  limiter.reset('ip|account');
  assert.equal(limiter.allowed('ip|account', T0 + 11 * 60 * 1000), true, '登录成功就清零');
});

test('同步：只收认识的项，谁新用谁，删除也能同步', () => {
  for (const key of ['settings', 'profile', 'active', 'decks', 'time', 'exams', 'favlaw', 'progress:exam-recall', 'wrong:my-abc', 'fav:civil-general-sample', 'notes:x', 'deck:my-abc']) assert.equal(isSyncKey(key), true, key);
  for (const key of ['theme', 'stamps', 'progress:', 'progress:a b', 'account', '', `deck:${'x'.repeat(90)}`]) assert.equal(isSyncKey(key), false, key);

  const parsed = parseSyncItems(
    [
      { key: 'settings', value: { sessionSize: 8 }, at: T0 },
      { key: 'settings', value: { sessionSize: 12 }, at: T0 + 1 },
      { key: 'theme', value: 'dark', at: T0 },
      { key: 'profile', value: { xp: 1 }, at: T0 + 10 * HOUR },
      { key: 'active', value: null, at: T0 },
      { key: 'decks', at: T0 },
      { key: 'time', value: {}, at: '昨天' },
      { key: 'deck:big', value: 'x'.repeat(SYNC_LIMITS.valueBytes + 1), at: T0 },
      '乱写的',
    ],
    T0 + HOUR,
  );
  assert.deepEqual(parsed, [
    { key: 'settings', value: { sessionSize: 8 }, at: T0 },
    { key: 'profile', value: { xp: 1 }, at: T0 + HOUR },
    { key: 'active', value: null, at: T0 },
  ]);
  assert.equal(parseSyncItems('不是数组', T0), null);
  assert.equal(parseSyncItems(Array.from({ length: SYNC_LIMITS.batch + 1 }, () => ({})), T0), null);

  const user = createUser('13600136000', 'abc12345', '考生', T0);
  const other = createUser('13500135000', 'abc12345', '另一个考生', T0);
  assert.ok(user && other);
  assert.deepEqual(writeSync(user.id, [{ key: 'settings', value: { sessionSize: 8 }, at: T0 }, { key: 'progress:d1', value: { round: 1 }, at: T0 }]), { stored: 2, rejected: 0, newer: [] });
  assert.deepEqual(readSync(other.id), [], '各账号的数据分开');

  /* 旧的覆盖不了新的，服务器把更新的那份还回来 */
  const stale = writeSync(user.id, [{ key: 'settings', value: { sessionSize: 5 }, at: T0 - 1 }, { key: 'progress:d1', value: { round: 2 }, at: T0 + 5 }]);
  assert.deepEqual(stale, { stored: 1, rejected: 0, newer: [{ key: 'settings', value: { sessionSize: 8 }, at: T0 }] });
  /* 删除：值是 null，也按时间比 */
  writeSync(user.id, [{ key: 'progress:d1', value: null, at: T0 + 9 }]);
  assert.deepEqual(readSync(user.id), [{ key: 'progress:d1', value: null, at: T0 + 9 }, { key: 'settings', value: { sessionSize: 8 }, at: T0 }]);
});

test('同一项两边都有时用谁的：设置这类谁新用谁，错题本两边并起来（其余规则的测试在 v1b.test.ts）', () => {
  const local = { key: 'settings', value: { dailyGoal: 30 }, at: T0 + 5 };
  const remote = { key: 'settings', value: { dailyGoal: 100 }, at: T0 + 9 };
  assert.equal(resolveItem(undefined, undefined), null);
  assert.deepEqual(resolveItem(local, undefined), { winner: 'local', item: local });
  assert.deepEqual(resolveItem(undefined, remote), { winner: 'remote', item: remote });
  assert.deepEqual(resolveItem(local, remote), { winner: 'remote', item: remote });
  assert.deepEqual(resolveItem({ ...local, at: T0 + 20 }, remote)?.winner, 'local');
  assert.equal(resolveItem(local, { ...local, at: T0 + 99 })?.winner, 'same', '内容一样就不用动');
  assert.deepEqual(resolveItem({ key: 'deck:x', value: null, at: T0 + 9 }, { key: 'deck:x', value: { id: 'x' }, at: T0 })?.winner, 'local', '后删的赢过先改的');

  const mine = [{ q: 'q1', kp: 'k', at: T0 + 3, selected: ['A'], times: 2 }, { q: 'q2', kp: 'k', at: T0, selected: ['B'], times: 1, fixedAt: T0 + 1 }];
  const theirs = [{ q: 'q1', kp: 'k', at: T0 + 1, selected: ['C'], times: 3 }, { q: 'q3', kp: 'k', at: T0 + 8, selected: ['D'], times: 1 }];
  const merged = mergeWrong(mine, theirs);
  assert.deepEqual(merged.map((e) => [e.q, e.times, e.selected[0]]), [['q3', 1, 'D'], ['q1', 3, 'A'], ['q2', 1, 'B']], '同一道题留最近答错的那条，次数取大的');
  const resolved = resolveItem({ key: 'wrong:d1', value: mine, at: T0 + 3 }, { key: 'wrong:d1', value: theirs, at: T0 + 8 });
  assert.equal(resolved?.winner, 'merged');
  assert.equal((resolved?.item.value as unknown[]).length, 3);
  assert.ok((resolved?.item.at ?? 0) > T0 + 8, '并起来的结果比两边都新，两边都会被写上');
});

test('反馈记进数据库', () => {
  const before = countFeedback();
  addFeedback({ userId: null, at: T0, kind: 'idea', text: '希望能导出错题', contact: '', page: '#/review' });
  assert.equal(countFeedback(), before + 1);
});
