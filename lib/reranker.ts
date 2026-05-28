import { RetrievedChunk } from "@/types";

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
  "have", "has", "had", "do", "does", "did", "will", "would", "could",
  "should", "may", "might", "must", "shall", "can", "need", "dare", "ought",
  "used", "to", "of", "in", "for", "on", "with", "at", "by", "from", "as",
  "into", "through", "during", "before", "after", "above", "below", "between",
  "under", "again", "further", "then", "once", "here", "there", "when", "where",
  "why", "how", "all", "each", "few", "more", "most", "other", "some", "such",
  "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very", "just",
  "and", "but", "if", "or", "because", "until", "while", "what", "which", "who",
  "whom", "this", "that", "these", "those", "am", "about", "any", "both", "many",
  "much", "several", "tell", "give", "explain", "describe", "list", "show",
]);

const IMPORTANT_SHORT_TERMS = new Set(["ai", "ml", "rl", "ui", "ux", "os", "db", "api", "qa"]);

const GENERIC_QUERY_TERMS = new Set([
  "different", "types", "type", "kind", "kinds", "explain", "describe",
  "overview", "summary", "techniques", "technique", "what", "how",
]);

/** Standalone "optimization" is ambiguous — down-weight unless paired with domain terms */
const AMBIGUOUS_TERMS = new Set(["optimization", "optimize", "optimized"]);

type QueryDomain = "compiler" | "ai_agents" | "general";

const DOMAIN_PHRASES: Record<Exclude<QueryDomain, "general">, string[]> = {
  compiler: [
    "code optimization",
    "compiler optimization",
    "machine-dependent optimization",
    "machine-independent optimization",
    "machine dependent",
    "machine independent",
    "loop fusion",
    "strength reduction",
    "algebraic simplification",
    "frequency reduction",
    "redundancy elimination",
    "peephole optimization",
    "local optimization",
    "global optimization",
  ],
  ai_agents: [
    "types of agent",
    "types of agents",
    "simple reflex agent",
    "model-based reflex",
    "model based reflex",
    "goal-based agent",
    "utility-based agent",
    "learning agent",
    "reinforcement learning",
    "artificial intelligence",
  ],
};

const DOMAIN_TERMS: Record<Exclude<QueryDomain, "general">, string[]> = {
  compiler: [
    "compiler", "code", "loop", "fusion", "peephole", "strength",
    "reduction", "algebraic", "redundancy", "frequency", "machine",
    "dependent", "independent", "instruction", "register",
  ],
  ai_agents: [
    "agent", "agents", "reflex", "goal-based", "utility-based",
    "learning", "reinforcement", "percept", "utility", "environment",
  ],
};

const SEMANTIC_WEIGHT = 0.6;
const KEYWORD_WEIGHT = 0.4;

export function detectQueryDomain(query: string): QueryDomain {
  const q = query.toLowerCase();

  const compilerSignals =
    /(code optimization|compiler|loop fusion|strength reduction|peephole|machine[- ]?(dependent|independent)|algebraic simplification|redundancy elimination|frequency reduction)/i.test(
      q
    ) || (/\bcode\b/i.test(q) && /\boptim/i.test(q));

  const agentSignals =
    /(types? of agents?|reflex agents?|goal[- ]based|utility[- ]based|learning agents?|reinforcement learning|model[- ]based reflex)/i.test(
      q
    ) || (/\bagent/i.test(q) && /\bai\b/i.test(q));

  if (compilerSignals && !agentSignals) return "compiler";
  if (agentSignals && !compilerSignals) return "ai_agents";
  if (compilerSignals && agentSignals) {
    return /\bcompiler\b|\bcode optimization\b|\bloop fusion\b/i.test(q)
      ? "compiler"
      : "ai_agents";
  }
  return "general";
}

export function extractQueryTerms(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/^ex+/i, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim();

  return cleaned
    .split(/\s+/)
    .filter(
      (term) =>
        (term.length > 2 || IMPORTANT_SHORT_TERMS.has(term)) && !STOP_WORDS.has(term)
    );
}

export function getDiscriminativeTerms(query: string): string[] {
  const terms = extractQueryTerms(query);
  const filtered = terms.filter((term) => !GENERIC_QUERY_TERMS.has(term));
  const domain = detectQueryDomain(query);

  const domainTerms = domain !== "general" ? DOMAIN_TERMS[domain] : [];
  const merged = [...new Set([...filtered, ...domainTerms])];

  return merged.length > 0 ? merged : terms;
}

