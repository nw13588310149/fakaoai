/*
 * 内部试用：一条命令构建并启动网页，还没审过的内容也能刷（每道题上标「待审」）。
 * 在项目根目录运行 npm run trial。同一个 Wi-Fi 下的手机打开它打印出来的地址就能用。
 * 用正式构建而不是开发服务器：开发服务器默认不让别的设备访问。
 * 端口和监听地址可以用环境变量 PORT、HOST 改（默认 3000、0.0.0.0）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const next = path.join(path.dirname(require.resolve('next/package.json')), 'dist', 'bin', 'next');
const cwd = path.join(import.meta.dirname, '..');
const env = { ...process.env, NEXT_PUBLIC_PREVIEW: '1', NEXT_TELEMETRY_DISABLED: '1' };
const port = process.env.PORT || '3000';
const host = process.env.HOST || '0.0.0.0';

console.log('正在构建（内部试用：包含还没审过的内容）……');
const build = spawnSync(process.execPath, [next, 'build'], { cwd, env, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

console.log(`\n这台电脑上打开： http://localhost:${port}`);
if (host === '0.0.0.0') {
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
  for (const address of addresses) console.log(`同一个 Wi-Fi 下的手机打开： http://${address}:${port}`);
  console.log('第一次运行时，系统可能问要不要允许 Node.js 访问网络，选允许，手机才连得上。');
}
console.log('按 Ctrl+C 停止。\n');

const server = spawn(process.execPath, [next, 'start', '-H', host, '-p', port], { cwd, env, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
