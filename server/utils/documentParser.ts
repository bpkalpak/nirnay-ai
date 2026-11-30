import path from 'path';
import { randomUUID } from 'crypto';
import { getDocumentProxy } from 'unpdf';
import type { KnowledgeDocument } from '../../src/types/nirnay.js';

const MAX_EXTRACTED_CHARS = 30000;

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'uploaded_document.txt';
}

export function sanitizeTextInput(text: string, maxLength = 8000): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export async function parseUploadedDocument(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): Promise<KnowledgeDocument> {
  const safeName = sanitizeFilename(file.originalname);
  const ext = path.extname(safeName).toLowerCase();

  let fileType: 'pdf' | 'csv' | 'txt';
  if (ext === '.pdf' && ['application/pdf', 'application/octet-stream'].includes(file.mimetype)) {
    if (!file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('Invalid PDF header.');
    fileType = 'pdf';
  } else if (ext === '.csv' && ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'].includes(file.mimetype)) {
    fileType = 'csv';
  } else if (ext === '.txt' && ['text/plain', 'application/octet-stream'].includes(file.mimetype)) {
    fileType = 'txt';
  } else {
    throw new Error('Unsupported file format. Only PDF, CSV, and TXT files are accepted.');
  }
  if (fileType !== 'pdf') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
      if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) throw new Error();
    } catch {
      throw new Error('Upload a UTF-8 text or CSV file.');
    }
  }

  let extractedText = '';
  let pageCount: number | undefined;
  let rowCount: number | undefined;

  if (fileType === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(file.buffer), { disableFontFace: true });
    try {
      pageCount = pdf.numPages;
      if (pageCount > 200) throw new Error('PDFs are limited to 200 pages.');
      for (let n = 1; n <= pageCount && extractedText.length < MAX_EXTRACTED_CHARS; n++) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        const text = content.items.map(item => 'str' in item ? item.str : '').join(' ').trim();
        if (text) extractedText += `[Page ${n}]\n${text.slice(0, MAX_EXTRACTED_CHARS)}\n\n`;
        page.cleanup();
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
  } else if (fileType === 'csv') {
    const rawCsv = file.buffer.toString('utf8');
    const lines = rawCsv
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    rowCount = Math.max(0, lines.length - 1);
    extractedText = lines
      .slice(0, 250)
      .map((line, idx) => (idx === 0 ? `Header: ${line}` : `Row ${idx}: ${line}`))
      .join('\n');
  } else {
    extractedText = file.buffer.toString('utf8');
  }

  const cleanedText = sanitizeTextInput(extractedText, MAX_EXTRACTED_CHARS);
  if (!cleanedText) {
    throw new Error('The uploaded file contained no readable text.');
  }

  const previewLines = cleanedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);

  const summary =
    fileType === 'csv'
      ? `CSV dataset with ${rowCount ?? 0} data rows (${previewLines[0]?.slice(0, 90) ?? 'tabular records'}).`
      : fileType === 'pdf'
      ? `PDF document (${pageCount ?? 1} page${(pageCount ?? 1) > 1 ? 's' : ''}) — ${cleanedText.slice(0, 110)}...`
      : `Text document — ${cleanedText.slice(0, 110)}...`;

  return {
    id: randomUUID(),
    name: safeName,
    fileType,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    summary,
    extractedText: cleanedText,
    previewLines,
    rowCount,
    pageCount,
    isIllustrativeSample: false,
    tags: [fileType.toUpperCase()],
  };
}
