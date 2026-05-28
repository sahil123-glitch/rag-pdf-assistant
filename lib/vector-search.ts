import { getDatabase } from "./mongodb";
import { generateEmbedding } from "./embeddings";
import { RetrievedChunk } from "@/types";

export interface SearchChunksOptions {
  /** Minimum chunks to retrieve per PDF before global reranking */
  perPdfLimit?: number;
  /** Scope retrieval to the authenticated user's chunks only */
  userId?: string;
}

function buildChunkFilter(sessionId: string, userId?: string): Record<string, string> {
  return userId ? { sessionId, userId } : { sessionId };
}

export async function searchChunks(
  sessionId: string,
  query: string,
  topK: number = 20,
  options: SearchChunksOptions = {}
): Promise<RetrievedChunk[]> {
  const { userId } = options;
  console.log(`\n🔍 [SEARCH START] Query: "${query}" | topK: ${topK}`);

  try {
    // Generate query embedding
    console.log("📊 Step 1: Generating query embedding...");
    const queryEmbedding = await generateEmbedding(query);
    console.log(`✓ Query embedding generated: ${queryEmbedding.length} dimensions`);

    const db = await getDatabase();

    // Get all PDFs for this session
    console.log("📋 Step 2: Detecting all PDFs in session...");
    const pdfStats = await getChunksBySessionId(sessionId, userId);
    console.log(`[PDF DETECTED] Found ${pdfStats.length} PDF(s):`);
    pdfStats.forEach((pdf) => {
      console.log(`  - ${pdf.pdfFilename}: ${pdf.count} chunks`);
    });

    if (pdfStats.length === 0) {
      console.error("❌ [CRITICAL] No PDFs found for sessionId");
      return [];
    }

    // Use balanced retrieval for multiple PDFs
    if (pdfStats.length > 1) {
      console.log(`\n🎯 BALANCED MULTI-PDF RETRIEVAL MODE`);
      const perPdfLimit =
        options.perPdfLimit ?? Math.max(15, Math.ceil(topK / pdfStats.length));
      return await searchChunksBalanced(
        sessionId,
        queryEmbedding,
        perPdfLimit,
        pdfStats,
        db,
        userId
      );
    }

    // Single PDF: use direct search
    console.log("🔎 Step 3: Single PDF mode - attempting vector search...");
    return await searchSinglePdf(sessionId, queryEmbedding, topK, db, userId);
  } catch (error: any) {
    console.error("❌ [FATAL ERROR]", error.message);
    return [];
  }
}

async function searchSinglePdf(
  sessionId: string,
  queryEmbedding: number[],
  topK: number,
  db: any,
  userId?: string
): Promise<RetrievedChunk[]> {
  try {
    const results = await db
      .collection("chunks")
      .aggregate([
        {
          $vectorSearch: {
            index: "embedding-index",
            path: "embedding",
            queryVector: queryEmbedding,
            numCandidates: 100,
            limit: topK,
            filter: buildChunkFilter(sessionId, userId),
          },
        },
        {
          $project: {
            text: 1,
            pdfFilename: 1,
            chunkIndex: 1,
            score: {
              $meta: "searchScore",
            },
          },
        },
      ])
      .toArray();

    console.log(`✓ Vector search returned ${results.length} results`);
    return results.map((doc: any) => ({
      text: doc.text,
      pdfFilename: doc.pdfFilename,
      chunkIndex: doc.chunkIndex,
      score: doc.score || 0,
    }));
  } catch (error) {
    console.log("⚠️  Vector search failed, using fallback...");
    return await fallbackTextSearch(sessionId, "", topK, userId);
  }
}

