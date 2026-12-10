/*
 * 机构模拟题：解析层。
 *
 *   node scripts/mock-parse.mjs              解析所有抓下来的原件
 *   node scripts/mock-parse.mjs --only houda 只解析某一份
 *
 * 输入：scripts/mock-sources.json 里的条 + .mygw/tasks/web/mock-raw/<id>.txt（抓取层解码后的正文）
 * 输出：data/mocks/<id>.json（逐题结构化，带出处）、data/mocks/index.json（全库索引）
 *
 * 规矩：只做机械解析。题干、选项、答案、解析全部照录源文，不改写、不润色、不补全；
 * 缺选项/缺答案/选项数不对的题在原地标 incomplete，入题库时会被挡掉（见 docs/11 第 4 节）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { htmlToText, parsePaper, detectSubject, detectSeries } from './lib/mock-text.mjs';
import { docxToText } from '../apps/web/lib/docx.ts';

const ROOT = path.join(import.meta.dirname, '..');
const RAW = path.join(ROOT, '.mygw', 'tasks', 'web', 'mock-raw');
const OUT = path.join(ROOT, 'data', 'mocks');
const MANIFEST = path.join(ROOT, 'scripts', 'mock-sources.json');
const REPORT = path.join(ROOT, '.mygw', 'tasks', 'mock-fetch-report.json');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const report = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, 'utf8')) : { sources: [] };
const fetched = new Map((report.sources ?? []).map((s) => [s.id, s]));
fs.mkdirSync(OUT, { recursive: true });

const series = [];
const skipped = [];
for (const src of manifest.sources) {
  if (ONLY && src.id !== ONLY && src.institutionId !== ONLY) continue;
  const txtFile = path.join(RAW, `${src.id}.txt`);
  const manual = src.channel === 'manual' && src.localFile;
  const sourceFile = manual ? path.join(ROOT, src.localFile) : txtFile;
  if (!fs.existsSync(sourceFile)) {
    skipped.push({ id: src.id, why: manual ? `人工导入的原件不在了：${src.localFile}` : '没抓到原件（先跑 node scripts/mock-fetch.mjs）' });
    continue;
  }
  const meta = fetched.get(src.id) ?? {};
  if (!manual && String(meta.status ?? '').startsWith('blocked')) {
    skipped.push({ id: src.id, why: `抓取时被拦：${meta.status} ${meta.evidence ?? ''}` });
    continue;
  }

  const ext = path.extname(sourceFile).toLowerCase();
  let rawText;
  if (ext === '.docx') rawText = docxToText(fs.readFileSync(sourceFile));
  else rawText = fs.readFileSync(sourceFile, 'utf8');
  /* .txt 里存的是抓下来的 HTML 原文（抓取层只做编码解码），所以统一再过一遍 htmlToText；纯文本过一遍也无害 */
  const text = ext === '.docx' ? rawText : htmlToText(rawText);
  const { sections, questionCount } = parsePaper(text);
  const questions = sections.flatMap((s) => s.questions);
  const usable = questions.filter((q) => q.options.length === 4 && q.answer && !q.incomplete);
  if (!questionCount) {
    skipped.push({ id: src.id, why: '页面里没解析出题目（可能要 JS 渲染或不是试卷页）' });
    continue;
  }

  const title = meta.title || src.series || src.id;
  const guess = detectSeries(`${src.series ?? ''} ${title}`);
  const seriesSubject = detectSubject(src.series ?? '', title);
  const year = src.year ?? guess.year;
  const data = {
    id: src.id,
    institutionId: src.institutionId,
    institution: src.institution,
    series: src.series ?? title,
    year,
    paper: src.paper ?? guess.paper ?? null,
    kind: src.kind ?? 'mock',
    tier: src.tier ?? 'C',
    channel: src.channel,
    questionCount,
    usableCount: usable.length,
    incompleteCount: questionCount - usable.length,
    fetchedAt: meta.fetchedAt ?? null,
    parsedAt: new Date().toISOString().slice(0, 10),
    source: {
      url: src.url,
      site: new URL(src.url).hostname,
      title,
      fetchedAt: meta.fetchedAt ?? null,
      declaredBy: src.declaredBy ?? null,
    },
    usage:
      '题干、选项、答案、解析均照录该机构公开发布稿，未改动、未补写；答案是机构给的，不是司法部答案。' +
      '只作题库语料，对外展示必须同时标出机构、期次和原文链接；没有经过人工复核前一律按待审处理。',
    note: src.note ?? null,
    sections: sections.map((s) => ({
      heading: s.heading,
      type: s.type,
      subject: detectSubject(s.heading, s.note) ?? src.subject ?? null,
      note: s.note ?? null,
      questions: s.questions.map((q) => ({
        no: q.no,
        type: q.type ?? (q.answer && q.answer.length > 1 ? 'multi' : 'single'),
        /* 科目：小节标题写明的优先，其次清单/套次标题里写明的，最后才按考点名和题干猜 */
        subject:
          detectSubject(s.heading, s.note) ??
          src.subject ??
          seriesSubject ??
          detectSubject(q.point) ??
          detectSubject(q.stem.slice(0, 80)) ??
          null,
        stem: q.stem,
        options: q.options,
        answer: q.answer ?? null,
        answerFrom: q.answerFrom ?? null,
        analysis: q.analysis ?? null,
        point: q.point ?? null,
        incomplete: q.incomplete ?? null,
        source: {
          url: src.url,
          anchor: `${s.heading} 第 ${q.no} 题`,
          site: new URL(src.url).hostname,
        },
      })),
    })),
  };
  fs.writeFileSync(path.join(OUT, `${src.id}.json`), JSON.stringify(data, null, 1), 'utf8');
  series.push(data);
  console.log(`${src.id}: ${questionCount} 题，可用 ${usable.length}，残缺 ${questionCount - usable.length}`);
}

