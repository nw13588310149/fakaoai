'use strict';
// 把 fetchall.js 的多段输出拆成一个个 raw 文本文件。
//   node raw-split.js <in.txt> <outDir> <name1,name2,...>
const fs = require('fs');
const path = require('path');
const [inFile, outDir, names] = process.argv.slice(2);
const segs = fs.readFileSync(inFile, 'utf8').split(/^##### /m).filter((s) => s.trim());
const list = names.split(',');
fs.mkdirSync(outDir, { recursive: true });
segs.forEach((s, i) => {
  const url = s.split('\n')[0].trim();
  const body = s.replace(/^[^\n]*\n(?:url:[^\n]*\n)?(?:final:[^\n]*\n)?(?:status:[^\n]*\n)?(?:chars:[^\n]*\n)?/, '');
  const name = list[i] || 'seg' + i;
  const p = path.join(outDir, name + '.txt');
  fs.writeFileSync(p, '# ' + url + '\n' + body, 'utf8');
  console.log(name.padEnd(22), String(body.length).padStart(7), url.slice(0, 80));
});
