'use strict';
// 汇总 data/ 下的资料，生成 data/index.json 和 data/README.md
//   node scripts/build-data-index.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const lawIdx = rd(path.join(DATA, 'law', 'index.json'));
const laws = lawIdx.laws;
const totalArticles = laws.reduce((n, l) => n + l.articleCount, 0);

const examYears = [];
for (const y of ['2024', '2025', '2026']) {
  const p = path.join(DATA, 'exams', y + '.json');
  if (!fs.existsSync(p)) continue;
  const d = rd(p);
  const qs = d.sections.flatMap((s) => s.questions);
  const withOpts = qs.filter((q) => q.options && q.options.length >= 2).length;
  const withAns = qs.filter((q) => q.answer).length;
  examYears.push({ year: +y, objective: qs.length, withOptions: withOpts, withAnswer: withAns, sections: d.sections.length });
}
const subjective = {};
for (const y of ['2025', '2026']) {
  const p = path.join(DATA, 'exams', `subjective-${y}.json`);
  if (!fs.existsSync(p)) continue;
  const d = rd(p);
  subjective[y] = d.items.map((i) => ({ subject: i.subject, questions: i.questions.length, completeness: i.completeness }));
}

const syll = [];
for (const y of ['2024', '2025', '2026']) {
  const p = path.join(DATA, 'syllabus', y + '.json');
  if (!fs.existsSync(p)) continue;
  const d = rd(p);
  syll.push({ year: +y, subjects: d.subjectCount, chapters: d.chapterCount });
}

const sources = rd(path.join(DATA, 'sources.json'));
const mocksFile = path.join(DATA, 'mocks', 'index.json');
const mocks = fs.existsSync(mocksFile) ? rd(mocksFile) : null;

const index = {
  updatedAt: new Date().toISOString().slice(0, 10),
  law: { files: laws.length, articles: totalArticles, detail: laws },
  exams: { objective: examYears, subjective },
  syllabus: syll,
  sources: '见 data/sources.json（来源台账 + 可信度分级 + 失败源）',
};
fs.writeFileSync(path.join(DATA, 'index.json'), JSON.stringify(index, null, 1), 'utf8');

