import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { validateContent } from '@fakao/content';
import { readFileSync } from 'node:fs';
import type { ContentDeck } from '@fakao/content';
import { parsePrivateDeck } from '../lib/deck-store.ts';
import { documentXmlToText, docxToText, readZipEntry } from '../lib/docx.ts';
import { applyAudit, applyVerification, auditMessages, indexSource, kpMessages, locate, outlineMessages, parseKp, parseOutline, pickStyleSamples, verifyMessages } from '../lib/ingest.ts';
import { assembleDeck, INGEST_LIMITS } from '../lib/ingest-shared.ts';
import { buildTutorMessages, parseInlineContext, TUTOR_LIMITS } from '../lib/tutor.ts';

const PART_1 = '无处分权人将不动产或者动产转让给受让人的，所有权人有权追回。受让人受让时是善意，以合理的价格转让，并且已经登记或者交付的，受让人取得所有权。';
const PART_2 = '所有权人或者其他权利人有权追回遗失物。该遗失物通过转让被他人占有的，权利人有权向无处分权人请求损害赔偿，或者自知道或者应当知道受让人之日起二年内向受让人请求返还原物。';
const TEXT = ['一、善意取得', PART_1, '', '二、遗失物', PART_2, '', '（完）'].join('\n');

test('在原文里找一句话：不计较空白和引号的写法，其余一个字不能差', () => {
  const src = indexSource('甲说：“这块表\n是 我的。”乙信了。甲说完就走了。');
  const hit = locate(src, '"这块表是我的。"');
  assert.ok(hit);
  assert.equal(src.text.slice(hit.start, hit.end), '“这块表\n是 我的。”');
  assert.equal(locate(src, '这块表是他的'), null);
  assert.equal(locate(src, '   '), null);
  const first = locate(src, '甲说');
  const second = locate(src, '甲说', (first?.start ?? 0) + 1);
  assert.ok(first && second && second.start > first.start, '可以从指定位置往后找');
});

test('切考点：原文按起止句从资料里切，不用模型复述的文字', () => {
  const raw = {
    kps: [
      { title: '善意取得', start: '无处分权人 将不动产\n或者动产转让给受让人的', end: '受让人取得所有权。' },
      { title: '资料里没有的考点', start: '这句话在资料里根本没有出现过', end: '' },
      { title: '遗失物', start: '所有权人或者其他权利人有权追回遗失物！', end: '请求返还原物。' },
      '不是对象',
      { title: '', start: '无处分权人' },
    ],
  };
  const items = parseOutline(raw, TEXT);
  assert.deepEqual(items, [
    { title: '善意取得', section: PART_1 },
    { title: '遗失物', section: PART_2 },
  ]);

  /* 没给结尾句：切到下一个考点开始的地方；最后一个切到资料末尾 */
  const open = parseOutline({ kps: [{ title: '甲', start: '无处分权人将不动产或者动产' }, { title: '乙', start: '所有权人或者其他权利人' }] }, TEXT);
  assert.equal(open.length, 2);
  assert.ok(open[0].section.startsWith(PART_1) && open[0].section.endsWith('二、遗失物'));
  assert.ok(open[1].section.endsWith('（完）'));

  assert.deepEqual(parseOutline({ kps: [{ title: '太短', start: '（完）' }] }, TEXT), [], '原文太短的不要');
  assert.deepEqual(parseOutline('乱写的', TEXT), []);
  assert.deepEqual(parseOutline({ kps: '不是数组' }, TEXT), []);

  const many = Array.from({ length: INGEST_LIMITS.maxKps + 5 }, (_, i) => `第${i}节。${'这是这一节的正文内容，写得足够长才能算一个考点。'.repeat(3)}`);
  const capped = parseOutline({ kps: many.map((line, i) => ({ title: `节${i}`, start: line.slice(0, 14) })) }, many.join('\n'));
  assert.equal(capped.length, INGEST_LIMITS.maxKps, '一次最多这么多个');
});

