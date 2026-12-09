/*
 * 机构模拟题：抓取层。
 *
 *   node scripts/mock-fetch.mjs                 按清单抓没抓过的
 *   node scripts/mock-fetch.mjs --force         全部重抓
 *   node scripts/mock-fetch.mjs --only houda    只抓某个机构/某条清单
 *
 * 输入：scripts/mock-sources.json（人工维护的抓取清单：机构、期次、URL、渠道）
 * 输出：.mygw/tasks/web/mock-raw/<id>.html 原始字节、<id>.txt 解码后的正文、<id>.json 抓取记录
 *       .mygw/tasks/mock-fetch-report.json 全量抓取记录（成功 / 被拦 / 失败，都记）
 * 这些原始物不进版本库（.mygw/ 已忽略），可复现的是清单 + 这份报告。
 *
 * 用 curl 而不是 node 的 fetch：本机 curl 能走系统代理，node fetch 在部分域名上直接失败。
 * 不做任何绕过：被验证码、登录墙、DNS 拦住的，如实记成 blocked 并写清证据，交给人工决定。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.join(import.meta.dirname, '..');
const RAW = path.join(ROOT, '.mygw', 'tasks', 'web', 'mock-raw');
const REPORT = path.join(ROOT, '.mygw', 'tasks', 'mock-fetch-report.json');
const MANIFEST = path.join(ROOT, 'scripts', 'mock-sources.json');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FORCE = process.argv.includes('--force');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

/** 被拦的页面长什么样：只看证据，不做重试绕过 */
const BLOCK_MARKERS = [
  ['captcha', ['安全验证码', '环境异常', '完成验证后即可继续访问', 'anti-captcha', 'verify8291a0', '滑块验证']],
  ['login', ['请登录后查看', '登录后继续', '扫码登录', '请先登录']],
  ['paywall', ['付费后查看', '开通会员', '购买后可见', 'VIP 专享']],
  ['notfound', ['页面不存在', '404 Not Found', '404 Forbidden', '已被删除']],
];

/** 解码成 UTF-8 文本。站点标错编码是常态（实测 hqwx 页面 meta 写 gb2312，字节其实是 utf-8），
 *  所以先按 utf-8 严格解，解不开才按声明的编码、再不行按 gb18030。 */
function decodeBody(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    /* 不是合法 utf-8，往下试中文编码 */
  }
  const head = buffer.subarray(0, 4096).toString('latin1');
  const meta = /charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  const label = /gb2312|gbk|gb18030/.test(meta ?? '') ? 'gb18030' : (meta ?? 'gb18030');
  for (const enc of [label, 'gb18030']) {
    try {
      return new TextDecoder(enc, { fatal: false }).decode(buffer);
    } catch {
      /* 继续试下一个 */
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
}

async function fetchOne(src) {
  const outHtml = path.join(RAW, `${src.id}.html`);
  const outTxt = path.join(RAW, `${src.id}.txt`);
  const outMeta = path.join(RAW, `${src.id}.json`);
  const startedAt = new Date().toISOString();

  if (!FORCE && fs.existsSync(outTxt)) {
    const meta = fs.existsSync(outMeta) ? JSON.parse(fs.readFileSync(outMeta, 'utf8')) : null;
    return { ...(meta ?? { id: src.id }), skipped: true };
  }

  const args = [
    '-s', '-L', '--compressed', '--max-time', '40',
    '-A', UA,
    '-H', 'Accept-Language: zh-CN,zh;q=0.9',
    '-H', `Referer: ${src.referer ?? src.url}`,
    '-o', outHtml,
    '-w', '%{http_code}',
    src.url,
  ];
  let code = '000';
  let stderr = '';
  try {
    const res = await run('curl', args, { maxBuffer: 1 << 20, windowsHide: true });
    code = String(res.stdout ?? '').trim() || '000';
    stderr = String(res.stderr ?? '').trim();
  } catch (err) {
    code = String(err?.stdout ?? '000').trim() || '000';
    stderr = String(err?.stderr ?? err?.message ?? '').trim();
  }

  const size = fs.existsSync(outHtml) ? fs.statSync(outHtml).size : 0;
  const text = size ? decodeBody(fs.readFileSync(outHtml)) : '';
  fs.writeFileSync(outTxt, text, 'utf8');

  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
  let status = 'ok';
  let evidence = '';
  if (code === '000') {
    status = 'unreachable';
    evidence = stderr || 'curl 拿不到响应';
  } else if (code !== '200') {
    status = 'http_error';
    evidence = `HTTP ${code}`;
  } else {
    for (const [kind, markers] of BLOCK_MARKERS) {
      const hit = markers.find((mk) => text.includes(mk));
      if (hit) {
        status = 'blocked';
        evidence = `命中拦截标记「${hit}」`;
        status = `${status}:${kind}`;
        break;
      }
    }
    if (status === 'ok' && text.replace(/\s/g, '').length < 500) {
      status = 'thin';
      evidence = `正文只有 ${text.replace(/\s/g, '').length} 字，大概是壳页`;
    }
  }

  const meta = {
    id: src.id,
    institutionId: src.institutionId,
    institution: src.institution,
    series: src.series,
    year: src.year,
    url: src.url,
    channel: src.channel,
    status,
    httpCode: code,
    size,
    title,
    evidence: evidence || null,
    fetchedAt: startedAt,
    rawFile: path.relative(ROOT, outTxt),
  };
  fs.writeFileSync(outMeta, JSON.stringify(meta, null, 1), 'utf8');
  return meta;
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
fs.mkdirSync(RAW, { recursive: true });
const list = manifest.sources.filter((s) => !ONLY || s.id === ONLY || s.institutionId === ONLY);
const report = [];
for (const [i, src] of list.entries()) {
  /* 人工导入的条目没有抓取动作：原件在 localFile，解析层直接读 */
  if (src.channel === 'manual') {
    console.log(`[${i + 1}/${list.length}] ${src.id} 跳过（人工导入，原件 ${src.localFile}）`);
    continue;
  }
  const meta = await fetchOne(src);
  report.push(meta);
  const tag = meta.skipped ? '跳过（已抓过）' : meta.status;
  console.log(`[${i + 1}/${list.length}] ${src.id} ${tag} ${meta.httpCode} ${meta.size ?? ''}B ${meta.title ? `《${meta.title.slice(0, 40)}》` : ''}`);
  if (!meta.skipped && i + 1 < list.length) await new Promise((r) => setTimeout(r, manifest.delayMs ?? 1200));
}

/* 报告只覆盖本次跑到的；上一次的结果按 id 合并保留 */
const previous = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, 'utf8')) : { sources: [] };
const byId = new Map((previous.sources ?? []).map((s) => [s.id, s]));
for (const item of report) byId.set(item.id, item);
fs.writeFileSync(
  REPORT,
  JSON.stringify({ updatedAt: new Date().toISOString().slice(0, 10), sources: [...byId.values()] }, null, 1),
  'utf8',
);

const ok = report.filter((r) => r.status === 'ok').length;
console.log(`\n本次 ${report.length} 条：可用 ${ok}，被拦 ${report.filter((r) => String(r.status).startsWith('blocked')).length}，不可达 ${report.filter((r) => r.status === 'unreachable').length}。报告 ${path.relative(ROOT, REPORT)}`);
