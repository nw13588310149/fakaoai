/*
 * 从 Word 文件（.docx）里取出文字。只在服务端用，只用 Node 自带的 zlib，不加依赖。
 * .docx 是一个 zip 包，正文在里面的 word/document.xml：找到它、解压、按段落把文字拼出来。
 * 只要正文文字：表格按单元格顺序出字，图片、页眉页脚、批注不要。
 */
import { inflateRawSync } from 'node:zlib';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** 从 zip 包里读出一个文件。找不到返回 null；包坏了或者用了不支持的压缩方式会抛错 */
export function readZipEntry(zip: Buffer, name: string): Buffer | null {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) {
    if (zip.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是 zip 包');
  const count = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== CENTRAL) throw new Error('zip 目录损坏');
    const method = zip.readUInt16LE(at + 10);
    const packed = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const commentLength = zip.readUInt16LE(at + 32);
    const localAt = zip.readUInt32LE(at + 42);
    const entry = zip.toString('utf8', at + 46, at + 46 + nameLength);
    if (entry === name) {
      if (localAt + 30 > zip.length || zip.readUInt32LE(localAt) !== LOCAL) throw new Error('zip 文件头损坏');
      const start = localAt + 30 + zip.readUInt16LE(localAt + 26) + zip.readUInt16LE(localAt + 28);
      const data = zip.subarray(start, start + packed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error('不支持的压缩方式');
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string): string =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, key: string) => ENTITY[key.toLowerCase()] ?? whole);

/** 把 word/document.xml 变成纯文字：一个段落一行 */
export function documentXmlToText(xml: string): string {
  const lines: string[] = [];
  for (const paragraph of xml.split(/<\/w:p>/)) {
    let line = '';
    const piece = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/?>|<w:cr\s*\/>/g;
    for (let m = piece.exec(paragraph); m; m = piece.exec(paragraph)) {
      if (m[1] !== undefined) line += unescapeXml(m[1]);
      else if (m[0].startsWith('<w:tab')) line += '\t';
      else line += '\n';
    }
    lines.push(line.trimEnd());
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function docxToText(file: Buffer): string {
  const xml = readZipEntry(file, 'word/document.xml');
  if (!xml) throw new Error('这个文件里没有 Word 正文');
  return documentXmlToText(xml.toString('utf8'));
}
