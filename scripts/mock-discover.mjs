/*
 * 机构模拟题：目录发现。去各站的「模拟试题 / 每日一练」栏目翻页，把文章链接收成候选清单。
 *
 *   node scripts/mock-discover.mjs              抓目录，写 .mygw/tasks/mock-candidates.json
 *   node scripts/mock-discover.mjs --write      顺便把候选并进 scripts/mock-sources.json（已存在的不重复）
 *
 * 只做发现，不判断质量；哪条值得抓，看清单里的标题和题量提示，人工核过再入清单。
 * 站点编码不一样（51test 是 gb18030，hqwx 是 utf-8），这里统一解码后再抓链接。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { decodeEntities } from './lib/mock-text.mjs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.join(import.meta.dirname, '..');
const RAW = path.join(ROOT, '.mygw', 'tasks', 'web', 'mock-raw', 'listing');
const OUT = path.join(ROOT, '.mygw', 'tasks', 'mock-candidates.json');
const MANIFEST = path.join(ROOT, 'scripts', 'mock-sources.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** 目录清单：每家机构从哪几页翻。page 用 {n} 占位 */
const LISTINGS = [
  {
    institutionId: 'hqwx',
    institution: '环球网校',
    referer: 'https://www.hqwx.com/',
    pages: [],
    articleRe: /href="(https:\/\/www\.hqwx\.com\/web_news\/html\/\d{4}-\d{1,2}\/\d{10,20}\.html)"[^>]*>(?:<[^>]+>)*([^<]{6,120})/g,
  },
  {
    institutionId: 'wuyou',
    institution: '无忧考网（转载）',
    referer: 'https://www.51test.net/sifa/st/',
    pages: Array.from({ length: 20 }, (_, i) => `https://key.51test.net/w/37/st/${i + 1}.html`),
    articleRe: /href="(https?:\/\/www\.51test\.net\/show\/\d+\.html)"[^>]*>([\s\S]{0,160}?)<\/a>/g,
    
  },
];

const KEEP = /模拟|模考|练习|试题|题库|客观题|每日一练|考前/;
const DROP = /报名|成绩|查询|入口|准考证|分数线|公告|时间安排|条件|大纲|通过率|培训课程|优惠|网校|招聘/;

function decode(buffer, hint) {
  const head = buffer.subarray(0, 2048).toString('latin1');
  const meta = /charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  let label = hint ?? meta ?? 'utf-8';
  if (/gb2312|gbk|gb18030/.test(label)) label = 'gb18030';
  try {
    return new TextDecoder(label).decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}

async function grab(url, referer) {
  const file = path.join(RAW, `${createHash('sha1').update(url).digest('hex').slice(0, 12)}.html`);
  const args = ['-s', '-L', '--compressed', '--max-time', '30', '-A', UA, '-e', referer, '-o', file, '-w', '%{http_code}', url];
  try {
    const res = await run('curl', args, { maxBuffer: 1 << 20, windowsHide: true });
    return { code: String(res.stdout).trim(), file };
  } catch (err) {
    return { code: String(err?.stdout ?? '000').trim() || '000', file };
  }
}

fs.mkdirSync(RAW, { recursive: true });
const candidates = [];
const report = [];
for (const site of LISTINGS) {
  for (const url of site.pages) {
    const { code, file } = await grab(url, site.referer);
    if (code !== '200' || !fs.existsSync(file)) {
      report.push({ url, code });
      continue;
    }
    const html = decode(fs.readFileSync(file), site.charset);
    let n = 0;
    for (const m of html.matchAll(site.articleRe)) {
      const href = site.absolutize ? site.absolutize(m[1]) : m[1];
      const title = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (title.length < 6 || !KEEP.test(title) || DROP.test(title)) continue;
      if (candidates.some((c) => c.url === href)) continue;
      candidates.push({ institutionId: site.institutionId, institution: site.institution, title, url: href, from: url });
      n++;
    }
    report.push({ url, code, found: n });
    console.log(`${code} ${url} → 新增 ${n} 条`);
    await new Promise((r) => setTimeout(r, 900));
  }
}

fs.writeFileSync(
  OUT,
  JSON.stringify({ updatedAt: new Date().toISOString().slice(0, 10), count: candidates.length, pages: report, candidates }, null, 1),
  'utf8',
);
console.log(`\n候选 ${candidates.length} 条 → ${path.relative(ROOT, OUT)}`);

if (process.argv.includes('--write')) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const have = new Set(manifest.sources.map((s) => s.url));
  let added = 0;
  for (const c of candidates) {
    if (have.has(c.url)) continue;
    const id = `${c.institutionId}-${(c.url.match(/(\d{6,})\.html$|(\d{10,})\.html$|(\d+)\.html$/) ?? []).slice(1).find(Boolean) ?? have.size}`;
    manifest.sources.push({
      id,
      institutionId: c.institutionId,
      institution: c.institution,
      series: c.title,
      year: Number(/(20\d{2})/.exec(c.title)?.[1] ?? 0) || null,
      url: c.url,
      channel: c.institutionId === 'wuyou' ? 'article-gbk' : 'article',
      note: `目录页 ${c.from}`,
    });
    have.add(c.url);
    added++;
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1), 'utf8');
  console.log(`并入清单 ${added} 条`);
}
