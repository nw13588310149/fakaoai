'use strict';
// 解析主观题（案例/论述）：fakao-exam/exam-YYYY.md 里 "## ……主观题……" 那一节
//   node scripts/parse-subjective.js
// 输出 data/exams/subjective-YYYY.json
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'fakao-exam');
const OUT = path.join(ROOT, 'data', 'exams');

const QMARK = /^\s*(?:【问题】|问题[:：]|【设问】)\s*(.*)$/;
const NUM = /^\s*(\d{1,2})\s*[.．、]\s*(.*)$/;

// 源里常把两问挤在一行："5.C和E的股权转让是否有效?6.甲公司能否……"
function splitInnerNumbers(qs) {
  const out = [];
  for (const q of qs) {
    const parts = q.text.split(/(?<=[?？。；;])\s*(?=\d{1,2}\s*[.．、])/);
    if (parts.length === 1) { out.push(q); continue; }
    parts.forEach((p, i) => {
      const m = /^\s*(\d{1,2})\s*[.．、]\s*([\s\S]*)$/.exec(p);
      out.push(m ? { no: +m[1], text: m[2].trim() } : { no: q.no + i, text: p.trim() });
    });
  }
  return out;
}

function parseYear(file, year) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const out = [];
  let cur = null;
  let mode = 'head';
  let meta = {};

  const flush = () => {
    if (!cur) return;
    const body = cur.bodyLines.join('\n').trim();
    cur.item.body = body;
    // 从正文里切出设问
    const qs = [];
    let inQ = false;
    for (const raw of cur.bodyLines) {
      const line = raw.trim();
      if (!line) continue;
      const qm = QMARK.exec(line);
      if (qm) { inQ = true; if (qm[1]) { const nm = NUM.exec(qm[1]); if (nm) qs.push({ no: +nm[1], text: nm[2].trim() }); else qs.push({ no: qs.length + 1, text: qm[1].trim() }); } continue; }
      if (inQ) {
        const nm = NUM.exec(line);
        if (nm) { qs.push({ no: +nm[1], text: nm[2].trim() }); continue; }
        if (qs.length) qs[qs.length - 1].text += ' ' + line;
      }
    }
    cur.item.questions = splitInnerNumbers(qs);
    cur.item.meta = { ...meta };
    delete cur.item.bodyLines;
    out.push(cur.item);
    cur = null;
  };

  for (const raw of lines) {
    const line = raw.replace(/\t/g, ' ');
    if (/^##\s+/.test(line)) {
      flush();
      const title = line.replace(/^##\s*/, '').trim();
      if (!/主观|案例|论述/.test(title)) { cur = null; mode = 'skip'; continue; }
      mode = 'body';
      meta = {};
      const sm = /[-·]\s*([^（(，,]+)/.exec(title);
      cur = {
        item: {
          id: `${year}-subj-${out.length + 1}`,
          year,
          title,
          subject: sm ? sm[1].trim() : null,
          source: null,
          completeness: null,
          facts: [],
          questions: [],
          answers: null,
          recallVersion: true,
        },
        bodyLines: [],
      };
      continue;
    }
    if (!cur) continue;
    if (/^###\s+/.test(line)) { mode = /来源/.test(line) ? 'source' : 'body'; continue; }
    if (/^\s*[-*]\s*(站点|URL|抓取|类型|完整度)[:：]/.test(line)) {
      const m = /^\s*[-*]\s*(站点|URL|抓取|类型|完整度)[:：]\s*(.*)$/.exec(line);
      meta[m[1]] = m[2].trim();
      cur.item.source = meta;
      if (meta['完整度']) cur.item.completeness = meta['完整度'];
      continue;
    }
    if (mode === 'body' || !cur.item.source) cur.bodyLines.push(line);
  }
  flush();
  return { year, recallVersion: true, note: '法考主观题官方从不公布，本文件为考生回忆版文本；答案多为机构自拟，非官方答案。', items: out };
}

fs.mkdirSync(OUT, { recursive: true });
for (const year of ['2025', '2026']) {
  const f = path.join(SRC, `exam-${year}.md`);
  if (!fs.existsSync(f)) continue;
  const data = parseYear(f, +year);
  const p = path.join(OUT, `subjective-${year}.json`);
  fs.writeFileSync(p, JSON.stringify(data, null, 1), 'utf8');
  console.log(`${year} 主观题：${data.items.length} 道 -> ${p}`);
  for (const it of data.items) console.log(`   - ${(it.subject || '?').padEnd(10)} 设问 ${it.questions.length} 个 | ${it.completeness || '?'} | ${it.title.slice(0, 40)}`);
}
