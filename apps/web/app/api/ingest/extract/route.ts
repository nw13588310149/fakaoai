/*
 * 自带资料第 0 步：从上传的文件里取出文字。支持 .txt、.md、.docx。
 * 文件只在内存里处理，取完文字就丢，服务端不保存。
 */
import { userOf } from '@/lib/auth';
import { docxToText } from '@/lib/docx';
import { INGEST_LIMITS } from '@/lib/ingest-shared';
import { fail, needLogin } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 文本文件先按 UTF-8 读，读不通再按国标编码读（老的 Windows 记事本文件） */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!userOf(request)) return needLogin();
  let file: File | null = null;
  try {
    const form = await request.formData();
    const entry = form.get('file');
    if (entry instanceof File) file = entry;
  } catch {
    return fail(400, 'bad_request', '没有收到文件。');
  }
  if (!file) return fail(400, 'no_file', '没有收到文件。');
  if (file.size > INGEST_LIMITS.fileBytes) return fail(413, 'too_big', `文件太大了，最多 ${Math.round(INGEST_LIMITS.fileBytes / 1024 / 1024)} MB。`);

  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  try {
    if (name.endsWith('.docx')) text = docxToText(Buffer.from(bytes));
    else if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.markdown')) text = decodeText(bytes);
    else return fail(415, 'unsupported', '现在只支持 .txt、.md 和 .docx。PDF 和扫描件还不支持，可以先把文字复制出来粘贴。');
  } catch {
    return fail(422, 'unreadable', '这个文件读不出文字。如果是 .doc（老格式），先另存为 .docx。');
  }
  text = text.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (!text) return fail(422, 'empty', '这个文件里没有读到文字。扫描件和图片现在还不支持。');
  return Response.json({ text, chars: text.length }, { headers: { 'Cache-Control': 'no-store' } });
}
