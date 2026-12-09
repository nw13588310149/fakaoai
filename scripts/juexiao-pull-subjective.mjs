/*
 * 觉晓主观题：批量拉取（只读）。
 *
 *   JX_TOKEN=<token> JX_USER=<userId> node scripts/juexiao-pull-subjective.mjs
 *
 * 两个接口：
 *   1. POST /studyNewApi/subjectiveUserTopic/selectTopicBySubject  {subject, mtype, pageRow, pageNum}
 *      → 按科目 + 类型（1 官方模拟题 / 2 历年真题类 / 3 专项）列出题目（含案情正文、年份、题型）
 *   2. POST /studyNewApi/subjectiveUserTopic/searchTopicAndAnswerById {stopicId}
 *      → 单题详情：案情、设问、每问的官方参考答案（officialAnswer / answerContent）、结论、采分点、引用法条
 *
 * 鉴权和客观题一样：Bearer token + 前端内嵌私钥自算的 n/t/signature。
 * 原样落 .mygw/tasks/web/juexiao/subjective/raw-<subject>.jsonl（不进版本库），转换见 scripts/juexiao-build-subjective.mjs。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.join(import.meta.dirname, '..');
const DIR = path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'subjective');
const KEY_FILE = path.join(ROOT, '.mygw', 'tasks', 'web', 'juexiao', 'signature-key.pem');
const BASE = 'https://api.juexiaotime.com';

const TOKEN = process.env.JX_TOKEN;
const USER = process.env.JX_USER || '9029959';
if (!TOKEN) {
  console.error('缺 token：JX_TOKEN=<登录后的 token> node scripts/juexiao-pull-subjective.mjs');
  process.exit(1);
}
const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE, 'utf8'));
const rnd = (n) => Array.from({ length: n }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SUBJECTS = [
  [2345, '刑法'],
  [2254, '民法'],
  [2382, '刑诉'],
  [2287, '民诉'],
  [2219, '行政法'],
  [2315, '商法'],
];
const MTYPES = [1, 2, 3];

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

async function post(apiPath, body) {
  const payload = { mockType: 1, source: 'web', sysId: 5, front: true, ruserId: +USER, ...body };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const args = ['-s', '-o', '-', '-w', '\nHTTP=%{http_code}', '--max-time', '30', '-X', 'POST', ...headers(), '-d', JSON.stringify(payload), BASE + apiPath];
      const res = await run('curl.exe', args, { windowsHide: true, maxBuffer: 1 << 25 });
      const raw = String(res.stdout).split('\nHTTP=')[0];
      return JSON.parse(raw);
    } catch {
      await sleep(700 * (attempt + 1));
    }
  }
  return { code: -999, msg: '网络失败', data: null };
}

fs.mkdirSync(DIR, { recursive: true });
let listed = 0;
let detailed = 0;

for (const [subjectId, subjectName] of SUBJECTS) {
  const file = path.join(DIR, `raw-${subjectId}.jsonl`);
  const done = new Set();
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        done.add(JSON.parse(line).topicId);
      } catch {
        /* 半行忽略 */
      }
    }
  }
  const out = fs.createWriteStream(file, { flags: 'a' });

  for (const mtype of MTYPES) {
    let pageNum = 1;
    let totalPage = 1;
    while (pageNum <= totalPage) {
      const list = await post('/studyNewApi/subjectiveUserTopic/selectTopicBySubject', { subject: subjectId, mtype, pageRow: 50, pageNum });
      if (list.code !== 0) {
        console.log(`  ${subjectName} mtype=${mtype} 列表失败：${list.msg}`);
        break;
      }
      totalPage = list.data?.totalPage ?? 1;
      for (const item of list.data?.list ?? []) {
        listed++;
        if (done.has(item.id)) continue;
        const detail = await post('/studyNewApi/subjectiveUserTopic/searchTopicAndAnswerById', { stopicId: item.id });
        if (detail.code !== 0) {
          console.log(`    ${item.id} 详情失败：${detail.msg}`);
          await sleep(400);
          continue;
        }
        done.add(item.id);
        out.write(
          JSON.stringify({
            topicId: item.id,
            topicNumber: item.topicNumber ?? null,
            subjectId,
            subjectName,
            mtype,
            mtypeName: item.mtypeName ?? detail.data?.mtypeName ?? null,
            typeName: item.typeName ?? null,
            year: item.year ?? null,
            isVip: item.isVip ?? null,
            listContent: item.content ?? null,
            detail: detail.data ?? null,
            pulledAt: new Date().toISOString().slice(0, 10),
          }) + '\n',
        );
        detailed++;
        await sleep(320);
      }
      pageNum++;
      await sleep(320);
    }
  }
  out.end();
  console.log(`${subjectName}：详情 ${done.size} 题（文件 ${path.relative(ROOT, file)}）`);
}

console.log(`\n列表共 ${listed} 条，拉到详情 ${detailed} 题`);
