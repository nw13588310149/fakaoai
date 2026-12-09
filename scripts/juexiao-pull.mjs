/*
 * 觉晓法考（juexiaotime）客观题题库：批量拉取。
 *
 *   JX_TOKEN=<登录后的 token> node scripts/juexiao-pull.mjs [--from 1800] [--to 2600] [--topic-num 50]
 *
 * 为什么这么写：
 *   - 觉晓 Web 端（www.juexiaotime.com）是 SPA，题在 api.juexiaotime.com 上；请求要三个东西：
 *       Authorization: Bearer <token>（登录态）
 *       一组防重放头 n / t / signature —— signature = RSA-SHA256(私钥, "n=<32位随机>&u=<userId>&s=5&t=<毫秒时间戳>")
 *     这个签名私钥是前端 SPA 里内嵌的（static/js/@juexiao-*.js 的 SIGNATURE_PRIVATE_KEY），
 *     所以只要有 token，就能自己签，不用每次都从浏览器抄 headers。
 *   - 题目接口：POST /studyNewApi/userTopic/listTopicListForPractice
 *       body {categoryId(章节id), topicNum, modeDiff, isVariant, mockType:1, source:"web", sysId:5, front:true, ruserId}
 *     接口每次随机返回该章节里 topicNum 道题，所以对同一个章节多拉几次直到不再出现新题（去重按 topic id）。
 *   - 章节 id 没有公开列表接口（sc-subject/front/list 要 scId），这里按 id 区间扫，返回 code 0 的即为有效章节。
 *
 * 只读：全程只有 listTopicListForPractice 一个 GET 语义的查询，不提交答案、不建考试、不改学习记录。
 * token 从环境变量读，不落盘、不写日志；跑出来的原题存在 .mygw/tasks/web/juexiao/topics.jsonl（不进版本库）。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.join(import.meta.dirname, '..');
const DIR = path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao');
const KEY_FILE = path.join(DIR, 'signature-key.pem');
const FULL = process.argv.includes('--full');
const OUT = path.join(DIR, FULL ? 'topics-full.jsonl' : 'topics.jsonl');
const CHAP = path.join(DIR, 'chapters.json');
const BASE = 'https://api.juexiaotime.com';

const TOKEN = process.env.JX_TOKEN;
const USER = process.env.JX_USER || '9029959';
if (!TOKEN) {
  console.error('缺 token：JX_TOKEN=<登录后的 token> node scripts/juexiao-pull.mjs');
  process.exit(1);
}
if (!fs.existsSync(KEY_FILE)) {
  console.error(`缺签名私钥 ${path.relative(ROOT, KEY_FILE)}（从 static/js/@juexiao-*.js 的 SIGNATURE_PRIVATE_KEY 里取，脚本见 docs/11 附录）`);
  process.exit(1);
}

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
};
const FROM = arg('from', 1800);
const TO = arg('to', 2600);
const TOPIC_NUM = arg('topic-num', 50);
const ROUNDS = arg('rounds', 8);
const DELAY = arg('delay', 260);

const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE, 'utf8'));
const rnd = (n) => Array.from({ length: n }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function headers() {
  const n = rnd(32);
  const t = Date.now();
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`n=${n}&u=${USER}&s=5&t=${t}`), key).toString('base64');
  return [
    '-H', 'accept: application/json, text/plain, */*',
    '-H', `authorization: Bearer ${TOKEN}`,
    '-H', 'content-type: application/json;charset=UTF-8',
    '-H', 'origin: https://www.juexiaotime.com',
    '-H', 'referer: https://www.juexiaotime.com/',
    '-H', 'front: true',
    '-H', 'mocktype: 1',
    '-H', 'sysid: 5',
    '-H', `token: ${TOKEN}`,
    '-H', `userid: ${USER}`,
    '-H', 'source: web',
    '-H', 'versioncode: 2',
    '-H', `n: ${n}`,
    '-H', `t: ${t}`,
    '-H', `signature: ${signature}`,
    '-H', `u: ${USER}`,
    '-H', 's: 5',
    '-H', 'user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
  ];
}

