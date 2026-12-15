import { extractText, getDocumentProxy } from 'unpdf';
import { ApiError } from '../api';

/** Extract text page by page, so every chunk can be cited with its page number. */
export async function extractPages(data: Uint8Array): Promise<string[]> {
  let pages: string[];
  try {
    const pdf = await getDocumentProxy(data);
    const { text } = await extractText(pdf, { mergePages: false });
    pages = Array.isArray(text) ? text : [text];
  } catch (err) {
    const msg = String((err as Error)?.message ?? '');
    if (/password/i.test(msg)) throw new ApiError(422, 'This PDF is password-protected.');
    throw new ApiError(422, 'Could not read this PDF. Is the file damaged?');
  }
  if (!pages.some((p) => p.trim().length > 20)) {
    throw new ApiError(422, 'No selectable text found. Scanned/image-only PDFs are not supported.');
  }
  return pages;
}

/** Check the magic bytes instead of trusting the file name or the browser-supplied MIME type. */
export function looksLikePdf(data: Uint8Array) {
  return data.length > 4 && String.fromCharCode(...data.slice(0, 5)) === '%PDF-';
}