const option = (text: string, correct: boolean, node: string, quote: string) => ({ text, correct, node, why: `${text}：解析`, quote });
const KP_RAW = {
  summary: '无权处分时，受让人善意、价格合理、已经登记或者交付，就取得所有权。',
  mindmap: { text: '善意取得', children: [{ text: '受让时是善意' }, { text: '以合理的价格转让', children: [{ text: '价格明显偏低不算' }] }, { text: '已经登记或者交付' }, { text: '' }, '不是对象'] },
  questions: [
    {
      type: 'single',
      stem: '甲把借来的手表以市价卖给不知情的乙并交付。乙能否取得所有权？',
      options: [
        option('能，乙善意、价格合理且已交付', true, '受让时是善意', '受让人受让时是善意'),
        option('不能，甲没有处分权', false, '导图上没有这一节', '所有权人有权追回'),
        option('要看甲是否追认', false, '以合理的价格', '以合理的价格 转让'),
        option('要等两年以后', false, '已经登记或者交付', '已经登记或者交付的'),
      ],
    },
    {
      type: 'judge',
      stem: '受让人明知出卖人无权处分的，也能善意取得。',
      options: [option('正确', false, '受让时是善意', '受让人受让时是善意'), option('错误', true, '受让时是善意', '受让人受让时是善意')],
    },
    {
      type: 'multi',
      stem: '善意取得要满足哪些条件？',
      options: [
        option('受让时善意', true, '受让时是善意', '受让人受让时是善意'),
        option('价格合理', true, '以合理的价格转让', '以合理的价格转让'),
        option('经过公证', false, '已经登记或者交付', '资料里没有的一句话，纯属编造'),
      ],
    },
    { type: 'single', stem: '两个正确项的单选题', options: [option('甲', true, '', PART_1.slice(0, 12)), option('乙', true, '', PART_1.slice(0, 12)), option('丙', false, '', PART_1.slice(0, 12))] },
    { type: 'essay', stem: '不认识的题型', options: [] },
    { type: 'judge', stem: '选项不是「正确」「错误」的判断题', options: [option('对', true, '', PART_1.slice(0, 12)), option('错', false, '', PART_1.slice(0, 12))] },
    { type: 'single', stem: '选项缺解析', options: [{ text: '甲', correct: true, quote: PART_1.slice(0, 12) }] },
    '不是对象',
  ],
};

test('检查模型出的题：格式不合规的、在原文里找不到依据的，都丢掉', () => {
  const { kp, invalid, unsupported } = parseKp(KP_RAW, '善意取得', PART_1);
  assert.ok(kp);
  assert.equal(kp.excerpt, PART_1);
  assert.deepEqual(kp.questions.map((q) => q.type), ['single', 'judge']);
  assert.equal(unsupported, 1, '有一个选项的依据在原文里找不到，整道题不要');
  assert.equal(invalid, 5);

  /* 导图：编号是服务端给的，空节点和不是对象的去掉 */
  assert.deepEqual(kp.mindmap, {
    id: 'root',
    text: '善意取得',
    children: [
      { id: 'n1', text: '受让时是善意' },
      { id: 'n2', text: '以合理的价格转让', children: [{ id: 'n3', text: '价格明显偏低不算' }] },
      { id: 'n4', text: '已经登记或者交付' },
    ],
  });
  /* 选项挂到导图节点上：文字一样 → 那个节点；对不上 → 根节点；只写了一部分 → 包含它的节点 */
  assert.deepEqual(kp.questions[0].options.map((o) => o.nodeId), ['n1', 'root', 'n2', 'n4']);
  assert.ok(!('quote' in kp.questions[0].options[0]), '依据只用来检查，不进题库');

  assert.equal(parseKp({ ...KP_RAW, summary: '' }, '善意取得', PART_1).kp, null, '没有结论的考点不要');
  assert.equal(parseKp({ ...KP_RAW, mindmap: { text: '只有一个要点', children: [{ text: '要点' }] } }, '善意取得', PART_1).kp, null, '导图不成树的不要');
  assert.equal(parseKp('乱写的', '善意取得', PART_1).kp, null);

  /* 解析里写「资料没提到，所以错」的选项：法律上可能恰恰是对的，整道题不要 */
  for (const why of ['资料未提及撤销后的效力，不能推断。', '资料里没有规定第三人的赔偿责任。', '无法据此得出这个结论。']) {
    const single = KP_RAW.questions[0] as { type: string; stem: string; options: ReturnType<typeof option>[] };
    const vague = parseKp({ ...KP_RAW, questions: [{ ...single, options: single.options.map((o, i) => (i === 3 ? { ...o, why } : o)) }] }, '善意取得', PART_1);
    assert.deepEqual([vague.kp?.questions.length, vague.unsupported, vague.invalid], [0, 1, 0], why);
  }

  /* 换一段原文：同样的题就都找不到依据了 */
  const other = parseKp(KP_RAW, '善意取得', PART_2);
  assert.equal(other.kp?.questions.length, 0);
  assert.equal(other.unsupported, 3);
});