/* 索引：全库汇总 + 每个来源的抓取状态（成功的和拿不到的都在，来源台账要能追） */
const files = fs
  .readdirSync(OUT)
  .filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'institutions.json');
const all = files.map((f) => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')));
const byInstitution = {};
for (const s of all) {
  const bucket = (byInstitution[s.institutionId] ??= { institution: s.institution, series: 0, questions: 0, usable: 0, seriesIds: [] });
  bucket.series += 1;
  bucket.questions += s.questionCount;
  bucket.usable += s.usableCount;
  bucket.seriesIds.push(s.id);
}
const index = {
  updatedAt: new Date().toISOString().slice(0, 10),
  about:
    '各机构模拟题语料。每份是一套卷（或一个题库栏目），逐题带出处；来源台账见 data/sources.json 的 mocks 段，抓取状态见 .mygw/tasks/mock-fetch-report.json。',
  rule:
    '机构模拟题是机构自己出的题，不是真题；答案是机构答案。tier 一律 C：只能当练习语料，不能当标准答案，引用必须带机构名、期次、原文链接。',
  totals: {
    series: all.length,
    questions: all.reduce((n, s) => n + s.questionCount, 0),
    usable: all.reduce((n, s) => n + s.usableCount, 0),
  },
  byInstitution,
  series: all
    .map((s) => ({
      id: s.id,
      institution: s.institution,
      institutionId: s.institutionId,
      series: s.series,
      year: s.year,
      paper: s.paper,
      questions: s.questionCount,
      usable: s.usableCount,
      url: s.source.url,
      site: s.source.site,
      fetchedAt: s.fetchedAt,
    }))
    .sort((a, b) => (a.institution < b.institution ? -1 : 1)),
  intake: {
    fetchedAt: report.updatedAt ?? null,
    ok: report.sources.filter((s) => s.status === 'ok').map((s) => ({ id: s.id, url: s.url, title: s.title })),
    blocked: report.sources
      .filter((s) => String(s.status).startsWith('blocked'))
      .map((s) => ({ id: s.id, url: s.url, status: s.status, evidence: s.evidence })),
    unreachable: report.sources
      .filter((s) => s.status === 'unreachable' || s.status === 'http_error' || s.status === 'thin')
      .map((s) => ({ id: s.id, url: s.url, status: s.status, evidence: s.evidence })),
  },
  skipped,
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1), 'utf8');