/** 一次查询：返回 { code, msg, topics[] }。网络错误重试两次 */
async function query(categoryId, topicNum) {
  const body = { mockType: 1, source: 'web', sysId: 5, front: true, ruserId: +USER, categoryId, topicNum, modeDiff: null, isVariant: null };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const args = ['-s', '-o', '-', '-w', '\nHTTP=%{http_code}', '--max-time', '25', '-X', 'POST', ...headers(), '-d', JSON.stringify(body), `${BASE}/studyNewApi/userTopic/listTopicListForPractice`];
      const res = await run('curl.exe', args, { windowsHide: true, maxBuffer: 1 << 24 });
      const raw = String(res.stdout).split('\nHTTP=')[0];
      const json = JSON.parse(raw);
      return { code: json.code, msg: json.msg, topics: json?.data?.topicList ?? [] };
    } catch {
      await sleep(800 * (attempt + 1));
    }
  }
  return { code: -999, msg: '网络失败', topics: [] };
}

fs.mkdirSync(DIR, { recursive: true });
const seen = new Set();
if (!FULL && fs.existsSync(OUT)) {
  for (const line of fs.readFileSync(OUT, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      seen.add(JSON.parse(line).id);
    } catch {
      /* 半行就不用管了 */
    }
  }
}
console.log(`已收录 ${seen.size} 道题，开始扫章节 ${FROM}-${TO}`);

const chapters = fs.existsSync(CHAP) ? JSON.parse(fs.readFileSync(CHAP, 'utf8')) : {};
const out = fs.createWriteStream(OUT, { flags: 'a' });
let added = 0;
let scanned = 0;

for (let id = FROM; id <= TO; id++) {
  scanned++;
  const first = await query(id, Math.min(5, TOPIC_NUM));
  if (first.code !== 0) {
    await sleep(DELAY);
    continue;
  }
  chapters[id] = { total: first.topics.length, name: first.topics[0]?.categoryName ?? '' };
  let round = 0;
  let batch = first.topics;
  let fresh = 0;
  while (round < ROUNDS && batch.length) {
    for (const t of batch) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      fresh++;
      added++;
      out.write(
        JSON.stringify({
          id: t.id,
          chapterId: id,
          ownCategoryId: t.categoryId ?? null,
          parentId: t.parentId ?? null,
          chapter: t.categoryName ?? chapters[id].name,
          core: t.core ?? null,
          type: t.type,
          modeDiff: t.modeDiff ?? null,
          modeDiffDesc: t.modeDiffDesc ?? null,
          topicNumber: t.topicNumber ?? null,
          title: t.title ?? '',
          item: t.item ?? '',
          answer: t.answer ?? null,
          correctAnswer: t.correctAnswer ?? null,
          resolve: t.resolve ?? null,
          isLaw: t.isLaw ?? null,
          isVariant: t.isVariant ?? null,
          remarks: t.remarks ?? null,
          pulledAt: new Date().toISOString().slice(0, 10),
        }) + '\n',
      );
    }
    if (!fresh && round > 0) break;
    round++;
    if (round >= ROUNDS) break;
    await sleep(DELAY);
    batch = (await query(id, TOPIC_NUM)).topics;
  }
  if (fresh) console.log(`章节 ${id} ${chapters[id].name}：+${fresh}（累计 ${seen.size}）`);
  await sleep(DELAY / 2);
}

out.end();
fs.writeFileSync(CHAP, JSON.stringify(chapters, null, 1), 'utf8');
console.log(`\n扫了 ${scanned} 个 id，命中章节 ${Object.keys(chapters).length} 个，新收 ${added} 题，累计 ${seen.size} 题`);
console.log(`原文：${path.relative(ROOT, OUT)}`);