test('审题：另一个模型重做，答案完全一样的题才留下', () => {
  const { kp } = parseKp(KP_RAW, '善意取得', PART_1);
  assert.ok(kp);
  const body = verifyMessages(PART_1, kp.questions)[1].content;
  assert.ok(body.includes(PART_1) && body.includes('A. 能，乙善意、价格合理且已交付') && body.includes('B. 错误'));
  assert.ok(!body.includes('解析'), '重做的模型看不到答案和解析');

  assert.deepEqual(applyVerification(kp.questions, { answers: [['a'], ['B']] }), { kept: kp.questions, disagreed: 0 });
  assert.deepEqual(applyVerification(kp.questions, { answers: [['A'], ['A']] }), { kept: [kp.questions[0]], disagreed: 1 });
  assert.deepEqual(applyVerification(kp.questions, { answers: [['A', 'B'], ['B']] }), { kept: [kp.questions[1]], disagreed: 1 }, '多选了也算不一样');
  assert.deepEqual(applyVerification(kp.questions, { answers: [['A']] }), { kept: [kp.questions[0]], disagreed: 1 }, '没答的题不留');
  assert.deepEqual(applyVerification(kp.questions, '乱写的'), { kept: [], disagreed: 2 });
  assert.deepEqual(applyVerification(kp.questions, { answers: [['A'], ['B']], unsure: [2] }), { kept: [kp.questions[0]], disagreed: 1 }, '答案一样但它说判断不了的题，也不留');
  assert.ok(verifyMessages(PART_1, kp.questions)[0].content.includes('unsure'));

  /* 审稿：带着答案和解析给模型挑错，被挑出来的丢掉；返回看不懂就一道都不放行 */
  const audit = auditMessages(PART_1, kp.questions)[1].content;
  assert.ok(audit.includes(PART_1) && audit.includes('A. 能，乙善意、价格合理且已交付【正确】解析：') && audit.includes('【错误】'));
  assert.ok(auditMessages(PART_1, kp.questions)[0].content.includes('现行法律'));
  assert.deepEqual(applyAudit(kp.questions, { reject: [] }), { kept: kp.questions, rejected: 0 });
  assert.deepEqual(applyAudit(kp.questions, { reject: [{ no: 2, reason: '答案不对' }] }), { kept: [kp.questions[0]], rejected: 1 });
  assert.deepEqual(applyAudit(kp.questions, { reject: [1, { no: '2' }, { no: 9 }] }), { kept: [], rejected: 2 }, '题号写成数字或字符串都认');
  assert.deepEqual(applyAudit(kp.questions, { ok: true }), { kept: [], rejected: 2 });
  assert.deepEqual(applyAudit(kp.questions, '乱写的'), { kept: [], rejected: 2 });

  /* 审稿对照真题打的难度记到留下的题上；没打、打得不对的不记 */
  assert.ok(auditMessages(PART_1, kp.questions)[0].content.includes('levels'));
  const leveled = applyAudit(kp.questions, { reject: [{ no: 1 }], levels: [1, 3] });
  assert.deepEqual(leveled, { kept: [{ ...kp.questions[1], difficulty: 3 }], rejected: 1 });
  assert.deepEqual(applyAudit(kp.questions, { reject: [], levels: [5, '2'] }).kept.map((q) => q.difficulty), [undefined, 2], '题号外的难度不认，字符串的数字认');
  const deck = assembleDeck('', [{ ...kp, questions: leveled.kept }], 1_800_000_000_000);
  assert.equal(deck.questions[0].difficulty, 3);
  assert.deepEqual(validateContent(deck).filter((p) => p.level === 'error'), []);
  assert.ok(validateContent({ ...deck, questions: [{ ...deck.questions[0], difficulty: 4 as never }] }).some((p) => p.level === 'error'), '难度只能是 1、2、3');
});

test('给模型的话：资料原样给，并且要求只用资料里的内容', () => {
  const outline = outlineMessages(TEXT);
  assert.ok(outline[0].content.includes('逐字照抄') && outline[1].content.includes(TEXT));
  const kp = kpMessages('善意取得', PART_1);
  assert.ok(kp[0].content.includes('不能补充资料以外的') && kp[0].content.includes('quote') && kp[0].content.includes('直接矛盾'));
  assert.ok(kp[1].content.includes('考点名：善意取得') && kp[1].content.includes(PART_1));
  assert.ok(kp[0].content.includes('没有判断题') && !kp[0].content.includes('范例 1'), '没给范例时不提范例');

  /* 真题范例：只有题干和选项，拼进系统提示里 */
  const exam = JSON.parse(readFileSync(new URL('../../../packages/content/decks/exam-recall.json', import.meta.url), 'utf8')) as ContentDeck;
  const samples = pickStyleSamples(exam.questions);
  assert.ok(samples.every((s) => /[甲乙丙]/.test(s.stem) && s.options.length === 4 && !('correct' in s)), '范例是案例题，只有题干和选项');
  assert.deepEqual(samples.map((s) => s.type), ['single', 'multi']);
  const withSamples = kpMessages('善意取得', PART_1, samples)[0].content;
  assert.ok(withSamples.includes('范例 1（单选）：' + samples[0].stem) && withSamples.includes('范例 2（多选）：') && withSamples.includes(`A. ${samples[0].options[0]}`));
});

