/*
 * 机构模拟题：人工导入通道。机构官网/公众号拿不到、但有账号的人手上有文件时，从这里进库。
 *
 *   node scripts/mock-import.mjs <文件> --institution=觉晓法考 --institution-id=juexiao \
 *        --series="2026 觉晓模考 第三季 卷三" --url=https://www.juexiao.com/xxx [--year=2026] [--subject=民法] [--id=juexiao-2026-s3-j3]
 *
 * 支持 .txt / .md / .html / .htm / .docx（网页另存、客户端导出的 Word、复制的正文都行）。
 * 做的事：抽文字 → 按「题号+选项+答案」拆题 → 写 data/mocks/<id>.json → 把这条登记进 scripts/mock-sources.json（channel=manual），
 * 这样以后重跑 scripts/mock-parse.mjs 还能复现，来源链接和套次也一直跟着题目走。
 * 规矩不变：只照录，不改写、不补全；缺选项缺答案的照标 incomplete，不进题库。
 */
import fs from 'node:fs';
import path from 'node:path';
import { htmlToText, parsePaper, detectSubject } from './lib/mock-text.mjs';
import { docxToText } from '../apps/web/lib/docx.ts';

const ROOT = path.join(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'mocks');
const MANIFEST = path.join(ROOT, 'scripts', 'mock-sources.json');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const flag = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

if (!file) {
  console.error('用法：node scripts/mock-import.mjs <文件> --institution=机构名 --institution-id=英文id --series=套次 --url=原文链接 [--year=2026] [--subject=科目] [--id=编号]');
  process.exit(1);
}
const institution = flag('institution');
const institutionId = flag('institution-id');
const series = flag('series');
const url = flag('url');
if (!institution || !institutionId || !series) {
  console.error('缺参数：--institution、--institution-id、--series 必填（出处要能追，不许留空）');
  process.exit(1);
}

const abs = path.resolve(file);
if (!fs.existsSync(abs)) {
  console.error(`找不到文件：${abs}`);
  process.exit(1);
}
const ext = path.extname(abs).toLowerCase();
let raw;
if (ext === '.docx') raw = docxToText(fs.readFileSync(abs));
else if (ext === '.html' || ext === '.htm') raw = htmlToText(fs.readFileSync(abs, 'utf8'));
else if (ext === '.txt' || ext === '.md') raw = fs.readFileSync(abs, 'utf8');
else {
  console.error(`不支持 ${ext}：现在收 .txt / .md / .html / .htm / .docx。PDF 先另存为 Word 或复制正文。`);
  process.exit(1);
}

const text = ext === '.html' || ext === '.htm' ? htmlToText(raw) : raw;
const { sections, questionCount } = parsePaper(text);
if (!questionCount) {
  console.error('这个文件里没解析出题目（题号 + A/B/C/D + 答案 一个都没认出来）。原文照录在 .mygw/tasks/mock-import-raw.txt，可以人工看一眼再说。');
  fs.mkdirSync(path.join(ROOT, '.mygw', 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, '.mygw', 'tasks', 'mock-import-raw.txt'), text, 'utf8');
  process.exit(1);
}

const id = flag('id') ?? `${institutionId}-${series.replace(/[^\w\u4e00-\u9fa5]+/g, '-').replace(/-+$/, '')}`;
const year = Number(flag('year') ?? (/(20\d{2})/.exec(series)?.[1] ?? 0)) || null;
const usable = sections.flatMap((s) => s.questions).filter((q) => q.options.length === 4 && q.answer && !q.incomplete);

const data = {
  id,
  institutionId,
  institution,
  series,
  year,
  paper: /卷\s*([一二三1-3])/.exec(series)?.[1] ?? null,
  kind: 'mock',
  tier: 'C',
  channel: 'manual',
  questionCount,
  usableCount: usable.length,
  incompleteCount: questionCount - usable.length,
  fetchedAt: new Date().toISOString().slice(0, 10),
  parsedAt: new Date().toISOString().slice(0, 10),
  source: {
    url: url ?? null,
    site: url ? new URL(url).hostname : '本地文件',
    title: series,
    fetchedAt: new Date().toISOString().slice(0, 10),
    declaredBy: '人工导入',
    localFile: path.relative(ROOT, abs),
  },
  usage:
    '题干、选项、答案、解析均照录该机构发布稿（人工导入），未改动、未补写；答案是机构给的，不是司法部答案。' +
    '只作题库语料，对外展示必须同时标出机构、期次和原文链接；没有经过人工复核前一律按待审处理。',
  note: flag('note'),
  sections: sections.map((s) => ({
    heading: s.heading,
    type: s.type,
    subject: detectSubject(s.heading, s.note) ?? flag('subject') ?? null,
    note: s.note ?? null,
    questions: s.questions.map((q) => ({
      no: q.no,
      type: q.type ?? (q.answer && q.answer.length > 1 ? 'multi' : 'single'),
      subject: detectSubject(s.heading, s.note) ?? flag('subject') ?? detectSubject(q.point) ?? detectSubject(q.stem.slice(0, 80)) ?? null,
      stem: q.stem,
      options: q.options,
      answer: q.answer ?? null,
      answerFrom: q.answerFrom ?? null,
      analysis: q.analysis ?? null,
      point: q.point ?? null,
      incomplete: q.incomplete ?? null,
      source: { url: url ?? null, anchor: `${s.heading} 第 ${q.no} 题`, site: url ? new URL(url).hostname : '本地文件' },
    })),
  })),
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(data, null, 1), 'utf8');

/* 登记进抓取清单：channel=manual 的条目抓取层会跳过，解析层直接读 localFile */
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const existing = manifest.sources.findIndex((s) => s.id === id);
const entry = {
  id,
  institutionId,
  institution,
  series,
  year,
  url: url ?? null,
  channel: 'manual',
  localFile: path.relative(ROOT, abs),
  note: '人工导入',
};
if (existing >= 0) manifest.sources[existing] = entry;
else manifest.sources.push(entry);
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`导入 ${institution}《${series}》：${questionCount} 题，可用 ${usable.length}，残缺 ${questionCount - usable.length}`);
console.log(`-> data/mocks/${id}.json（已登记进 scripts/mock-sources.json）`);
console.log('下一步：node scripts/mock-parse.mjs && node scripts/build-mock-deck.mjs');
