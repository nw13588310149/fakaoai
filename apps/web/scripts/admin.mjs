/*
 * 管理员授权。第一个管理员只能在服务器上用这个脚本授权（管理端里只有管理员才能再把别人设成管理员）。
 * 在项目根目录运行：
 *   node apps/web/scripts/admin.mjs grant <手机号或邮箱>    设成管理员（这个账号要先注册过）
 *   node apps/web/scripts/admin.mjs revoke <手机号或邮箱>   取消管理员（最后一个管理员取消不了）
 *   node apps/web/scripts/admin.mjs list                    列出现在的管理员
 * 数据库文件默认是 apps/web/var/fakao.db，可以用环境变量 FAKAO_DB 改。服务开着的时候也能跑，马上生效。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [action, raw = ''] = process.argv.slice(2);
const file = process.env.FAKAO_DB || path.join(import.meta.dirname, '..', 'var', 'fakao.db');
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (!['grant', 'revoke', 'list'].includes(action)) stop('用法：node apps/web/scripts/admin.mjs grant <账号> | revoke <账号> | list');
if (!fs.existsSync(file)) stop(`没找到数据库文件：${file}。先把服务启动一次并注册一个账号。`);

const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 3000;');
const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
if (!columns.size) stop('这个数据库里还没有账号表：先把服务启动一次并注册一个账号。');
/* 老的数据库文件可能还没有这一列（服务启动时也会补，这里补一次不冲突） */
if (!columns.has('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");

const mask = (account) => (/^1\d{10}$/.test(account) ? `${account.slice(0, 3)}****${account.slice(7)}` : account.replace(/^(.{2}).*(@.*)$/, '$1***$2'));

if (action === 'list') {
  const admins = db.prepare("SELECT account, name FROM users WHERE role = 'admin' ORDER BY created_at").all();
  if (!admins.length) console.log('现在没有管理员。');
  for (const a of admins) console.log(`${mask(a.account)}  ${a.name}`);
} else {
  /* 和注册时一样的写法：手机号去掉空格和短横线，邮箱转小写 */
  const phone = raw.trim().replace(/[\s-]/g, '');
  const account = /^1[3-9]\d{9}$/.test(phone) ? phone : raw.trim().toLowerCase();
  const user = db.prepare('SELECT id, name, role FROM users WHERE account = ?').get(account);
  if (!user) stop('没有这个账号。先在登录页注册，再来授权。');
  if (action === 'revoke') {
    const others = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND id <> ?").get(user.id).n;
    if (user.role === 'admin' && others === 0) stop('这是最后一个管理员，取消了就没人能进管理端了。先授权另一个账号。');
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(action === 'grant' ? 'admin' : 'user', user.id);
  console.log(`${mask(account)}（${user.name}）现在是${action === 'grant' ? '管理员' : '普通用户'}。`);
}
db.close();
