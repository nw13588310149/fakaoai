'use strict';
// 解析大纲目录（fakao-syllabus/syllabus-YYYY.md 里的目录代码块）成结构化知识树骨架
//   node scripts/parse-syllabus.js
// 输出 data/syllabus/YYYY.json
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, '.mygw', 'tasks', 'web', 'fakao-syllabus');
const OUT = path.join(ROOT, 'data', 'syllabus');

const CHAP = /^第([零一二三四五六七八九十百]+)章\s*(.+?)\s*(\d{2,3})?\s*$/;
const PART = /^(第[一二三四五六七八九十]+编|上编|中编|下编)\s*(.*?)\s*(\d{2,3})?\s*$/;

function cnNum(s) {
  const D = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let n = 0, t = 0;
  for (const c of s) { if (c in D) t = D[c]; else if (c === '十') { n += (t || 1) * 10; t = 0; } else if (c === '百') { n += (t || 1) * 100; t = 0; } }
  return n + t;
}

function parseToc(block) {
  const subjects = [];
  let cur = null;
  let part = null;
  const CONT = /^(.+?)\s*(\d{2,3})$/;
  for (const raw of block.split('\n')) {
    const line = raw.replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^附录/.test(line)) { if (cur) (cur.appendix ||= []).push(line.replace(/\s*\d+$/, '')); continue; }
    if (/^20\d\d年国家统一法律职业资格考试说明/.test(line)) continue;
    const pm = PART.exec(line);
    if (pm) { part = pm[1] + ' ' + pm[2].trim(); if (cur) cur.parts = [...(cur.parts || []), part]; continue; }
    const cm = CHAP.exec(line);
    if (cm && cur) {
      cur.chapters.push({ no: cnNum(cm[1]), title: cm[2].trim(), page: cm[3] ? +cm[3] : null, part });
      continue;
    }
    // 断行：上一章标题被排版拆成两行，如 "……违法所得的" + "没收程序095"
    const cont = CONT.exec(line);
    if (cont && cur && cur.chapters.length && line.replace(/\d+$/, '').length <= 12 && !/[（(]/.test(line)) {
      const prev = cur.chapters[cur.chapters.length - 1];
      prev.title = (prev.title + cont[1].trim()).replace(/\s+/g, '');
      prev.page = prev.page || +cont[2];
      continue;
    }
    cur = { subject: line.replace(/\s*\d+$/, '').replace(/\s/g, ''), chapters: [], part: null, parts: [] };
    part = null;
    subjects.push(cur);
  }
  return subjects;
}

fs.mkdirSync(OUT, { recursive: true });
for (const year of ['2024', '2025', '2026']) {
  const f = path.join(SRC, `syllabus-${year}.md`);
  if (!fs.existsSync(f)) { console.log('缺文件', f); continue; }
  const md = fs.readFileSync(f, 'utf8');
  const blocks = [...md.matchAll(/```([\s\S]*?)```/g)].map((m) => m[1]);
  // 选章节最多的那个代码块（就是完整目录）
  let best = null, bestN = 0;
  for (const b of blocks) {
    const subs = parseToc(b);
    const n = subs.reduce((a, s) => a + s.chapters.length, 0);
    if (n > bestN) { best = subs; bestN = n; }
  }
  if (!best) { console.log(`${year}: 没找到目录代码块`); continue; }
  const out = {
    year: +year,
    note: '大纲目录（章级骨架），来源为出版社公布的目录原文；大纲正文（考点细目）是纸质书，无公开电子版。仅作知识树骨架用，不是官方考点清单。',
    subjectCount: best.length,
    chapterCount: bestN,
    subjects: best,
  };
  const p = path.join(OUT, `${year}.json`);
  fs.writeFileSync(p, JSON.stringify(out, null, 1), 'utf8');
  console.log(`${year}: ${best.length} 个学科 / ${bestN} 章 -> ${p}`);
  for (const s of best) console.log(`   - ${s.subject.padEnd(16)} ${String(s.chapters.length).padStart(2)} 章`);
}
