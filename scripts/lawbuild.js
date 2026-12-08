'use strict';
// 把抓下来的法律全文切成按条 JSON。
//   node lawbuild.js <raw.txt> <out.json> <id> <标题> <版本说明> <来源URL> <期望条数>
// raw.txt 为 web.js fetch / fetchall.js 产出的纯文本。
// 条号只在「行首」认，正文里引用的「第X条」不算；条号必须从 1 递增，回退的当引用丢掉。
const fs = require('fs');
const path = require('path');

const DIG = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cn2num(s) {
  let total = 0, section = 0, num = 0;
  for (const ch of s) {
    if (ch in DIG) num = DIG[ch];
    else if (ch === '十') { section += (num || 1) * 10; num = 0; }
    else if (ch === '百') { section += (num || 1) * 100; num = 0; }
    else if (ch === '千') { section += (num || 1) * 1000; num = 0; }
    else if (ch === '万') { total += (section + num) * 10000; section = 0; num = 0; }
    else return NaN;
  }
  return total + section + num;
}

// 行首的条号（允许行首缩进）
const HEAD = /^[\s\u3000]*(第[零一二三四五六七八九十百千万]+条)[\s\u3000]*/;

function splitArticles(text) {
  const lines = text.split('\n');
  const out = [];
  let cur = null;
  const push = () => { if (cur) out.push(cur); };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = HEAD.exec(line);
    if (m) {
      const no = cn2num(m[1].replace(/^第|条$/g, ''));
      push();
      cur = { no, label: m[1], parts: [line.slice(m[0].length)] };
    } else if (cur) {
      cur.parts.push(line);
    }
  }
  push();
  return out
    .filter((a) => Number.isFinite(a.no))
    .map((a) => ({ no: a.no, label: a.label, text: tidy(a.parts.join(' ')) }))
    .filter((a) => a.text.length >= 4);
}

// 条号回退 / 重复 / 超出期望条数的，都是正文里的交叉引用，丢掉
function clean(arts, expect) {
  const kept = new Map();
  for (const a of arts) {
    if (expect && a.no > expect) continue;
    const prev = kept.get(a.no);
    if (!prev || a.text.length > prev.text.length) kept.set(a.no, a);
  }
  return [...kept.values()].sort((x, y) => x.no - y.no);
}

// 行内的条号（用于条号不在行首的排版）
const INLINE = /第([零一二三四五六七八九十百千万]+)条/g;

function splitInline(text) {
  const hits = [];
  let m;
  INLINE.lastIndex = 0;
  while ((m = INLINE.exec(text))) {
    hits.push({ no: cn2num(m[1]), label: '第' + m[1] + '条', after: m.index + m[0].length });
  }
  const out = [];
  for (let i = 0; i < hits.length; i++) {
    const end = i + 1 < hits.length ? text.lastIndexOf('\n', hits[i + 1].after - hits[i + 1].label.length) : text.length;
    const stop = i + 1 < hits.length && end > hits[i].after ? end : (i + 1 < hits.length ? hits[i + 1].after - hits[i + 1].label.length : text.length);
    const body = tidy(text.slice(hits[i].after, Math.max(hits[i].after, stop)));
    if (body.length >= 4) out.push({ no: hits[i].no, label: hits[i].label, text: body });
  }
  return out.filter((a) => Number.isFinite(a.no));
}

// 页脚/导航垃圾：出现即从该处截断（正文之后的部分对切条没用）
const FOOTER = /(打印本页|关闭本页|相关推荐|网站声明|网站地图|责任编辑|上一篇|下一篇|扫一扫|主办单位|ICP备|政府网站标识码|分享到：|返回顶部|相关文章|相关链接|相关阅读|如果内容不能正常显示)/;

function preprocess(text) {
  return text
    .split('\n')
    .filter((line) => !FOOTER.test(line))
    .join('\n');
}

function tidy(s) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s+([，。；：、！？）》」』】%])/g, '$1')
    .replace(/([（《「『【])\s+/g, '$1')
    .trim();
}

function main() {
  const [rawPath, outPath, id, title, version, source, expect] = process.argv.slice(2);
  let text = fs.readFileSync(rawPath, 'utf8');
  text = preprocess(text);
  text = text.replace(/^#####[^\n]*\n(?:url:[^\n]*\n)?(?:final:[^\n]*\n)?(?:status:[^\n]*\n)?(?:chars:[^\n]*\n)?/, '');
  const exp = +expect || 0;
  const byLine = clean(splitArticles(text), exp);
  const byInline = clean(splitInline(text), exp);
  // 行首模式切得明显更少时（条号不在行首的排版），改用行内模式
  const arts = exp && byLine.length < exp * 0.9 && byInline.length > byLine.length ? byInline : byLine;
  const mode = arts === byInline ? 'inline' : 'line';
  const nums = new Set(arts.map((a) => a.no));
  const gaps = [];
  if (exp) for (let n = 1; n <= exp; n++) if (!nums.has(n)) gaps.push(n);
  const out = {
    id, title, version, source,
    fetchedAt: new Date().toISOString().slice(0, 10),
    expectedArticles: exp || null,
    articleCount: arts.length,
    mode,
    gaps,
    articles: arts,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1), 'utf8');
  console.log(`${id}: ${arts.length} 条${exp ? ' / 期望 ' + exp : ''}${gaps.length ? ' 缺 ' + gaps.length + ' 条: ' + gaps.slice(0, 20).join(',') : ' 无缺口'} -> ${outPath}`);
}

main();




