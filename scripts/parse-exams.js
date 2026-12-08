'use strict';
// 把 fakao-exam/*.md 里的回忆版真题解析成结构化 JSON。
//   node scripts/parse-exams.js
// 输入：.mygw/tasks/web/fakao-exam/exam-YYYY.md（由抓取阶段产出）
// 输出：data/exams/YYYY.json
// 只做机械解析，不改写题干；解析不全的题标 incomplete，并在 parse 日志里列出来。
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'fakao-exam');
const OUT = path.join(ROOT, 'data', 'exams');

const OPT = /^[\s\u3000]*([A-D])\s*[.．、:：)）]\s*(.*)$/;
const QNO = /^[\s\u3000]*(?:\*\*)?(\d{1,3})\s*[.．、](?:\*\*)?\s*(.*)$/;
const ANS = /^\s*(?:\*\*)?【答案】\s*(?:\*\*)?\s*([A-DTF正误错]*)/;
const ANS2 = /^\s*(?:\*\*)?答案[:：]\s*(?:\*\*)?\s*([A-D]+)/;

// 有些源把四个选项挤在题干一行里（"……以下正确选项 ？ A 鉴定意见属言词证据 B 赵妻证言属间接证据 C …"）
// 这里把这种行内的 A/B/C/D 拆出来。只在 A→B→C→D 严格按顺序出现时才认，避免误伤题干里的字母。
function splitInlineOptions(text) {
  const marks = [...text.matchAll(/(?:^|[\s\u3000？?。；;，,、])[（(]?([A-D])[\s\u3000]*[.．、:：)）]?[\s\u3000]+/g)];
  if (marks.length < 2) return null;
  const order = marks.map((m) => m[1]).join('');
  const target = 'ABCD';
  let start = -1;
  for (let i = 0; i < marks.length; i++) {
    let j = 0;
    while (i + j < marks.length && j < 4 && marks[i + j][1] === target[j]) j++;
    if (j === 4) { start = i; break; }
  }
  if (start < 0) return null;
  const picked = marks.slice(start, start + 4);
  const opts = picked.map((m, k) => ({
    id: m[1],
    text: text.slice(m.index + m[0].length, k + 1 < picked.length ? picked[k + 1].index : text.length).trim(),
  }));
  const stem = text.slice(0, picked[0].index).trim();
  if (!stem || opts.some((o) => !o.text)) return null;
  return { stem, options: opts };
}

function parseFile(file, year) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const sections = [];
  let cur = { heading: '（无小节）', questions: [], source: null };
  let q = null;
  let srcBuf = [];

  const flushQ = () => {
    if (q && q.stem) {
      q.stem = q.stem.trim();
      if (!q.options.length) {
        const inl = splitInlineOptions(q.stem);
        if (inl) { q.stem = inl.stem; q.options = inl.options; }
      }
      if (!q.options.length) q.incomplete = '缺选项';
      else if (q.options.length !== 4) q.incomplete = (q.incomplete ? q.incomplete + '；' : '') + `选项 ${q.options.length} 个（源如此）`;
      if (!q.answer) q.incomplete = (q.incomplete ? q.incomplete + '；' : '') + '缺答案';
      cur.questions.push(q);
    }
    q = null;
  };
  const flushSection = () => {
    flushQ();
    if (srcBuf.length) cur.source = srcBuf.join('\n').trim();
    if (cur.questions.length) sections.push(cur);
    cur = { heading: '（无小节）', questions: [], source: null };
    srcBuf = [];
  };

  for (const raw of lines) {
    const line = raw.replace(/\t/g, ' ');
    if (/^#{2,4}\s+/.test(line)) {
      flushSection();
      cur.heading = line.replace(/^#+\s*/, '').trim();
      continue;
    }
    if (/^\s*[-*]\s*(站点|URL|抓取|类型|完整度)[:：]/.test(line)) { srcBuf.push(line.trim()); continue; }

    const am = ANS.exec(line) || ANS2.exec(line);
    if (am) { if (q) q.answer = am[1].trim() || null; continue; }

    const qm = QNO.exec(line);
    if (qm) {
      flushQ();
      q = { no: +qm[1], stem: qm[2].trim(), options: [], answer: null };
      continue;
    }
    const om = OPT.exec(line);
    if (om && q) { q.options.push({ id: om[1], text: om[2].trim() }); continue; }
    if (q) {
      // 题干续行 / 选项挤在一行的情况
      if (q.options.length && line.trim()) q.options[q.options.length - 1].text += ' ' + line.trim();
      else if (line.trim()) q.stem += ' ' + line.trim();
    }
  }
  flushSection();

  // 后处理：仍有题没选项的，再试一次从题干里拆内联 A/B/C/D
  for (const sec of sections) {
    for (const q of sec.questions) {
      if (q.options.length) continue;
      const inl = splitInlineOptions(q.stem);
      if (inl) {
        q.stem = inl.stem;
        q.options = inl.options;
        delete q.incomplete;
        if (!q.answer) q.incomplete = '缺答案';
      }
    }
  }

  // 后处理：选项数明显异常的（源把多道题堆在一起），不做猜测，原样并回题干并标残缺
  for (const sec of sections) {
    for (const q of sec.questions) {
      if (q.options.length > 5) {
        q.stem = q.stem + ' ［原文此处选项排版混乱，以下为原文照录］ ' + q.options.map((o) => o.id + '.' + o.text).join(' ');
        q.options = [];
        q.incomplete = '源格式混乱：选项未能按题拆分，原文已并回题干';
      }
    }
  }

  const total = sections.reduce((n, s) => n + s.questions.length, 0);
  return {
    year,
    recallVersion: true,
    note: '法考真题官方从不公布，本文件为网络流传的考生回忆版文本，仅作语料参考，不是官方真题；答案亦非官方答案。',
    sourceFile: path.basename(file),
    parsedAt: new Date().toISOString().slice(0, 10),
    questionCount: total,
    sections,
  };
}

fs.mkdirSync(OUT, { recursive: true });
for (const year of ['2024', '2025', '2026']) {
  const f = path.join(SRC, `exam-${year}.md`);
  if (!fs.existsSync(f)) { console.log('缺文件', f); continue; }
  const data = parseFile(f, +year);
  const outFile = path.join(OUT, year + '.json');
  fs.writeFileSync(outFile, JSON.stringify(data, null, 1), 'utf8');
  const bad = data.sections.flatMap((s) => s.questions).filter((q) => q.incomplete);
  console.log(`${year}: ${data.questionCount} 题 / ${data.sections.length} 段，其中解析不全 ${bad.length} 题 -> ${outFile}`);
  for (const s of data.sections) console.log(`   - ${s.heading.slice(0, 60)} => ${s.questions.length} 题`);
}
