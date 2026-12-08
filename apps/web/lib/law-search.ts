/* 法条库的纯计算：认条号、按条号范围或关键词找法条。不读文件，有测试。读资料库文件在 lib/library.ts。 */

export interface Article {
  no: number;
  /** 中文条号，比如「第一百八十八条」 */
  label: string;
  text: string;
}

const DIGIT: Record<string, number> = { 零: 0, '〇': 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

/** 中文数字转成数：「一千二百六十」→ 1260，「十五」→ 15。认不出来返回 null */
export function chineseToNumber(text: string): number | null {
  let total = 0;
  let digit = 0;
  let seen = false;
  for (const ch of text) {
    if (ch in DIGIT) {
      digit = DIGIT[ch];
    } else if (ch in UNIT) {
      total += (digit || 1) * UNIT[ch];
      digit = 0;
    } else {
      return null;
    }
    seen = true;
  }
  return seen ? total + digit : null;
}

/** 条号文字转成数：「第一百四十五条」「第一百四十五条第二款」「145」「第145条」→ 145 */
export function articleNumber(text: string): number | null {
  const m = /^\s*第?\s*([0-9]+|[零〇一二两三四五六七八九十百千]+)\s*条?/.exec(text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)));
  if (!m) return null;
  const n = /^[0-9]+$/.test(m[1]) ? Number(m[1]) : chineseToNumber(m[1]);
  return n && n > 0 ? n : null;
}

export interface ArticleQuery {
  /** 按条号找：从第几条到第几条（只找一条时两个数一样） */
  range: { from: number; to: number } | null;
  /** 按关键词找：条文里要同时出现这几个词 */
  words: string[];
}

const NUM = '(?:第\\s*)?([0-9]+|[零〇一二两三四五六七八九十百千]+)\\s*条?';
const RANGE = new RegExp(`^${NUM}(?:\\s*(?:-|–|—|~|～|到|至)\\s*${NUM})?$`);

/** 看输入的是条号（188、188-199、第一百八十八条到第一百九十九条）还是关键词（空格隔开，最多 5 个） */
export function parseArticleQuery(input: string): ArticleQuery {
  const text = input.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).trim();
  if (!text) return { range: null, words: [] };
  const m = RANGE.exec(text);
  if (m) {
    const toNumber = (s: string): number | null => (/^[0-9]+$/.test(s) ? Number(s) : chineseToNumber(s));
    const a = toNumber(m[1]);
    const b = m[2] === undefined ? a : toNumber(m[2]);
    if (a && b) return { range: { from: Math.min(a, b), to: Math.max(a, b) }, words: [] };
  }
  return { range: null, words: text.split(/\s+/).filter(Boolean).slice(0, 5) };
}

export interface SearchResult {
  /** 一共找到几条 */
  total: number;
  /** 找到的条文加起来多少字（含条号）：用来判断能不能整批拿去出题 */
  chars: number;
  /** 这一页的条文 */
  articles: Article[];
}

/** 找法条。没有条件就是整部法。only = 只在这些条号里找（比如「只看考过的」） */
export function searchArticles(articles: readonly Article[], query: ArticleQuery, page: { offset: number; limit: number }, only?: ReadonlySet<number>): SearchResult {
  const { range, words } = query;
  const found = articles.filter((a) => {
    if (only && !only.has(a.no)) return false;
    if (range) return a.no >= range.from && a.no <= range.to;
    return words.every((w) => a.text.includes(w) || a.label.includes(w));
  });
  const offset = Math.max(0, Math.floor(page.offset) || 0);
  return {
    total: found.length,
    chars: found.reduce((n, a) => n + a.label.length + 1 + a.text.length + 1, 0),
    articles: found.slice(offset, offset + Math.max(1, page.limit)),
  };
}

/** 把找到的条文拼成一段资料（一条一行，条号在前），拿去「导入资料」出题 */
export const articlesToText = (articles: readonly Article[]): string => articles.map((a) => `${a.label} ${a.text}`).join('\n');

/** 给这批条文起个名字：「民法典 第 188–199 条」「刑法：正当防卫」 */
export function describeQuery(short: string, query: ArticleQuery, tested: boolean): string {
  const suffix = tested ? '（考过的）' : '';
  if (query.range) return `${short} 第 ${query.range.from === query.range.to ? query.range.from : `${query.range.from}–${query.range.to}`} 条${suffix}`;
  if (query.words.length) return `${short}：${query.words.join(' ')}${suffix}`;
  return `${short}${suffix}`;
}
