'use strict';
// 按 scripts/law-sources.json 把所有法条切条成 JSON，并汇总一份索引。
//   node scripts/build-laws.js           全部重建
//   node scripts/build-laws.js xingfa    只重建一个
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'law-sources.json'), 'utf8'));
const RAW = path.join(ROOT, '.mygw', 'tasks', 'web', 'law-raw');
const OUT = path.join(ROOT, 'data', 'law');
const only = process.argv[2];

fs.mkdirSync(OUT, { recursive: true });
const index = [];

for (const law of cfg.laws) {
  if (only && law.id !== only) continue;
  const raw = path.join(RAW, law.raw);
  if (!fs.existsSync(raw)) {
    console.log(`跳过 ${law.id}：没抓到原文 ${raw}`);
    continue;
  }
  const outJson = path.join(OUT, law.id + '.json');
  const args = [path.join(__dirname, 'lawbuild.js'), raw, outJson, law.id, law.title, law.version, law.source, String(law.expect)];
  const msg = execFileSync(process.execPath, args, { encoding: 'utf8' });
  process.stdout.write(msg);
  const built = JSON.parse(fs.readFileSync(outJson, 'utf8'));
  index.push({
    id: law.id, title: law.title, short: law.short, version: law.version,
    source: law.source, sourceName: law.sourceName,
    articleCount: built.articleCount, expectedArticles: built.expectedArticles,
    gaps: built.gaps, knownGaps: law.knownGaps || null,
    examWeight: law.examWeight, fetchedAt: built.fetchedAt,
  });
}

if (!only) {
  const all = index.length ? index : JSON.parse(fs.existsSync(path.join(OUT, 'index.json')) ? fs.readFileSync(path.join(OUT, 'index.json'), 'utf8') : '[]');
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ note: '法条原文库索引。articleCount 是实际切出的条文数，gaps 是缺失条号；knownGaps 说明已知的正常缺条。', laws: all }, null, 1), 'utf8');
  console.log(`\n索引已写入 ${path.join(OUT, 'index.json')}，共 ${all.length} 部`);
}