/* 来源台账同步：data/sources.json 的 mocks 段由这里生成，别手改（机构状态在 data/mocks/institutions.json 里维护） */
const SOURCES_FILE = path.join(ROOT, 'data', 'sources.json');
if (fs.existsSync(SOURCES_FILE)) {
  const sources = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
  const institutionsFile = path.join(OUT, 'institutions.json');
  const institutions = fs.existsSync(institutionsFile)
    ? JSON.parse(fs.readFileSync(institutionsFile, 'utf8')).institutions
    : [];
  sources.mocks = {
    generatedAt: index.updatedAt,
    generatedBy: 'node scripts/mock-parse.mjs（本段自动生成，别手改；机构状态维护在 data/mocks/institutions.json）',
    disclaimer:
      '机构模拟题是机构自己出的题，不是司法部真题；答案是机构给的，不是官方答案。tier 一律 C：只能当练习语料，不能当标准答案。',
    rule: '引用任何一道题必须带机构名、套次和原文链接；题干、选项、答案、解析只照录，不改写、不补全；残缺题标 incomplete，不进题库。',
    totals: index.totals,
    institutions: institutions.map((i) => ({
      id: i.id,
      name: i.name,
      status: i.status,
      channels: i.channels.map((c) => ({ type: c.type, status: c.status, evidence: c.evidence })),
      note: i.note,
    })),
    series: index.series.map((s) => ({ id: s.id, institution: s.institution, series: s.series, questions: s.questions, usable: s.usable, url: s.url })),
    intake: index.intake,
    failedSources: [
      { target: 'mp.weixin.qq.com（各机构模考卷首发地）', status: '302 到 /mp/wappoc_appmsgcaptcha，正文「环境异常，完成验证后即可继续访问」；__biz 文章页取不到 js_content' },
      { target: 'xiaohongshu.com / zhihu.com / jianshu.com（机构题转载）', status: '小红书登录墙；知乎 403（zh-zse-ck JS 挑战）；简书 403「你无权访问该页面」' },
      { target: 'ppkao.com 题库单题页', status: '403 静态 WAF 拒绝页，无 Set-Cookie；UA/Referer/Cookie/XFF/移动端全部无效' },
      { target: 'chinalawedu.com（正保法律教育网）', status: '连不通：证书过期 / SEC_E_UNTRUSTED_ROOT' },
      { target: '100xuexi.com（圣才题库）', status: '200 但只有商品元数据与目录（题量 11575），零题干零答案，做题要登录+购买' },
      { target: '51test 的 Word 版文章（2020 年后为主）', status: '200 但正文只有 5 张 PNG 预览图 + 下载入口，题目要 OCR 或下 Word' },
      { target: 'book118 / renrendoc / doc88 等文库', status: '付费或 JS 渲染，正文不可取' },
    ],
  };
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 1), 'utf8');
}

/* derived 里补一条：这份模拟题组装成的题库。手工维护的别的条目不动 */
if (fs.existsSync(SOURCES_FILE)) {
  const sources = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
  const deckPath = 'packages/content/decks/mock/';
  const rest = (sources.derived ?? []).filter((d) => d.path !== deckPath && d.path !== 'packages/content/decks/mock-institutions.json');
  rest.push({
    path: deckPath,
    what: '机构题题库：按法考板块拆成多份（manifest.json 是清单），板块内按科目分组、按机构标的考点建考点，逐题带机构、套次、原文链接',
    from: 'data/mocks/*.json（tier C，机构公开发布稿）',
    how: 'node scripts/build-mock-deck.mjs：只收四个选项齐全且带答案的题，去重后照录，不调模型',
    tier: 'C',
    generatedAt: index.updatedAt,
    note: '全部 pending + aiGenerated:false，没人工审过之前 publishable() 挡住；选项解析照录机构解析，机构没逐项说明的如实写',
  });
  sources.derived = rest;
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 1), 'utf8');
}

console.log(
  `\n入库 ${index.totals.series} 套、${index.totals.questions} 题（可用 ${index.totals.usable}），涉及 ${Object.keys(byInstitution).length} 家机构；跳过 ${skipped.length} 条。`,
);
for (const s of skipped) console.log(`   跳过 ${s.id}：${s.why}`);
