import {
  expandNeighborChunks,
  getChunksBySessionId,
  getRepresentativeChunksForSession,
  searchChunks,
} from "./vector-search";
import {
  rerankChunksHybrid,
  scorePdfRelevance,
  selectChunksForQuery,
} from "./reranker";
import { searchChunksByKeywords } from "./keyword-search";
import { RetrievedChunk } from "@/types";
import { generateIntentResponse, QueryIntent } from "./openrouter";
import { ChatResponsePayload } from "@/types";

export interface RAGOptions {
  topK?: number;
  includeChunks?: boolean;
  userId?: string;
}

const NOT_FOUND_RESPONSE = "Information not found in provided PDFs.";

function classifyQueryIntent(query: string, pdfCount: number): QueryIntent {
  const normalized = query.toLowerCase().trim();

  if (
    /(compare|comparison|difference|differentiate|vs|versus|contrast|both pdf|all pdf)/i.test(
      normalized
    ) &&
    pdfCount > 1
  ) {
    return "multi_doc_compare";
  }

  if (/(key point|main point|takeaway|highlights|important points)/i.test(normalized)) {
    return "key_points";
  }

  if (/(exam question|quiz|test question|practice question)/i.test(normalized)) {
    return "exam_questions";
  }

  if (
    /(summarize|summary|overview|gist|brief of|what is this pdf about|explain the whole)/i.test(
      normalized
    )
  ) {
    return "document_summary";
  }

  return "specific_qa";
}

function buildContextFromChunks(chunks: Array<{ text: string; pdfFilename: string }>): {
  context: string;
  sources: string[];
} {
  const chunksByPdf = new Map<string, Array<{ text: string; pdfFilename: string }>>();

  for (const chunk of chunks) {
    if (!chunksByPdf.has(chunk.pdfFilename)) {
      chunksByPdf.set(chunk.pdfFilename, []);
    }
    chunksByPdf.get(chunk.pdfFilename)!.push(chunk);
  }

  let sourceNumber = 1;
  let context = "";
  const sourceMap = new Map<string, number>();

  for (const [pdfName, pdfChunks] of chunksByPdf) {
    if (!sourceMap.has(pdfName)) {
      sourceMap.set(pdfName, sourceNumber);
      sourceNumber += 1;
    }

    const pdfSourceNum = sourceMap.get(pdfName)!;
    context += `[Source ${pdfSourceNum} | ${pdfName}]\n`;
    context += pdfChunks.map((chunk) => chunk.text).join("\n\n");
    context += "\n\n---\n\n";
  }

  return { context, sources: Array.from(sourceMap.keys()) };
}

function dedupeChunks(chunks: RetrievedChunk[]): RetrievedChunk[] {
  const seen = new Map<string, RetrievedChunk>();

  for (const chunk of chunks) {
    const key = `${chunk.pdfFilename}:${chunk.chunkIndex ?? chunk.text.slice(0, 80)}`;
    const existing = seen.get(key);
    if (!existing || chunk.score > existing.score) {
      seen.set(key, chunk);
    }
  }

  return [...seen.values()];
}

async function retrieveForSpecificQuestion(
  sessionId: string,
  query: string,
  topK: number,
  userId?: string
): Promise<ChatResponsePayload["retrievedChunks"]> {
  const [vectorCandidates, keywordCandidates] = await Promise.all([
    searchChunks(sessionId, query, topK, { perPdfLimit: 20, userId }),
    searchChunksByKeywords(sessionId, query, 15, userId),
  ]);

  const candidates = dedupeChunks([...vectorCandidates, ...keywordCandidates]);

  if (candidates.length === 0) {
    return [];
  }

  const reranked = rerankChunksHybrid(query, candidates, Math.min(50, candidates.length));
  const pdfScores = scorePdfRelevance(query, reranked);

  console.log("[RAG] PDF relevance ranking:");
  pdfScores.forEach((pdf, index) => {
    console.log(
      `  ${index + 1}. ${pdf.pdfFilename} | best=${pdf.bestScore.toFixed(3)} kwAgg=${pdf.keywordAggregate.toFixed(2)} keywordHits=${pdf.keywordHits}`
    );
  });

  const selected = selectChunksForQuery(query, reranked, {
    maxChunks: 12,
    minPerPdfWhenAmbiguous: 6,
  });

  return expandNeighborChunks(sessionId, selected, 2, userId);
}

export async function answerQuestionSmartly(
  sessionId: string,
  query: string,
  options: RAGOptions = {}
): Promise<ChatResponsePayload> {
  const { userId } = options;
  const allPdfs = await getChunksBySessionId(sessionId, userId);
  const pdfCount = allPdfs.length;
  const intent = classifyQueryIntent(query, pdfCount);

  try {
    if (pdfCount === 0) {
      return {
        text: NOT_FOUND_RESPONSE,
        sources: [],
        retrievedChunks: [],
      };
    }

    if (
      intent === "document_summary" ||
      intent === "multi_doc_compare" ||
      intent === "key_points" ||
      intent === "exam_questions"
    ) {
      const broadChunks = await getRepresentativeChunksForSession(sessionId, 14, userId);

      if (broadChunks.length === 0) {
        return {
          text: NOT_FOUND_RESPONSE,
          sources: [],
          retrievedChunks: [],
        };
      }

      const { context, sources } = buildContextFromChunks(broadChunks);
      const response = await generateIntentResponse(query, context, intent);

      return {
        text: response,
        sources,
        retrievedChunks: options.includeChunks === false ? [] : broadChunks,
      };
    }

    const { topK = 30, includeChunks = true } = options;
    const chunks = await retrieveForSpecificQuestion(sessionId, query, topK, userId);

    if (chunks.length === 0) {
      return {
        text: NOT_FOUND_RESPONSE,
        sources: [],
        retrievedChunks: [],
      };
    }

    const { context, sources } = buildContextFromChunks(chunks);
    const response = await generateIntentResponse(query, context, "specific_qa");

    return {
      text: response,
      sources,
      retrievedChunks: includeChunks ? chunks : [],
    };
  } catch (error) {
    throw new Error(
      `Failed to answer question: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}
