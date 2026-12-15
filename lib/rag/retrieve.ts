import { query, toVector } from '../db';

export interface RetrievedChunk {
  id: number;
  document_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  content: string;
  score: number;
  similarity: number | null;
}

const RRF_K = 60; // standard Reciprocal Rank Fusion constant
const CANDIDATES = 30;

/**
 * Hybrid search inside PostgreSQL:
 *  1. semantic: pgvector cosine distance (`<=>`) between the query and chunk embeddings
 *  2. keyword:  Postgres full-text search (tsvector @@ websearch_to_tsquery), ranked by ts_rank_cd
 *  3. fusion:   Reciprocal Rank Fusion, score = Σ 1 / (60 + rank)
 *
 * Semantic search catches paraphrases ("car" ≈ "automobile"); keyword search catches exact
 * terms the embedding may blur (names, codes, numbers). RRF merges the two ranked lists without
 * having to calibrate their very different score scales.
 */
export async function hybridSearch(opts: {
  documentIds: string[];
  queryText: string;
  queryEmbedding: number[];
  limit?: number;
}): Promise<RetrievedChunk[]> {
  if (!opts.documentIds.length) return [];
  return query<RetrievedChunk>(
    `WITH semantic AS (
        SELECT c.id,
               1 - (c.embedding <=> $1::vector) AS similarity,
               row_number() OVER (ORDER BY c.embedding <=> $1::vector) AS rank
        FROM chunks c
        WHERE c.document_id = ANY($2::uuid[])
        ORDER BY c.embedding <=> $1::vector
        LIMIT $4
     ),
     keyword AS (
        SELECT c.id,
               row_number() OVER (ORDER BY ts_rank_cd(c.tsv, q) DESC) AS rank
        FROM chunks c, websearch_to_tsquery('english', $3) q
        WHERE c.document_id = ANY($2::uuid[]) AND c.tsv @@ q
        ORDER BY ts_rank_cd(c.tsv, q) DESC
        LIMIT $4
     )
     SELECT c.id, c.document_id, d.filename, c.page_number, c.chunk_index, c.content,
            s.similarity,
            COALESCE(1.0 / ($5 + s.rank), 0) + COALESCE(1.0 / ($5 + k.rank), 0) AS score
     FROM semantic s
     FULL OUTER JOIN keyword k ON k.id = s.id
     JOIN chunks c ON c.id = COALESCE(s.id, k.id)
     JOIN documents d ON d.id = c.document_id
     ORDER BY score DESC
     LIMIT $6`,
    [toVector(opts.queryEmbedding), opts.documentIds, opts.queryText, CANDIDATES, RRF_K, opts.limit ?? 8],
  );
}

/**
 * "Summarise this PDF" can't be answered by top-k similarity (the answer is spread over the
 * whole document), so sample chunks evenly across each document instead.
 */
export async function overviewChunks(documentIds: string[], perDocument = 10): Promise<RetrievedChunk[]> {
  if (!documentIds.length) return [];
  return query<RetrievedChunk>(
    `SELECT x.id, x.document_id, d.filename, x.page_number, x.chunk_index, x.content, 0 AS score, NULL AS similarity
     FROM (
       SELECT c.*,
              row_number() OVER (PARTITION BY c.document_id ORDER BY c.chunk_index) - 1 AS rn,
              count(*)     OVER (PARTITION BY c.document_id) AS n
       FROM chunks c WHERE c.document_id = ANY($1::uuid[])
     ) x
     JOIN documents d ON d.id = x.document_id
     WHERE x.rn % GREATEST(1, x.n / $2) = 0
     ORDER BY d.created_at, x.chunk_index
     LIMIT $2 * cardinality($1::uuid[])`,
    [documentIds, perDocument],
  );
}

export const isOverviewQuestion = (q: string) =>
  /\b(summar(y|ise|ize)|overview|tl;?dr|key (points|takeaways)|main (points|ideas)|what (is|are) (this|these|the) (pdf|document|paper|file)s? about)\b/i.test(q);