export function extractQueryPhrases(query: string): string[] {
  const normalized = query.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").trim();
  const words = normalized.split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));

  const phrases = new Set<string>();

  for (let i = 0; i < words.length - 1; i++) {
    phrases.add(`${words[i]} ${words[i + 1]}`);
    if (i < words.length - 2) {
      phrases.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    }
  }

  const domain = detectQueryDomain(query);
  if (domain !== "general") {
    for (const phrase of DOMAIN_PHRASES[domain]) {
      phrases.add(phrase);
    }
  }

  return [...phrases];
}

/**
 * Keyword match score in [0, 1] with phrase boosts and domain awareness.
 */
export function computeKeywordMatchScore(text: string, query: string): number {
  const normalized = text.toLowerCase();
  const terms = getDiscriminativeTerms(query);
  const phrases = extractQueryPhrases(query);
  const domain = detectQueryDomain(query);
  const queryHasCode = /\bcode\b/i.test(query);
  const queryHasOptimization = /\boptim/i.test(query);

  let termScore = 0;
  let termWeight = 0;

  for (const term of terms) {
    let weight = 1;
    if (AMBIGUOUS_TERMS.has(term)) {
      if (queryHasCode && !normalized.includes("code") && !normalized.includes("compiler")) {
        weight = 0.15;
      } else {
        weight = 0.4;
      }
    }
    if (term === "code" || term === "compiler") weight = 2.5;
    if (term === "agent" || term === "agents") weight = 2.5;
    if (term === "ai") weight = 2;

    termWeight += weight;
    if (normalized.includes(term)) {
      termScore += weight;
    }
  }

  let score = termWeight > 0 ? termScore / termWeight : 0;

  for (const phrase of phrases) {
    if (phrase.length < 4) continue;
    if (normalized.includes(phrase)) {
      const boost = phrase.split(" ").length >= 3 ? 0.45 : 0.3;
      score = Math.min(1, score + boost);
    }
  }

  if (domain === "compiler") {
    const compilerOnlyPhrases = [
      "code optimization",
      "compiler optimization",
      "loop fusion",
      "strength reduction",
      "peephole",
      "machine-dependent",
      "machine independent",
    ];
    const compilerHits = compilerOnlyPhrases.filter((p) => normalized.includes(p)).length;
    if (compilerHits > 0) {
      score = Math.min(1, score + compilerHits * 0.2);
    }

    const aiSearchPhrases = [
      "uniform cost search",
      "simulated annealing",
      "local search algorithm",
      "bidirectional search",
      "a* search",
      "heuristic search",
    ];
    const aiSearchHits = aiSearchPhrases.filter((p) => normalized.includes(p)).length;
    if (aiSearchHits > 0 && compilerHits === 0) {
      score = Math.max(0, score - aiSearchHits * 0.25);
    }
  }

  if (domain === "ai_agents") {
    const agentPhrases = DOMAIN_PHRASES.ai_agents;
    const agentHits = agentPhrases.filter((p) => normalized.includes(p)).length;
    if (agentHits > 0) {
      score = Math.min(1, score + agentHits * 0.15);
    }
  }

  if (queryHasCode && queryHasOptimization) {
    if (normalized.includes("code optimization") || normalized.includes("compiler optimization")) {
      score = Math.min(1, score + 0.35);
    }
  }

  return Math.min(1, score);
}

function normalizeVectorScores(chunks: RetrievedChunk[]): Map<RetrievedChunk, number> {
  const scores = chunks.map((c) => c.score ?? 0);
  const max = Math.max(...scores, 0);
  const min = Math.min(...scores, 0);

  if (max === 0) {
    return new Map(chunks.map((chunk) => [chunk, 0]));
  }

  const range = max - min || 1;
  const map = new Map<RetrievedChunk, number>();
  for (const chunk of chunks) {
    map.set(chunk, ((chunk.score ?? 0) - min) / range);
  }
  return map;
}

export function rerankChunksHybrid(
  query: string,
  chunks: RetrievedChunk[],
  limit: number
): RetrievedChunk[] {
  if (chunks.length === 0) {
    return [];
  }

  const normalizedVector = normalizeVectorScores(chunks);

  const scored = chunks.map((chunk) => {
    const semanticSimilarity = normalizedVector.get(chunk) ?? 0;
    const keywordMatch = computeKeywordMatchScore(chunk.text, query);
    const hybridScore =
      semanticSimilarity * SEMANTIC_WEIGHT + keywordMatch * KEYWORD_WEIGHT;

    return {
      ...chunk,
      score: hybridScore,
    };
  });

  const sorted = scored.sort((a, b) => b.score - a.score);

  console.log("[RERANK] Top 5 hybrid scores:");
  sorted.slice(0, 5).forEach((c, i) => {
    const kw = computeKeywordMatchScore(c.text, query);
    console.log(
      `  ${i + 1}. kw=${kw.toFixed(3)} hybrid=${c.score.toFixed(3)} | ${c.pdfFilename.slice(0, 40)}...`
    );
  });

  return sorted.slice(0, limit);
}