const md = [];
md.push('# 法考资料库（data/）\n');
md.push(`生成时间：${index.updatedAt}　｜　生成脚本：\`node scripts/build-data-index.js\`\n`);
md.push('这份资料库是给 AI 法考项目用的**真实抓取语料**，不是编的。每条都能回溯到 `data/sources.json` 里的出处。\n');
md.push('开发接手先读 [`docs/05-资料库交接说明.md`](../docs/05-资料库交接说明.md)：数据结构、五条硬规则、真题转题库的规则、已知缺陷清单都在那里。\n');
md.push('\n## 一、法条原文（`data/law/`）\n');
md.push('按条切好的结构化 JSON，`articles[]` 每条含 `{ no, label, text }`。切条后自动核对条数，缺条会记在 `gaps`。\n');
md.push('| 法律 | 条数 | 版本 | 来源 | 可信度 |');
md.push('|---|---|---|---|---|');
const tierOf = (id) => (sources.statutes.find((s) => s.id === id) || {}).tier || '?';
const siteOf = (id) => (sources.statutes.find((s) => s.id === id) || {}).site || '';
for (const l of laws) {
  md.push(`| ${l.title} | ${l.articleCount}${l.gaps.length ? `（缺 ${l.gaps.length}）` : ''} | ${l.version} | ${siteOf(l.id)} | ${tierOf(l.id)} |`);
}
md.push(`\n合计 **${totalArticles} 条**。\n`);
md.push('> 刑法少 1 条是正常的：第 199 条已被《刑法修正案（九）》删除，条文编号保留、内容为空。\n');
md.push('\n## 二、真题（`data/exams/`）\n');
md.push('**重要：法考真题官方从不公布**，司法部公告明确「不公布试题及参考答案」。这里全部是考生回忆版（`recallVersion: true`），题干、选项、答案都可能与原卷有出入，只能当语料，不能当标准答案。\n');
md.push('\n### 客观题');
md.push('| 年份 | 题数 | 有完整选项 | 有答案 | 说明 |');
md.push('|---|---|---|---|---|');
const noteOf = (y) => (sources.exams.years[String(y)] || {}).objective || {};
for (const e of examYears) {
  md.push(`| ${e.year} | ${e.objective} | ${e.withOptions} | ${e.withAnswer} | ${noteOf(e.year).note || ''} |`);
}
md.push('\n题目结构：`{ no, stem, options[{id,text}], answer, incomplete? }`。`incomplete` 标出源本身残缺的地方（缺选项、缺答案、选项不足 4 个），入库时别当正常题用。\n');
md.push('\n### 主观题');
for (const [y, items] of Object.entries(subjective)) {
  md.push(`\n**${y} 年**（\`subjective-${y}.json\`）\n`);
  for (const it of items) {
    md.push(`- ${it.subject || '（各科要点）'}：设问 ${it.questions} 个　${it.completeness || ''}`);
  }
}
md.push('\n2024 年主观题与 2025 年行政法选做题没抓到可用文本源，见 `data/sources.json` 的 `exams.years`。\n');
md.push('\n## 三、大纲（`data/syllabus/`）\n');
md.push('《考试大纲》正文是纸质书、无公开电子版。这里有的是**出版方公布的逐章目录**（章级骨架）和官方公告的科目、题型、分值。\n');
md.push('| 年份 | 学科数 | 章数 |');
md.push('|---|---|---|');
for (const s of syll) md.push(`| ${s.year} | ${s.subjects} | ${s.chapters} |`);
md.push('\n结构：`{ year, subjects[{ subject, parts[], chapters[{ no, title, page, part }] }] }`。适合做考点树骨架；**不要**当成官方考点清单用。\n');
md.push('\n## 四、机构模拟题（`data/mocks/`）\n');
if (mocks) {
  md.push('各培训机构公开发布的模拟题/模考卷，逐题带出处。**不是真题**：答案是机构给的，tier 一律 C，只能当练习语料。来源台账见 `data/sources.json` 的 `mocks` 段，机构获取状态见 `data/mocks/institutions.json`。\n');
  md.push('| 机构 | 套数 | 题数 | 可用 |');
  md.push('|---|---|---|---|');
  for (const [, v] of Object.entries(mocks.byInstitution)) md.push(`| ${v.institution} | ${v.series} | ${v.questions} | ${v.usable} |`);
  md.push(`\n合计 **${mocks.totals.series} 套 / ${mocks.totals.questions} 题**，其中四选项齐全且带答案、可以进题库的 **${mocks.totals.usable} 题**。`);
  md.push('\n结构：`{ id, institution, series, year, source{url,site,title}, sections[{ heading, subject, questions[{ no, stem, options[], answer, analysis, source{url,anchor} }] }] }`。`incomplete` 标出源本身残缺的地方，入题库时会被挡掉。');
  md.push('\n怎么补：`node scripts/mock-fetch.mjs`（抓取）→ `node scripts/mock-parse.mjs`（拆题）→ `node scripts/build-mock-deck.mjs`（组装成题库）；机构官网拿不到、手上有文件的用 `node scripts/mock-import.mjs` 导入。细节见 `docs/11`。\n');
  if (mocks.subjective) {
    const sb = mocks.subjective;
    md.push(`\n### 主观题（\`${sb.path}\`）\n`);
    md.push(`${sb.institution}的**主观题**：${sb.items} 道大题 / ${sb.questions} 个设问，其中 ${sb.withAnswer} 道带参考答案与采分点。`);
    md.push(`科目分布：${Object.entries(sb.bySubject).map(([k, v]) => `${k} ${v}`).join('、')}。`);
    md.push('进不了客观题题库（引擎要四个选项），是主观题练习与 AI 批改的语料，逐题带 `source.url`。\n');
  }
} else {
  md.push('还没有（先跑 `node scripts/mock-fetch.mjs && node scripts/mock-parse.mjs`）。\n');
}
md.push('\n## 五、考试结构与合格线（官方口径）\n');
md.push(`- 客观题：${sources.syllabus.examStructure.objective}`);
md.push(`- 主观题：${sources.syllabus.examStructure.subjective}`);
md.push(`- 试卷一：${sources.syllabus.examStructure.paper1}`);
md.push(`- 试卷二：${sources.syllabus.examStructure.paper2}`);
md.push(`- 客观题合格线：全国 ${sources.syllabus.scoreLines.objective.national} / 西藏 ${sources.syllabus.scoreLines.objective.tibet} / 涉藏州县等 ${sources.syllabus.scoreLines.objective.tier2} / 其他放宽地区 ${sources.syllabus.scoreLines.objective.tier3}`);
md.push(`- 主观题合格线：全国 ${sources.syllabus.scoreLines.subjective.national} / 西藏 ${sources.syllabus.scoreLines.subjective.tibet} / ${sources.syllabus.scoreLines.subjective.tier2} / ${sources.syllabus.scoreLines.subjective.tier3}`);
md.push('\n## 六、怎么用（给项目）\n');
md.push('1. **出题只依据法条原文**：`data/law/*.json` 按 `articles[].no` 取条文，直接填进题库的 `lawRefs[].text`，不要凭记忆写条文。');
md.push('2. **真题当语料，不当答案**：真题的`answer` 是回忆版或机构答案。要做「标准答案」必须回到法条与司法解释推导，并把出处写进 `lawRefs`。');
md.push('3. **考频与考点树**：`data/syllabus/*.json` 给科目-章节骨架；考频只能从真题统计，别用机构估算当硬约束。');
md.push('4. **重抓/更新**：`node scripts/build-laws.js` 重切法条，`node scripts/parse-exams.js` 重解析真题，`node scripts/parse-syllabus.js` 重解析目录，`node scripts/build-data-index.js` 重生成本文件。');
md.push('\n## 七、抓取环境与坑\n');
md.push('- 原始抓取物在 `.mygw/tasks/web/`（不进版本库）：`law-raw/` 法条全文、`fakao-exam/` 真题、`fakao-syllabus/` 大纲。');
md.push('- 国家法律法规数据库 `flk.npc.gov.cn` 的接口能用（搜法规、拿元数据、核对条文），但正文文件指向内网 OBS，公网下不到；脚本 `.mygw/tasks/web/flk.js`。');
md.push('- 找法条全文时优先选 `gov.cn` / `court.gov.cn` / `spp.gov.cn` / `jcy.gov.cn` 域名；法律出版社、市场监管局等政府站点常转载官方文本，也可用（tier B）。');
md.push('- 抓下来的正文常带导航和页脚，切条脚本会按行过滤（`lawbuild.js` 里的 `FOOTER`）。条号不在行首的排版（如行政处罚法）会自动改用行内模式。');
fs.writeFileSync(path.join(DATA, 'README.md'), md.join('\n') + '\n', 'utf8');
console.log('data/index.json 与 data/README.md 已生成');
console.log('法条', totalArticles, '条 /', laws.length, '部；真题客观题', examYears.map((e) => e.year + ':' + e.objective).join(' '));
