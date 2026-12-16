import { env, EMBEDDING_DIMENSIONS } from '../env';
import { AIError, normalize, type AIProvider, type ChatTurn, type EmbedKind } from './types';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const EMBED_BATCH = 100; // API maximum per batchEmbedContents call
const FIRST_BYTE_TIMEOUT_MS = 25_000;

async function call(path: string, body: unknown, signal?: AbortSignal, attempt = 1): Promise<Response> {
  if (!env.geminiApiKey) throw new AIError('GEMINI_API_KEY is not configured on the server', 500);
  // Fail fast if the model doesn't start responding: a hung upstream would otherwise
  // hold the request until the platform's function timeout kills it.
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), FIRST_BYTE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (ctrl.signal.aborted && !signal?.aborted) {
      throw new AIError('The AI service took too long to respond. Please try again.', 504);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return res;

  // Retry transient failures (rate limit / overloaded) with exponential backoff.
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await new Promise((r) => setTimeout(r, 800 * 2 ** (attempt - 1)));
    return call(path, body, signal, attempt + 1);
  }
  const detail = await res.text().catch(() => '');
  console.error(`[gemini] ${res.status} ${path}: ${detail.slice(0, 500)}`);
  if (res.status === 429) throw new AIError('The AI service is busy (rate limit). Please try again in a minute.', 429);
  if (res.status === 400 || res.status === 404) throw new AIError('The AI request was rejected. Check the model name and API key.', 502);
  throw new AIError('The AI service is unavailable right now. Please try again.', 502);
}

const contents = (turns: ChatTurn[]) => turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));

export const gemini: AIProvider = {
  async embed(texts: string[], kind: EmbedKind) {
    const model = env.embeddingModel;
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH) {
      const batch = texts.slice(i, i + EMBED_BATCH);
      const res = await call(`models/${model}:batchEmbedContents`, {
        requests: batch.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          // Asymmetric retrieval: documents and queries are embedded differently.
          taskType: kind === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY',
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      });
      const data = (await res.json()) as { embeddings: { values: number[] }[] };
      // Truncated (non-default size) embeddings must be re-normalised for cosine similarity.
      out.push(...data.embeddings.map((e) => normalize(e.values)));
    }
    return out;
  },

  async *streamChat({ system, turns, signal }) {
    const res = await call(
      `models/${env.chatModel}:streamGenerateContent?alt=sse`,
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: contents(turns),
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      },
      signal,
    );
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      // Server-sent events: each event is a "data: {json}" line.
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line.startsWith('data:')) continue;
        const payload = JSON.parse(line.slice(5));
        const parts = payload.candidates?.[0]?.content?.parts ?? [];
        for (const p of parts) if (p.text && !p.thought) yield p.text as string;
      }
    }
  },

  async complete({ system, prompt }) {
    const res = await call(`models/${env.chatModel}:generateContent`, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 256 },
    });
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    return parts.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('').trim();
  },
};
