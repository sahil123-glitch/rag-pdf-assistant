import { getDatabase } from "./mongodb";
import { RetrievedChunk } from "@/types";
import {
  computeKeywordMatchScore,
  detectQueryDomain,
  extractQueryPhrases,
  extractQueryTerms,
  getDiscriminativeTerms,
} from "./reranker";
import { getChunksBySessionId } from "./vector-search";

const IMPORTANT_SHORT_TERMS = new Set(["ai", "ml", "rl", "ui", "ux", "os", "db", "api", "qa"]);

function expandTermsForQuery(query: string, baseTerms: string[]): string[] {
  const expanded = new Set(baseTerms);
  const normalized = query.toLowerCase();
  const domain = detectQueryDomain(query);

  if (domain === "compiler" || (/\bcode\b/i.test(normalized) && /\boptim/i.test(normalized))) {
    [
      "code",
      "optimization",
      "compiler",
      "loop",
      "fusion",
      "strength",
      "reduction",
      "algebraic",
      "simplification",
      "peephole",
      "machine",
      "dependent",
      "independent",
      "redundancy",
      "frequency",
    ].forEach((t) => expanded.add(t));
  }

  if (domain === "ai_agents" || /(agent|agents)/i.test(normalized)) {
    [
      "agent",
      "agents",
      "reflex",
      "goal-based",
      "utility-based",
      "learning",
      "model-based",
      "reinforcement",
    ].forEach((t) => expanded.add(t));
  }

  if (/\bai\b/i.test(normalized)) {
    expanded.add("ai");
    expanded.add("artificial intelligence");
  }

  return [...expanded];
}

export function getAllSearchTerms(query: string): string[] {
  const base = getDiscriminativeTerms(query);

  for (const match of query.toLowerCase().match(/\b[a-z]{2}\b/g) ?? []) {
    if (IMPORTANT_SHORT_TERMS.has(match)) {
      base.push(match);
    }
  }

  const phrases = extractQueryPhrases(query);
  for (const phrase of phrases) {
    phrase.split(/\s+/).forEach((word) => {
      if (word.length > 2) base.push(word);
    });
  }

  return expandTermsForQuery(query, [...new Set(base)]);
}

export async function searchChunksByKeywords(
  sessionId: string,
  query: string,
  limitPerPdf: number = 15,
  userId?: string
): Promise<RetrievedChunk[]> {
  const terms = getAllSearchTerms(query);
  const phrases = extractQueryPhrases(query).filter((p) => p.length >= 5);

  if (terms.length === 0 && phrases.length === 0) {
    return [];
  }

  const db = await getDatabase();
  const pdfStats = await getChunksBySessionId(sessionId, userId);
  const results: RetrievedChunk[] = [];

  for (const pdf of pdfStats) {
    const regexConditions = [
      ...terms.map((term) => ({
        text: {
          $regex: term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        },
      })),
      ...phrases.slice(0, 8).map((phrase) => ({
        text: {
          $regex: phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        },
      })),
    ];

    const chunks = await db
      .collection("chunks")
      .find({
        sessionId,
        ...(userId ? { userId } : {}),
        pdfFilename: pdf.pdfFilename,
        $or: regexConditions,
      })
      .project({ text: 1, pdfFilename: 1, chunkIndex: 1 })
      .limit(limitPerPdf * 5)
      .toArray();

    const scored = chunks
      .map((chunk) => {
        const text = chunk.text as string;
        const keywordScore = computeKeywordMatchScore(text, query);
        return {
          text,
          pdfFilename: chunk.pdfFilename as string,
          chunkIndex: chunk.chunkIndex as number,
          score: keywordScore,
        };
      })
      .filter((c) => c.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, limitPerPdf);

    results.push(...scored);
  }

  console.log(
    `[KEYWORD SEARCH] domain=${detectQueryDomain(query)} | ${results.length} chunks | terms: ${terms.slice(0, 8).join(", ")}`
  );

  return results;
}