test('组装成私有题库：过得了内容校验，全部标待审和 AI 生成，追问时能带上资料原文', () => {
  const { kp } = parseKp(KP_RAW, '善意取得', PART_1);
  assert.ok(kp);
  const deck = assembleDeck('   ', [kp, { ...kp, title: '第二个考点' }], 1_800_000_000_000);
  assert.equal(deck.title, '我的资料');
  assert.equal(deck.id, `my-${(1_800_000_000_000).toString(36)}`);
  assert.equal(deck.visibility, 'private');
  assert.deepEqual(deck.kps.map((k) => k.id), ['k1', 'k2']);
  assert.deepEqual(deck.questions.map((q) => q.id), ['k1-q1', 'k1-q2', 'k2-q1', 'k2-q2']);
  assert.deepEqual(deck.questions[0].options.map((o) => o.id), ['A', 'B', 'C', 'D']);
  assert.ok(deck.kps.every((k) => k.review.status === 'pending' && k.review.aiGenerated && k.source.kind === 'user' && k.source.excerpt === PART_1));
  assert.ok(deck.questions.every((q) => q.review.status === 'pending' && q.review.aiGenerated));
  assert.deepEqual(validateContent(deck).filter((p) => p.level === 'error'), []);
  assert.ok(parsePrivateDeck(JSON.parse(JSON.stringify(deck))));

  /* 自己的题库只在浏览器里：追问时把题和考点带给服务端，服务端校验后才用 */
  const inline = parseInlineContext(JSON.parse(JSON.stringify({ kp: deck.kps[0], question: deck.questions[0] })));
  assert.ok(inline);
  const material = buildTutorMessages(inline.deck, inline.question, ['B'], false, [], '我为什么错了？')[0].content;
  assert.ok(material.includes('考生自己的资料原文') && material.includes(PART_1));
  assert.equal(parseInlineContext({ kp: deck.kps[1], question: deck.questions[0] }), null, '题和考点对不上的不收');
  assert.equal(parseInlineContext({ kp: deck.kps[0] }), null);
  assert.equal(parseInlineContext('乱写的'), null);
  const huge = { ...deck.kps[0], source: { kind: 'user', excerpt: '长'.repeat(TUTOR_LIMITS.inlineChars) } };
  assert.equal(parseInlineContext({ kp: huge, question: deck.questions[0] }), null, '太大的不收');
});

/** 拼一个最简单的 zip 包（不算校验码，读的一方也不查） */
function zip(entries: { name: string; data: Buffer; deflate?: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const body = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const method = entry.deflate ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test('从 Word 文件里取文字：一个段落一行，转义字符还原', () => {
  const xml =
    '<?xml version="1.0"?><w:document><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="1"/></w:pPr><w:r><w:t>一、善意取得</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">受让人受让时 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>是善意</w:t></w:r><w:r><w:tab/><w:t>A &amp; B &lt;1&gt; &#x4E2D;&#25991;</w:t></w:r></w:p>' +
    '<w:p></w:p><w:p></w:p><w:p></w:p>' +
    '<w:p><w:r><w:t>第一行</w:t><w:br/><w:t>第二行</w:t></w:r></w:p>' +
    '<w:sectPr/></w:body></w:document>';
  const expected = '一、善意取得\n受让人受让时 是善意\tA & B <1> 中文\n\n第一行\n第二行';
  assert.equal(documentXmlToText(xml), expected);

  const other = { name: '[Content_Types].xml', data: Buffer.from('<Types/>') };
  for (const deflate of [false, true]) {
    const file = zip([other, { name: 'word/document.xml', data: Buffer.from(xml, 'utf8'), deflate }, { name: 'word/styles.xml', data: Buffer.from('<styles/>'), deflate }]);
    assert.equal(docxToText(file), expected);
    assert.equal(readZipEntry(file, 'word/styles.xml')?.toString('utf8'), '<styles/>');
    assert.equal(readZipEntry(file, '没有这个文件'), null);
  }
  assert.throws(() => docxToText(zip([other])), /没有 Word 正文/);
  assert.throws(() => docxToText(Buffer.from('这不是一个压缩包，只是一段比较长的普通文字而已')), /不是 zip 包/);
  assert.throws(() => docxToText(Buffer.alloc(4)));
});