async function searchChunksBalanced(
  sessionId: string,
  queryEmbedding: number[],
  chunksPerPdf: number,
  pdfStats: Array<{ pdfFilename: string; count: number }>,
  db: any,
  userId?: string
): Promise<RetrievedChunk[]> {
  console.log(`[RETRIEVAL] Fetching up to ${chunksPerPdf} chunks per PDF (${pdfStats.length} PDFs)`);

  const allResults: RetrievedChunk[] = [];

  // Search each PDF separately
  for (const pdfStat of pdfStats) {
    console.log(`\n📄 Processing PDF: ${pdfStat.pdfFilename}`);
    console.log(`   Total chunks available: ${pdfStat.count}`);

    try {
      // Try MongoDB vector search with PDF-specific filter
      console.log(`   Attempting $vectorSearch with PDF filter...`);
      const results = await db
        .collection("chunks")
        .aggregate([
          {
            $vectorSearch: {
              index: "embedding-index",
              path: "embedding",
              queryVector: queryEmbedding,
              numCandidates: 100,
              limit: chunksPerPdf,
              filter: {
                ...buildChunkFilter(sessionId, userId),
                pdfFilename: pdfStat.pdfFilename,
              },
            },
          },
          {
            $project: {
              text: 1,
              pdfFilename: 1,
              chunkIndex: 1,
              score: {
                $meta: "searchScore",
              },
            },
          },
        ])
        .toArray();

      console.log(`   ✅ Vector search: ${results.length} chunks retrieved`);
      if (results.length > 0) {
        console.log(`      Top score: ${results[0]?.score?.toFixed(4)}`);
      }

      allResults.push(
        ...results.map((doc: any) => ({
          text: doc.text,
          pdfFilename: doc.pdfFilename,
          chunkIndex: doc.chunkIndex,
          score: doc.score || 0,
        }))
      );
    } catch (error: any) {
      console.log(`   ⚠️  Vector search failed, trying fallback...`);
      console.log(`   Error: ${error.message}`);

      // Fallback: manual similarity search for this PDF
      console.log(`   Fallback: Querying all chunks for ${pdfStat.pdfFilename}...`);
      const chunks = await db
        .collection("chunks")
        .find({
          ...buildChunkFilter(sessionId, userId),
          pdfFilename: pdfStat.pdfFilename,
        })
        .toArray();

      console.log(`   Found ${chunks.length} chunks for fallback`);

      if (chunks.length === 0) {
        console.log(`   ⚠️  No chunks found for this PDF!`);
        continue;
      }

      // Calculate similarity
      const similarities = chunks.map((chunk: any) => ({
        text: chunk.text,
        pdfFilename: chunk.pdfFilename,
        chunkIndex: chunk.chunkIndex,
        score: cosineSimilarity(queryEmbedding, chunk.embedding || []),
      }));

      const topChunks = similarities
        .sort((a: any, b: any) => b.score - a.score)
        .slice(0, chunksPerPdf);

      console.log(`   ✅ Fallback: ${topChunks.length} chunks retrieved`);
      console.log(`      Top score: ${topChunks[0]?.score?.toFixed(4)}`);
      allResults.push(...topChunks);
    }
  }

  // Summary
  console.log(`\n✨ BALANCED RETRIEVAL SUMMARY`);
  console.log(`[MERGED CONTEXT] Total merged chunks: ${allResults.length}`);

  const distribution = new Map<string, number>();
  allResults.forEach((r) => {
    distribution.set(r.pdfFilename, (distribution.get(r.pdfFilename) || 0) + 1);
  });

  console.log(`[DISTRIBUTION]`);
  distribution.forEach((count, pdf) => {
    const shortName = pdf.length > 50 ? pdf.substring(0, 47) + "..." : pdf;
    console.log(`  ${shortName}: ${count} chunks`);
  });

  return allResults;
}

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) {
    return 0;
  }

  if (vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
}

async function fallbackTextSearch(
  sessionId: string,
  query: string,
  topK: number,
  userId?: string
): Promise<RetrievedChunk[]> {
  const db = await getDatabase();

  const results = await db
    .collection("chunks")
    .find({
      ...buildChunkFilter(sessionId, userId),
      ...(query && { text: { $regex: query, $options: "i" } }),
    })
    .limit(topK)
    .toArray();

  console.log(`Fallback text search found ${results.length} chunks`);

  return results.map((doc) => ({
    text: doc.text as string,
    pdfFilename: doc.pdfFilename as string,
    score: 0,
  }));
}

