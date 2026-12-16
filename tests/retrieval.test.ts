import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query, queryOne, toVector, closePool } from '@/lib/db';
import { mockEmbedding } from '@/lib/ai/mock';
import { hybridSearch, isBroadQuestion, overviewChunks, retrieveForQuestion } from '@/lib/rag/retrieve';
import { ownedDocumentIds, setChatDocuments, chatDocumentIds } from '@/lib/chat';

let userA: string, userB: string, docA: string, docB: string;

async function addDoc(userId: string, filename: string, pages: string[][]) {
  const doc = await queryOne<{ id: string }>(
    'INSERT INTO documents (user_id, filename, size_bytes, page_count, chunk_count) VALUES ($1,$2,1,$3,$4) RETURNING id',
    [userId, filename, pages.length, pages.flat().length],
  );
  let i = 0;
  for (const [p, texts] of pages.entries()) {
    for (const text of texts) {
      await query('INSERT INTO chunks (document_id, chunk_index, page_number, content, embedding) VALUES ($1,$2,$3,$4,$5::vector)', [
        doc!.id, i++, p + 1, text, toVector(mockEmbedding(text)),
      ]);
    }
  }
  return doc!.id;
}

beforeAll(async () => {
  userA = (await queryOne<{ id: string }>("INSERT INTO users (name, email) VALUES ('A','a@test.dev') RETURNING id"))!.id;
  userB = (await queryOne<{ id: string }>("INSERT INTO users (name, email) VALUES ('B','b@test.dev') RETURNING id"))!.id;
  docA = await addDoc(userA, 'biology.pdf', [
    ['Photosynthesis converts sunlight, water and carbon dioxide into glucose and oxygen.', 'Chlorophyll in the chloroplast absorbs light energy.'],
    ['Mitochondria are the powerhouse of the cell and produce ATP through respiration.'],
    ['The invoice number ZX-9931 refers to lab equipment purchases.'],
  ]);
  docB = await addDoc(userB, 'secret.pdf', [['Photosynthesis notes belonging to another user.']]);
});

afterAll(closePool);

describe('hybridSearch (pgvector + full-text, fused with RRF)', () => {
  const search = (q: string, ids = [docA]) =>
    hybridSearch({ documentIds: ids, queryText: q, queryEmbedding: mockEmbedding(q), limit: 3 });

  it('ranks the most relevant chunk first and returns page numbers', async () => {
    const [top] = await search('How does photosynthesis produce glucose?');
    expect(top.content).toMatch(/Photosynthesis/);
    expect(top.page_number).toBe(1);
    expect(top.filename).toBe('biology.pdf');
  });

  it('finds exact identifiers through keyword search', async () => {
    const [top] = await search('ZX-9931');
    expect(top.content).toContain('ZX-9931');
    expect(top.page_number).toBe(3);
  });

  it('only searches the documents it is given (tenant isolation)', async () => {
    const results = await search('photosynthesis notes', [docA]);
    expect(results.every((r) => r.document_id === docA)).toBe(true);
    expect(await search('anything', [])).toEqual([]);
  });

  it('samples evenly for overview questions', async () => {
    expect(isBroadQuestion('Can you summarize this PDF?')).toBe(true);
    expect(isBroadQuestion('What is ATP?')).toBe(false);
    const chunks = await overviewChunks([docA], 2);
    expect(chunks.length).toBe(2);
    expect(chunks[0].chunk_index).toBe(0);
  });

  it('detects whole-document tasks, not lookups', () => {
    for (const q of ['make 5 MCQs from this pdf', 'What topics are covered in this PDF?', 'give me short notes on security',
      'Explain the whole document in simple words', 'list all the definitions', 'what are the key points']) {
      expect(isBroadQuestion(q), q).toBe(true);
    }
    for (const q of ['Who chairs the complaints committee?', 'explain the event loop', 'what is the leave policy']) {
      expect(isBroadQuestion(q), q).toBe(false);
    }
  });

  it('gives broad questions coverage of the whole document plus the best matches, in reading order', async () => {
    const q = 'make a quiz about ZX-9931';
    const chunks = await retrieveForQuestion({ documentIds: [docA], queryText: q, queryEmbedding: mockEmbedding(q), broad: true });
    expect(new Set(chunks.map((c) => c.page_number))).toEqual(new Set([1, 2, 3]));
    expect(chunks.map((c) => c.chunk_index)).toEqual([...chunks.map((c) => c.chunk_index)].sort((a, b) => a - b));
    expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
  });
});

describe('ownership checks', () => {
  it("filters out other users' documents", async () => {
    expect(await ownedDocumentIds(userA, [docA, docB, 'not-a-uuid'])).toEqual([docA]);
  });

  it('replaces the document set of a chat', async () => {
    const chat = await queryOne<{ id: string }>('INSERT INTO chats (user_id) VALUES ($1) RETURNING id', [userA]);
    await setChatDocuments(chat!.id, [docA]);
    expect(await chatDocumentIds(chat!.id)).toEqual([docA]);
    await setChatDocuments(chat!.id, []);
    expect(await chatDocumentIds(chat!.id)).toEqual([]);
  });
});
