/*
 * 模拟题文本处理：HTML → 纯文本 → 按题号拆成结构化题目。
 *
 * 为什么不用现成的解析库：各机构发布稿的排版五花八门（试卷正文、题库单题页、公众号图文、PDF 转的文字），
 * 但共同点是「题号 + 四个选项 + 答案 + 解析」这一层骨架一致。这里只认这层骨架，认不出的部分照录并标 incomplete，
 * 绝不补写。规矩和 data/exams 的解析器一致（见 docs/05 第 4 节）。
 */

const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–', middot: '·', times: '×',
  divide: '÷', deg: '°', copy: '©', reg: '®', trade: '™', yen: '¥', sbquo: '‚',
};

export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

function safeCodePoint(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** 把 HTML 转成一行一段的纯文本：块级标签断行，去掉脚本样式和注释，实体解码。 */
export function htmlToText(html) {
  let s = String(html ?? '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|td|dd|dt|figcaption)>/gi, '\n');
  s = s.replace(/<(p|div|li|tr|h[1-6]|section|article|blockquote|td|dd)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return tidyLines(s);
}

/** 规整行：去尾随空白、合并连续空行、全角空格转半角、去掉零宽字符 */
export function tidyLines(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/\u3000/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n');
}

const OPTION = /^[（(]?([A-D])[)）]?\s*[.．、:：]\s*(.+)$/;
const ANSWER =
  /^(?:【\s*答案\s*】|【\s*参考答案\s*】|【\s*正确答案\s*】|参考答案\s*[:：]?|答案\s*[:：]|正确答案\s*[:：]?)\s*[:：]?\s*([A-DTF√×正误对错][A-DTF√×正误对错,，、\u0020\u3000]{0,15})/;
const ANALYSIS =
  /^(?:【\s*解析\s*】|【\s*答案解析\s*】|【\s*试题解析\s*】|【\s*分析\s*】|【\s*解题思路分析\s*】|解析\s*[:：]?|答案解析\s*[:：]?|解题思路分析\s*[:：]?)\s*(.*)$/;
const POINT = /^(?:【\s*考点\s*】|【\s*本题考查\s*】|考点\s*[:：])\s*(.*)$/;

/**
 * 有的站点把答案、考点、解析写成方括号且和选项挤在一行：`D.丙应负担… [答案]A [考点]… [解题思路分析]…`
 * 先把这些标记统一换成「独占一行的【x】」，后面按行解析就统一了。
 */
function normalizeMarkers(text) {
  return String(text ?? '')
    .replace(/[\[［【]\s*(参考答案|正确答案|答案)\s*[\]］】]/g, '\n【答案】\n')
    .replace(/[\[［【]\s*(答案解析|试题解析|解题思路分析|分析|解析)\s*[\]］】]/g, '\n【解析】\n')
    .replace(/[\[［【]\s*(考点|本题考查)\s*[\]］】]/g, '\n【考点】\n')
    .replace(/\s*【考点】\s*/g, '\n【考点】\n')
    /* 标记独占一行、答案字母（可能带冒号逗号）跑到下一行的情况，合回一行 */
    .replace(/【答案】[ \t]*\n[ \t]*[:：]?[ \t]*([A-DTF√×正误对错][A-DTF√×正误对错,，、\u0020\u3000]{0,15})/g, (_, ans) => `【答案】${ans.trim()} `);
}

/** 图文文章里的噪音行（网易/搜狐的图片占位、错误率标签），题目正文里不该出现 */
const NOISE = /^(打开网易新闻\s*查看精彩图片|打开网易新闻|查看精彩图片|（?向下滑动查看）?|错误率\s*[\d.]+\s*%|\d+\s*打开|来源[:：].*|编辑[:：].*|【?导语】?.*看过来|[↑↓]+)$/;
/** 【单选】/【多选】/（多选题）形式的题型标签 */
const TYPE_TAG = /^[【(（]\s*(单项选择|多项选择|不定项选择|不定项|单选|多选|判断)\s*[】)）]\s*/;

/**
 * 把选项里被挤在同一行的 B/C/D 拆出来：
 * 「A.刑事法律  B.刑法  C.犯罪  D.刑法及其所规定的犯罪和刑罚」→ 四个选项。
 */
function expandInlineOptions(options) {
  const out = [];
  const push = (opt) => {
    const same = out.find((o) => o.id === opt.id);
    if (same) same.text = `${same.text} ${opt.text}`.trim();
    else out.push(opt);
  };
  for (const opt of options) {
    const parts = opt.text.split(/(?=\s+[B-D][.．、:：])/);
    if (parts.length === 1) {
      push(opt);
      continue;
    }
    const expected = 'ABCD'.slice('ABCD'.indexOf(opt.id));
    let ok = true;
    const expanded = [{ id: opt.id, text: parts[0].trim() }];
    parts.slice(1).forEach((part, i) => {
      const m = /^\s+([B-D])[.．、:：]\s*(.*)$/.exec(part);
      const want = expected[i + 1];
      if (!m || m[1] !== want) {
        ok = false;
        return;
      }
      expanded.push({ id: m[1], text: m[2].trim() });
    });
    if (ok && expanded.length === parts.length) expanded.forEach(push);
    else push(opt);
  }
  return out;
}

/**
 * 答案附在小节末尾或整页末尾的情况：`51.ACD 52.AB 53.B`、`51-55 ACBDA`。
 * 只认「题号 + 纯字母答案」这一种形态，别的一概不猜。
 */
function answerAppendix(text) {
  const map = new Map();
  for (const line of String(text ?? '').split('\n')) {
    for (const m of line.matchAll(/(\d{1,3})\s*[.．、:：]\s*([A-D]{1,4})(?![A-Za-z\u4e00-\u9fa5])/g)) {
      const no = Number(m[1]);
      if (no >= 1 && no <= 300 && !map.has(no)) map.set(no, cleanAnswer(m[2]));
    }
    const span = /^(\d{1,3})\s*[-—~至]\s*(\d{1,3})\s*[:：]?\s*([A-D]{5,})/.exec(line.trim());
    if (span) {
      const from = Number(span[1]);
      [...span[3]].forEach((ch, i) => {
        if (!map.has(from + i)) map.set(from + i, ch);
      });
    }
  }
  return map;
}
const QNO = /^(\d{1,3})\s*[.．、:：]\s*(.*)$/;
/* 有的源题号后面没有标点，只有空格：「52 甲公司…」 */
const QNO_LOOSE = /^(\d{1,3})[\s\u3000]+([\u4e00-\u9fa5（(“"].*)$/;
/* 「参考答案:A,D」「本题答案：ABCD」这类带逗号、带前缀的 */
const ANSWER_LOOSE = /(?:本题|正确|参考)?答案\s*[:：]\s*([A-D][A-D,，、;；\s]{0,15})\s*$/;
const SECTION = /^(?:第\s*)?([一二三四五六七八九十]+)\s*[、.．]\s*(.+)$/;
const SECTION_KINDS = ['单项选择', '多项选择', '不定项', '不定项选择', '不定选择', '判断', '案例分析', '简答', '论述', '单选', '多选', '客观题', '主观题'];

/** 选项全挤在一行的：A.xx B.xx C.xx D.xx。只在 A→B→C→D 严格顺序出现时才认，避免误伤题干里的字母 */
export function splitInlineOptions(text) {
  const marks = [...text.matchAll(/(?:^|[\s？?。；;，,、])([A-D])[\s.．、:：)）]+/g)];
  if (marks.length < 4) return null;
  for (let i = 0; i + 3 < marks.length; i++) {
    if (marks[i][1] !== 'A' || marks[i + 1][1] !== 'B' || marks[i + 2][1] !== 'C' || marks[i + 3][1] !== 'D') continue;
    const picked = marks.slice(i, i + 4);
    const options = picked.map((m, k) => {
      const from = m.index + m[0].length;
      const to = k + 1 < picked.length ? picked[k + 1].index : text.length;
      return { id: m[1], text: text.slice(from, to).trim() };
    });
    const stem = text.slice(0, picked[0].index).trim();
    if (!stem || options.some((o) => o.text.replace(/[\s.．、]/g, '').length < 1)) continue;
    return { stem, options };
  }
  return null;
}

/** 答案统一成「ABD」「T」「F」：去掉逗号顿号空格、去重、按字母排序 */
export function cleanAnswer(raw) {
  const text = String(raw ?? '').toUpperCase();
  if (/[正对]/.test(text)) return 'T';
  if (/[误错]/.test(text)) return 'F';
  const letters = [...new Set(text.replace(/[^A-D]/g, '').split(''))].sort();
  return letters.join('');
}

/** 小节标题里能看出的题型 */
function typeOfSection(heading) {
  if (/不定项/.test(heading)) return 'indefinite';
  if (/多项选择|多选/.test(heading)) return 'multi';
  if (/单项选择|单选|单项选择题/.test(heading)) return 'single';
  if (/判断/.test(heading)) return 'judge';
  return null;
}

/** 判断这道题是不是「正确/错误」型，选项文字判断 */
function looksJudge(options) {
  return options.length > 0 && options.every((o) => /^(正确|错误|对|错|√|×|说法正确|说法错误)$/.test(o.text.trim()));
}

/** 解析前的行处理：去掉图文页噪音、清掉行首空白、把「0 1」这种被拆开的题号合回去 */
function prepareLines(text) {
  const out = [];
  for (const raw of normalizeMarkers(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (NOISE.test(line)) continue;
    const splitNo = /^(\d)[\s\u3000]+(\d)$/.exec(line);
    if (splitNo) {
      out.push(`${splitNo[1]}${splitNo[2]}`);
      continue;
    }
    out.push(line);
  }
  return out;
}

/** 中文之间的多余空格（HTML 里 <span> 拆字留下的）去掉；「A 项」这种前面不是中文的不动 */
function tidyCjk(text) {
  return String(text ?? '')
    .replace(/([\u4e00-\u9fa5，。、；：？！）】”])\s+(?=[\u4e00-\u9fa5（【“])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** 解析里混进了下一题的开头（源里没给解析、后面紧跟下一题）：在第一个题号处截断 */
function tidyAnalysis(text) {
  const cleaned = tidyCjk(text)
    /* 源里「解析」两个字和 ● 圆点会重复出现（公众号排版），开头的这些不是内容 */
    .replace(/^[\s●·•◎▪◆\-—:：]*解析[\s●·•◎▪◆\-—:：]*/u, '')
    .replace(/^[\s●·•◎▪◆]+/u, '')
    .replace(/[●·•◎▪◆]{2,}/gu, '')
    .trim();
  const cut = /\s\d{1,3}\s*[.．、]\s*[\u4e00-\u9fa5（]/.exec(cleaned);
  if (cut && cut.index > 30) return cleaned.slice(0, cut.index).trim();
  return cleaned;
}

/**
 * 解析后的收尾：拆挤在一行的选项、补答案（附录/解析原文）、判题型、标残缺。
 * 所有「补」的动作都必须是源文里写着的，推断出来的不写。
 */
function finalizeQuestions(sections, text) {
  const appendix = answerAppendix(text);
  for (const section of sections) {
    for (const q of section.questions) {
      q.options = expandInlineOptions(q.options);
      if (!q.options.length) {
        const inline = splitInlineOptions(q.stem);
        if (inline) {
          q.stem = inline.stem;
          q.options = inline.options;
        }
      }
      if (!q.answer && appendix.has(q.no)) {
        q.answer = appendix.get(q.no);
        q.answerFrom = '答案附录';
      }
      if (!q.answer && q.analysis) {
        const fromText =
          /(?:本题的?正确答案(?:为|是)|正确答案(?:为|是)|本题答案为|答案为|故(?:本?题)?(?:应)?选)\s*[：:]?\s*([A-D]{1,4})(?![A-Za-z])/.exec(q.analysis);
        if (fromText) {
          q.answer = cleanAnswer(fromText[1]);
          q.answerFrom = '解析原文';
        }
      }
      const type = q.tag ? typeOfSection(q.tag) : (section.type ?? (q.options.length && looksJudge(q.options) ? 'judge' : null));
      if (type) q.type = type;
      q.stem = tidyCjk(q.stem);
      q.options = q.options.map((o) => ({ ...o, text: tidyCjk(o.text) }));
      if (q.analysis) q.analysis = tidyAnalysis(q.analysis);
      if (!q.options.length) q.incomplete = '缺选项';
      else if (q.options.length !== 4) q.incomplete = `选项 ${q.options.length} 个（源如此）`;
      if (!q.answer) q.incomplete = q.incomplete ? `${q.incomplete}；缺答案` : '缺答案';
      if (q.options.length > 5) {
        q.stem = `${q.stem} ［原文此处选项排版混乱，以下为原文照录］ ${q.options.map((o) => `${o.id}.${o.text}`).join(' ')}`;
        q.options = [];
        q.incomplete = '源格式混乱：选项未能按题拆分，原文已并回题干';
      }
      q.tag = undefined;
    }
  }
}

/**
 * 把一份试卷的文字拆成 { sections: [{heading, type, questions}] }。
 * 认不出的地方一律留空 + 写 incomplete，不做猜测。
 */
export function parsePaper(text, { expectQuestions = null, single = false } = {}) {
  const lines = prepareLines(text);
  const sections = [];
  let section = { heading: '（未分小节）', type: null, questions: [] };
  let q = null;
  let mode = 'stem'; // stem | options | answer | analysis | point

  const pushSection = () => {
    if (section.questions.length) sections.push(section);
    section = { heading: '（未分小节）', type: null, questions: [] };
  };

  const finish = () => {
    if (!q) return;
    q.stem = q.stem.trim();
    section.questions.push(q);
    q = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    /* 小节标题：一、单项选择题（每题 1 分，共 50 分） */
    const sec = SECTION.exec(line);
    if (sec && SECTION_KINDS.some((k) => sec[2].includes(k))) {
      finish();
      pushSection();
      section.heading = line;
      section.type = typeOfSection(sec[2]);
      mode = 'stem';
      continue;
    }

    /* 【单选】【多选】【不定项】这种标签：记下题型，别让它留在题干里 */
    const tag = TYPE_TAG.exec(line);
    if (tag && q) {
      q.tag = tag[1];
      const rest = line.slice(tag[0].length).trim();
      if (rest) q.stem = q.stem ? `${q.stem} ${rest}` : rest;
      continue;
    }

    const ans = ANSWER.exec(line);
    if (ans && q) {
      q.answer = cleanAnswer(ans[1]);
      mode = 'answer';
      const rest = line.slice(ans[0].length).trim();
      if (rest) {
        q.analysis = rest;
        mode = 'analysis';
      }
      continue;
    }

    /* 「参考答案:A,D」「X 项错误…… 本题答案：ABCD」这类：整行以答案标记收尾才算 */
    const loose = ANSWER_LOOSE.exec(line);
    if (loose && q && !q.answer) {
      const before = line.slice(0, loose.index).trim();
      q.answer = cleanAnswer(loose[1]);
      mode = 'answer';
      if (before && !/^[（(]?\s*[A-D]\s*[)）]?\s*[.．、:：]/.test(before)) {
        q.analysis = q.analysis ? `${q.analysis} ${before}` : before;
        mode = 'analysis';
      }
      continue;
    }

    const ana = ANALYSIS.exec(line);
    if (ana && q) {
      if (ana[1]) q.analysis = ana[1].trim();
      mode = 'analysis';
      continue;
    }

    const pt = POINT.exec(line);
    if (pt && q) {
      if (pt[1]) q.point = pt[1].trim();
      mode = 'point';
      continue;
    }

    /* 「第73题 甲公司…」这种写法 */
    const zhangNo = /^第\s*(\d{1,3})\s*题\s*[.．、:：]?\s*(.*)$/.exec(line);
    if (zhangNo && Number(zhangNo[1]) <= 300) {
      finish();
      q = { no: Number(zhangNo[1]), stem: zhangNo[2].trim(), options: [], answer: null, analysis: null, point: null };
      mode = 'stem';
      continue;
    }

    /* 题库站的题目标号：`12.11-02-64`（粉笔题库编码）。题号取最后一段，方便和答案对齐 */
    const codeNo = /^(\d{1,2}\.\d{1,2}-\d{1,2}-(\d{1,4}))$/.exec(line);
    if (codeNo) {
      finish();
      q = { no: Number(codeNo[2]), code: codeNo[1], stem: '', options: [], answer: null, analysis: null, point: null };
      mode = 'stem';
      continue;
    }

    /* 公众号/图文页把题号单独放一行：`01`、`2`。只在已经有上一题、或者写了前导 0 时认，避免把页码当题号 */
    const bareNo = /^(0?)(\d{1,3})$/.exec(line);
    if (bareNo && Number(bareNo[2]) <= 300 && (bareNo[1] === '0' || section.questions.length > 0)) {
      finish();
      q = { no: Number(bareNo[2]), stem: '', options: [], answer: null, analysis: null, point: null };
      mode = 'stem';
      continue;
    }

    const qno = QNO.exec(line);
    if (qno && Number(qno[1]) <= 300) {
      const body = qno[2].trim();
      /* 「1.5 倍」「2026.1」这类不是题号：题号后面要么是空的（题干换行），要么是像中文题干的文字 */
      const looksStem = body === '' || /[\u4e00-\u9fa5]/.test(body) || body.length > 12;
      if (looksStem) {
        finish();
        q = { no: Number(qno[1]), stem: body, options: [], answer: null, analysis: null, point: null };
        mode = 'stem';
        continue;
      }
    }

    /* 题号后面只有空格、没有标点 */
    const looseQno = QNO_LOOSE.exec(line);
    if (looseQno && Number(looseQno[1]) <= 300 && looseQno[2].length >= 6) {
      finish();
      q = { no: Number(looseQno[1]), stem: looseQno[2].trim(), options: [], answer: null, analysis: null, point: null };
      mode = 'stem';
      continue;
    }

    const opt = OPTION.exec(line);
    if (opt && q) {
      q.options.push({ id: opt[1], text: opt[2].trim() });
      mode = 'options';
      continue;
    }

    if (!q) {
      /* 题目之前的题目说明（“请在答题卡上作答”“本卷共 100 题”）进当前小节的说明 */
      section.note = section.note ? `${section.note} ${line}` : line;
      continue;
    }
    if (mode === 'answer' || mode === 'analysis') {
      q.analysis = q.analysis ? `${q.analysis} ${line}` : line;
    } else if (mode === 'point') {
      q.point = q.point ? `${q.point} ${line}` : line;
    } else if (q.options.length >= 4) {
      /* 四个选项已经齐了，后面的段落是整题的解析（题库站常把解析直接排在选项后面，不带【解析】标记） */
      q.analysis = q.analysis ? `${q.analysis} ${line}` : line;
      mode = 'analysis';
    } else if (q.options.length) {
      q.options[q.options.length - 1].text += ` ${line}`;
    } else {
      q.stem += ` ${line}`;
    }
  }
  finish();
  pushSection();
  finalizeQuestions(sections, text);

  const total = sections.reduce((n, s) => n + s.questions.length, 0);
  if (!total && !single) {
    /* 单题页（机构的「每日一练」「考前模拟练习」几乎都是 1 题/页）：整页就是一题，没有题号 */
    const asOne = toSingleQuestion(text);
    if (asOne) return asOne;
  }
  return { sections, questionCount: total, expectQuestions };
}

/** 整页只有一道题时：把选项前的文字当题干，补一个「1.」交给主解析 */
function toSingleQuestion(text) {
  const lines = normalizeMarkers(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^(来源|编辑|导读|【导语】|扫码|点击|上一页|下一页|相关推荐|无忧考网|环球网校)/.test(l));
  const iA = lines.findIndex((l) => /^[（(]?A[)）]?\s*[.．、:：]/.test(l));
  if (iA < 1) return null;
  const merged = lines.map((l, i) => (i === 0 ? `1. ${l}` : l));
  const parsed = parsePaper(merged.join('\n'), { single: true });
  return parsed.questionCount ? parsed : null;
}

/** 从文字里找科目名。顺序即优先级：越靠前的越具体。题干命中弱、考点字段命中强，调用方自己决定先看哪个 */
const SUBJECTS = [
  ['知识产权法', ['知识产权', '商标', '专利', '著作权', '驰名商标', '邻接权']],
  ['商法', ['商法', '公司法', '破产', '票据', '保险法', '海商', '证券', '有限责任公司', '股份公司', '股东', '清算']],
  ['经济法', ['经济法', '反垄断', '不正当竞争', '税法', '增值税', '商业银行', '土地管理', '产品质量', '消费者权益']],
  ['劳动与社会保障法', ['劳动合同', '工伤', '社会保险', '劳动争议', '竞业限制', '劳务派遣']],
  ['环境资源法', ['环境', '资源法', '污染', '生态', '矿产', '森林', '水法']],
  ['民事诉讼法', ['民事诉讼法', '民诉', '管辖', '举证', '证据规定', '执行异议', '仲裁', '诉讼时效中断', '一审', '二审程序']],
  ['刑事诉讼法', ['刑事诉讼法', '刑诉', '侦查', '审查起诉', '辩护人', '取保候审', '非法证据排除', '死刑复核']],
  ['行政法与行政诉讼法', ['行政法', '行政诉讼', '行政处罚', '行政许可', '行政复议', '国家赔偿', '行政强制', '公务员', '监察法', '处分']],
  ['刑法', ['刑法', '犯罪', '共犯', '正当防卫', '未遂', '中止', '罪刑', '贪污', '受贿', '盗窃', '抢劫', '诈骗']],
  ['民法', ['民法', '合同', '侵权', '物权', '婚姻', '继承', '担保', '抵押', '买卖合同', '租赁', '不当得利', '无因管理', '代理', '诉讼时效']],
  ['习近平法治思想', ['法治思想']],
  ['法理学', ['法理', '法的本质', '法律解释', '法律效力', '法的作用']],
  ['宪法', ['宪法', '基本权利', '全国人大', '国务院', '特别行政区']],
  ['中国法律史', ['法律史', '法制史', '唐律', '大清律']],
  ['国际法', ['国际法', '领海', '毗连区', '专属经济区', '条约', '外交特权']],
  ['国际私法', ['国际私法', '涉外民事关系', '冲突规范', '准据法']],
  ['国际经济法', ['国际经济法', '信用证', '国际货物买卖', '贸易术语', '反倾销']],
  ['司法制度和法律职业道德', ['职业道德', '司法制度', '公证员', '法官法', '检察官法', '律师法']],
];

export function detectSubject(...texts) {
  const joined = texts.filter(Boolean).join(' ');
  for (const [subject, keys] of SUBJECTS) if (keys.some((k) => joined.includes(k))) return subject;
  return null;
}

/** 从标题里认年份、期次 */
export function detectSeries(title) {
  const year = /(20\d{2})/.exec(title)?.[1] ?? null;
  const issue = /第\s*([一二三四五六七八九十百\d]+)\s*期/.exec(title)?.[1] ?? null;
  const paper = /卷\s*([一二三1-3])/.exec(title)?.[1] ?? null;
  return { year: year ? Number(year) : null, issue, paper };
}