export async function getChunksBySessionId(
  sessionId: string,
  userId?: string
): Promise<{ pdfFilename: string; count: number }[]> {
  const db = await getDatabase();

  const results = await db
    .collection("chunks")
    .aggregate<{
      _id: string;
      count: number;
    }>([
      {
        $match: buildChunkFilter(sessionId, userId),
      },
      {
        $group: {
          _id: "$pdfFilename",
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  return results.map((doc) => ({
    pdfFilename: doc._id,
    count: doc.count,
  }));
}

interface ChunkDoc {
  text: string;
  pdfFilename: string;
  chunkIndex: number;
}

async function getRepresentativeChunksForPdf(
  sessionId: string,
  pdfFilename: string,
  limit: number,
  userId?: string
): Promise<RetrievedChunk[]> {
  const db = await getDatabase();

  const chunks = await db
    .collection<ChunkDoc>("chunks")
    .find(
      { ...buildChunkFilter(sessionId, userId), pdfFilename },
      {
        projection: {
          text: 1,
          pdfFilename: 1,
          chunkIndex: 1,
        },
      }
    )
    .sort({ chunkIndex: 1 })
    .toArray();

  if (chunks.length <= limit) {
    return chunks.map((chunk) => ({
      text: chunk.text,
      pdfFilename: chunk.pdfFilename,
      score: 1,
    }));
  }

  const selected: RetrievedChunk[] = [];
  const step = (chunks.length - 1) / (limit - 1);

  for (let i = 0; i < limit; i++) {
    const idx = Math.min(Math.round(i * step), chunks.length - 1);
    const chunk = chunks[idx];
    selected.push({
      text: chunk.text,
      pdfFilename: chunk.pdfFilename,
      score: 1 - i * 0.01,
    });
  }

  return selected;
}

export async function getRepresentativeChunksForSession(
  sessionId: string,
  perPdfLimit: number = 10,
  userId?: string
): Promise<RetrievedChunk[]> {
  const pdfStats = await getChunksBySessionId(sessionId, userId);
  if (pdfStats.length === 0) {
    return [];
  }

  const allChunks = await Promise.all(
    pdfStats.map((pdf) =>
      getRepresentativeChunksForPdf(sessionId, pdf.pdfFilename, perPdfLimit, userId)
    )
  );

  return allChunks.flat();
}

export async function expandNeighborChunks(
  sessionId: string,
  chunks: RetrievedChunk[],
  window: number = 2,
  userId?: string
): Promise<RetrievedChunk[]> {
  const withIndex = chunks.filter((c) => typeof c.chunkIndex === "number");
  if (withIndex.length === 0) {
    return chunks;
  }

  const db = await getDatabase();
  const merged = new Map<string, RetrievedChunk>();

  for (const chunk of chunks) {
    const key = `${chunk.pdfFilename}:${chunk.chunkIndex ?? chunk.text.slice(0, 50)}`;
    merged.set(key, chunk);
  }

  for (const chunk of withIndex) {
    const neighbors = await db
      .collection<ChunkDoc>("chunks")
      .find(
        {
          ...buildChunkFilter(sessionId, userId),
          pdfFilename: chunk.pdfFilename,
          chunkIndex: {
            $gte: Math.max(0, chunk.chunkIndex! - window),
            $lte: chunk.chunkIndex! + window,
          },
        },
        { projection: { text: 1, pdfFilename: 1, chunkIndex: 1 } }
      )
      .sort({ chunkIndex: 1 })
      .toArray();

    for (const neighbor of neighbors) {
      const key = `${neighbor.pdfFilename}:${neighbor.chunkIndex}`;
      if (!merged.has(key)) {
        merged.set(key, {
          text: neighbor.text,
          pdfFilename: neighbor.pdfFilename,
          chunkIndex: neighbor.chunkIndex,
          score: chunk.score * 0.95,
        });
      }
    }
  }

  return [...merged.values()].sort((a, b) => {
    if (a.pdfFilename !== b.pdfFilename) {
      return a.pdfFilename.localeCompare(b.pdfFilename);
    }
    return (a.chunkIndex ?? 0) - (b.chunkIndex ?? 0);
  });
}
