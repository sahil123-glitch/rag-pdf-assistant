import { EMBEDDING_DIMENSIONS } from '../env';
import { normalize, type AIProvider } from './types';

/**
 * Offline stand-in for Gemini, used by tests and for local development without an API key.
 * Embeddings use the "hashing trick" (bag of words hashed into 768 buckets), so texts that
 * share words are similar. Not semantic, but deterministic and good enough to exercise the pipeline.
 */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'or', 'to', 'in', 'is', 'are', 'what', 'how', 'does', 'do', 'for', 'on', 'with', 'this', 'that', 'it']);

export function mockEmbedding(text: string) {
  const v = new Array(EMBEDDING_DIMENSIONS).fill(0);
  for (const raw of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (STOP.has(raw)) continue;
    const word = raw.replace(/(ing|ed|es|s)$/, '');
    const h = hash(word);
    v[h % EMBEDDING_DIMENSIONS] += h & 1 ? 1 : -1;
  }
  return normalize(v);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const mock: AIProvider = {
  async embed(texts) {
    return texts.map(mockEmbedding);
  },

  async *streamChat({ turns }) {
    const prompt = turns.at(-1)?.text ?? '';
    // Quote the first excerpt so the answer is grounded and cites [1].
    const first = prompt.match(/\[1\][^\n]*\n([\s\S]*?)(?:\n\n\[2\]|\n\nQuestion:)/)?.[1]?.trim();
    const answer = first
      ? `**(Offline demo mode: set GEMINI_API_KEY for real answers.)**\n\nThe most relevant passage says: "${first.slice(0, 220)}…" [1]`
      : "I couldn't find this in your documents.";
    for (const word of answer.split(/(?<= )/)) {
      yield word;
      await sleep(8);
    }
  },

  async complete({ prompt }) {
    return prompt.split('\n').filter(Boolean).at(-1)?.replace(/^Follow-up question:\s*/i, '') ?? prompt;
  },
};
