import { getAI } from '../ai';
import { query, toVector, withTransaction } from '../db';
import { ApiError } from '../api';
import { LIMITS } from '../env';
import { chunkPages } from './chunk';
import { extractPages, looksLikePdf } from './pdf';
import { suggestQuestions } from './suggest';

export interface DocumentRow {
  id: string;
  filename: string;
  size_bytes: number;
  page_count: number;
  chunk_count: number;
  created_at: string;
  suggestions: string[];
}

const INSERT_BATCH = 200;

/** Upload pipeline: validate → extract pages → chunk → embed → store (one transaction). */
export async function ingestPdf(opts: { userId: string; filename: string; data: Uint8Array; chatId?: string }) {
  const { userId, data } = opts;
  const filename = opts.filename.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'document.pdf';

  // Read the size now: PDF.js transfers (detaches) the buffer while parsing, leaving length 0.
  const sizeBytes = data.length;
  if (!looksLikePdf(data)) throw new ApiError(415, 'Only PDF files are supported.');
  if (sizeBytes > LIMITS.maxPdfBytes) throw new ApiError(413, 'PDF is too large (max 4 MB).');

  const pages = await extractPages(data);
  if (pages.length > LIMITS.maxPages) throw new ApiError(413, `PDF has too many pages (max ${LIMITS.maxPages}).`);

  const chunks = chunkPages(pages);
  if (chunks.length > LIMITS.maxChunksPerDocument) {
    throw new ApiError(413, 'This PDF has too much text for the free demo. Try a shorter document.');
  }

  // Call the embedding API *before* opening a transaction: never hold a DB
  // connection/locks open while waiting on a slow external service.
  // Starter questions are generated alongside the embeddings (different quota, so in parallel).
  const [embeddings, suggestions] = await Promise.all([
    getAI().embed(chunks.map((c) => c.content), 'document'),
    suggestQuestions(chunks, filename),
  ]);

  return withTransaction(async (client) => {
    const {
      rows: [doc],
    } = await client.query<DocumentRow>(
      `INSERT INTO documents (user_id, filename, size_bytes, page_count, chunk_count, suggestions)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, filename, size_bytes, page_count, chunk_count, created_at, suggestions`,
      [userId, filename, sizeBytes, pages.length, chunks.length, JSON.stringify(suggestions)],
    );

    // Bulk insert with unnest(): one round trip per batch instead of one per chunk.
    for (let i = 0; i < chunks.length; i += INSERT_BATCH) {
      const batch = chunks.slice(i, i + INSERT_BATCH);
      await client.query(
        `INSERT INTO chunks (document_id, chunk_index, page_number, content, embedding)
         SELECT $1, t.idx, t.page, t.content, t.emb::vector
         FROM unnest($2::int[], $3::int[], $4::text[], $5::text[]) AS t(idx, page, content, emb)`,
        [
          doc.id,
          batch.map((c) => c.index),
          batch.map((c) => c.pageNumber),
          batch.map((c) => c.content),
          batch.map((c, j) => toVector(embeddings[i + j])),
        ],
      );
    }

    if (opts.chatId) {
      await client.query(
        `INSERT INTO chat_documents (chat_id, document_id)
         SELECT id, $2 FROM chats WHERE id = $1 AND user_id = $3
         ON CONFLICT DO NOTHING`,
        [opts.chatId, doc.id, userId],
      );
    }
    return doc;
  });
}

export async function listDocuments(userId: string) {
  return query<DocumentRow>(
    `SELECT id, filename, size_bytes, page_count, chunk_count, created_at, suggestions
     FROM documents WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
}