export interface PdfRelevanceScore {
  pdfFilename: string;
  bestScore: number;
  avgTopScore: number;
  keywordHits: number;
  keywordAggregate: number;
}

export function scorePdfRelevance(
  query: string,
  chunks: RetrievedChunk[]
): PdfRelevanceScore[] {
  const byPdf = new Map<string, RetrievedChunk[]>();

  for (const chunk of chunks) {
    if (!byPdf.has(chunk.pdfFilename)) {
      byPdf.set(chunk.pdfFilename, []);
    }
    byPdf.get(chunk.pdfFilename)!.push(chunk);
  }

  const scores: PdfRelevanceScore[] = [];

  for (const [pdfFilename, pdfChunks] of byPdf) {
    const keywordScores = pdfChunks.map((c) => computeKeywordMatchScore(c.text, query));
    const sortedKw = [...keywordScores].sort((a, b) => b - a);
    const top5Kw = sortedKw.slice(0, 5);
    const keywordAggregate = top5Kw.reduce((sum, s) => sum + s, 0);

    const sortedHybrid = [...pdfChunks].sort((a, b) => b.score - a.score);
    const top3 = sortedHybrid.slice(0, 3);
    const avgTopScore =
      top3.reduce((sum, c) => sum + c.score, 0) / Math.max(top3.length, 1);

    const keywordHits = keywordScores.filter((s) => s >= 0.35).length;
    const maxKeyword = sortedKw[0] ?? 0;

    scores.push({
      pdfFilename,
      bestScore: Math.max(sortedHybrid[0]?.score ?? 0, maxKeyword),
      avgTopScore,
      keywordHits,
      keywordAggregate,
    });
  }

  return scores.sort((a, b) => {
    if (b.keywordAggregate !== a.keywordAggregate) {
      return b.keywordAggregate - a.keywordAggregate;
    }
    if (b.keywordHits !== a.keywordHits) {
      return b.keywordHits - a.keywordHits;
    }
    if (b.bestScore !== a.bestScore) {
      return b.bestScore - a.bestScore;
    }
    return b.avgTopScore - a.avgTopScore;
  });
}

export function selectChunksForQuery(
  query: string,
  rerankedChunks: RetrievedChunk[],
  options: { maxChunks?: number; minPerPdfWhenAmbiguous?: number } = {}
): RetrievedChunk[] {
  const { maxChunks = 14, minPerPdfWhenAmbiguous = 5 } = options;

  if (rerankedChunks.length === 0) {
    return [];
  }

  const pdfScores = scorePdfRelevance(query, rerankedChunks);
  if (pdfScores.length === 1) {
    return rerankedChunks.slice(0, maxChunks);
  }

  const topPdf = pdfScores[0];
  const secondPdf = pdfScores[1];

  const keywordDominance =
    secondPdf.keywordAggregate > 0
      ? topPdf.keywordAggregate / secondPdf.keywordAggregate
      : Infinity;

  const topPdfClearlyWins =
    keywordDominance >= 1.35 ||
    topPdf.keywordHits >= secondPdf.keywordHits + 2 ||
    (topPdf.keywordAggregate > secondPdf.keywordAggregate + 0.8 &&
      topPdf.keywordHits > secondPdf.keywordHits);

  console.log(
    `[PDF SELECT] Winner: ${topPdf.pdfFilename.slice(0, 45)} | kwAgg=${topPdf.keywordAggregate.toFixed(2)} vs ${secondPdf.keywordAggregate.toFixed(2)} | dominance=${keywordDominance.toFixed(2)}`
  );

  if (topPdfClearlyWins) {
    return rerankedChunks
      .filter((c) => c.pdfFilename === topPdf.pdfFilename)
      .slice(0, maxChunks);
  }

  const selected: RetrievedChunk[] = [];
  const seen = new Set<string>();

  for (const pdf of pdfScores.slice(0, 2)) {
    const pdfChunks = rerankedChunks
      .filter((c) => c.pdfFilename === pdf.pdfFilename)
      .slice(0, minPerPdfWhenAmbiguous);

    for (const chunk of pdfChunks) {
      const key = `${chunk.pdfFilename}:${chunk.chunkIndex ?? chunk.text.slice(0, 40)}`;
      if (!seen.has(key)) {
        seen.add(key);
        selected.push(chunk);
      }
    }
  }

  return selected.slice(0, maxChunks);
}
