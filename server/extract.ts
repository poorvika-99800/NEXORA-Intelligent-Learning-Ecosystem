import mammoth from 'mammoth';
import path from 'path';
import { ocrImageDocument } from './gemini.ts';

const MAX_EXTRACTED_CHARS = 160_000;

export type AllowedFileType = 'pdf' | 'docx' | 'txt' | 'image';

export function detectFileType(fileName: string, mimeType: string): AllowedFileType | null {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.pdf' || mimeType === 'application/pdf') return 'pdf';
  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (ext === '.txt' || mimeType === 'text/plain') return 'txt';
  if (
    ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ||
    ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)
  ) {
    return 'image';
  }
  return null;
}

export async function extractDocumentText(params: {
  buffer: Buffer;
  fileType: AllowedFileType;
  mimeType: string;
}): Promise<{ text: string; pageCount: number }> {
  let text = '';
  let pageCount = 1;

  if (params.fileType === 'txt') {
    text = params.buffer.toString('utf-8').trim();
    pageCount = Math.max(1, Math.ceil(text.length / 2800));
  } else if (params.fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer: params.buffer });
    text = (result.value || '').trim();
    pageCount = Math.max(1, Math.ceil(text.length / 2800));
  } else if (params.fileType === 'pdf') {
    const pdfParseModule = await import('pdf-parse');
    const pdfParse = (pdfParseModule as { default?: (buf: Buffer) => Promise<{ text: string; numpages: number }> }).default ?? (pdfParseModule as unknown as (buf: Buffer) => Promise<{ text: string; numpages: number }>);
    const data = await pdfParse(params.buffer);
    text = (data.text || '').trim();
    pageCount = data.numpages || 1;
  } else if (params.fileType === 'image') {
    const safeMime = ['image/png', 'image/jpeg', 'image/webp'].includes(params.mimeType)
      ? params.mimeType
      : 'image/png';
    text = await ocrImageDocument(params.buffer.toString('base64'), safeMime);
    pageCount = 1;
  }

  return {
    text: text.slice(0, MAX_EXTRACTED_CHARS),
    pageCount,
  };
}
