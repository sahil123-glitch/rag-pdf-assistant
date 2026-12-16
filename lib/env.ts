const isProd = process.env.NODE_ENV === 'production';

/** Read lazily so `next build` doesn't need runtime secrets. */
export const env = {
  isProd,
  get databaseUrl() {
    return process.env.DATABASE_URL ?? (isProd ? required('DATABASE_URL') : 'postgres://postgres@127.0.0.1:5433/postgres');
  },
  get authSecret() {
    return process.env.AUTH_SECRET ?? (isProd ? required('AUTH_SECRET') : 'dev-only-secret-change-me-please-32b');
  },
  get geminiApiKey() {
    return process.env.GEMINI_API_KEY ?? '';
  },
  get chatModel() {
    return process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite';
  },
  get embeddingModel() {
    return process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001';
  },
  /** "mock" gives deterministic offline AI for tests and key-less local development. */
  get aiProvider(): 'gemini' | 'mock' {
    const p = process.env.AI_PROVIDER;
    if (p === 'mock' || p === 'gemini') return p;
    return process.env.GEMINI_API_KEY || isProd ? 'gemini' : 'mock';
  },
};

function required(name: string): never {
  throw new Error(`Missing required environment variable: ${name}`);
}

export const EMBEDDING_DIMENSIONS = 768;

export const LIMITS = {
  maxPdfBytes: 4 * 1024 * 1024, // Vercel serverless request bodies are capped at 4.5 MB
  maxPages: 300,
  maxChunksPerDocument: 300, // free-tier embedding quota is ~100 texts/minute
  maxDocumentsPerUser: 30,
  uploadsPerDay: 20,
  questionsPerDay: 100,
  guestQuestionsPerDay: 40,
  maxQuestionLength: 2000,
};
