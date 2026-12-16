import { env, EMBEDDING_DIMENSIONS } from '../env';
import { AIError, normalize, type AIProvider, type ChatTurn, type EmbedKind } from './types';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const EMBED_BATCH = 100; // API maximum per batchEmbedContents call
const FIRST_BYTE_TIMEOUT_MS = 25_000;
// The free tier allows ~100 embedded texts per minute, so a large upload has to wait for the next window.
const EMBED_MAX_WAIT_MS = 150_000;

/** How long Gemini asks us to wait after a 429, e.g. `"retryDelay": "37s"` (free tier is per-minute). */
function retryDelayMs(detail: string): number {
  const m = detail.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.ceil(Number(m[1]) * 1000) + 500 : 0;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * POST to Gemini. Transient failures are retried; a 429 waits for the delay Gemini asks for,
 * as long as that fits in `maxWaitMs` (uploads can afford to wait, a chat answer can't wait long).
 */
async function call(
  path: string,
  body: unknown,
  { signal, maxWaitMs = 8_000 }: { signal?: AbortSignal; maxWaitMs?: number } = {},
  attempt = 1,
): Promise<Response> {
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
    if (signal?.aborted) throw err;
    if (ctrl.signal.aborted) throw new AIError('The AI service took too long to respond. Please try again.', 504);
    // Network failure (DNS, reset connection): retry briefly, then report it plainly.
    if (attempt < 3) {
      clearTimeout(timer);
      await sleep(1_000 * attempt);
      return call(path, body, { signal, maxWaitMs }, attempt + 1);
    }
    console.error(`[gemini] network error ${path}:`, (err as Error).message);
    throw new AIError("Couldn't reach the AI service. Please check the connection and try again.", 502);
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return res;

  const detail = await res.text().catch(() => '');
  if (res.status === 429 && attempt < 4) {
    const wait = retryDelayMs(detail) || 1_000 * 2 ** attempt;
    if (wait <= maxWaitMs) {
      await sleep(wait);
      return call(path, body, { signal, maxWaitMs: maxWaitMs - wait }, attempt + 1);
    }
  }
  if (res.status >= 500 && attempt < 3) {
    await sleep(800 * 2 ** (attempt - 1));
    return call(path, body, { signal, maxWaitMs }, attempt + 1);
  }
  console.error(`[gemini] ${res.status} ${path}: ${detail.slice(0, 500)}`);
  if (res.status === 429) {
    throw new AIError('The free AI quota is used up for this minute. Please wait a minute and try again.', 429);
  }
  if (res.status === 400 || res.status === 404) throw new AIError('The AI request was rejected. Check the model name and API key.', 502);
  throw new AIError('The AI service is unavailable right now. Please try again.', 502);
}

const contents = (turns: ChatTurn[]) => turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));

/** Thrown for errors Gemini reports inside an SSE stream. */
class StreamError extends AIError {
  constructor(message: string, public code: number) {
    super(message, 502, true);
  }
}

async function* streamOnce(system: string, turns: ChatTurn[], signal?: AbortSignal): AsyncGenerator<string> {
  const res = await call(
    `models/${env.chatModel}:streamGenerateContent?alt=sse`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: contents(turns),
      generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
    },
    { signal },
  );
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finishReason: string | undefined;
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
      if (payload.error) {
        console.error('[gemini] error mid-stream:', JSON.stringify(payload.error).slice(0, 300));
        throw new StreamError(
          payload.error.code === 429
            ? 'The free AI quota ran out mid-answer. Please wait a minute and ask again.'
            : 'The AI service is overloaded right now. Please try again in a moment.',
          payload.error.code,
        );
      }
      const candidate = payload.candidates?.[0];
      for (const p of candidate?.content?.parts ?? []) if (p.text && !p.thought) yield p.text as string;
      if (candidate?.finishReason) finishReason = candidate.finishReason;
    }
  }
  // A stream that ends without a finish reason was cut off upstream; don't pass it off as complete.
  if (!finishReason) throw new StreamError('The answer was cut off by the AI service. Please ask again.', 0);
  if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
    yield '\n\n_(The AI service stopped this answer early for content-policy reasons.)_';
  } else if (finishReason === 'MAX_TOKENS') {
    yield '\n\n_(Answer truncated because it got very long. Ask for a specific part to see more.)_';
  }
}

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
      }, { maxWaitMs: kind === 'document' ? EMBED_MAX_WAIT_MS : 8_000 });
      const data = (await res.json()) as { embeddings: { values: number[] }[] };
      // Truncated (non-default size) embeddings must be re-normalised for cosine similarity.
      out.push(...data.embeddings.map((e) => normalize(e.values)));
    }
    return out;
  },

  async *streamChat({ system, turns, signal }) {
    // Gemini can fail inside an already-open stream (503 "high demand", 429 quota). If that
    // happens before any text reached the user, quietly start over; after that, report it.
    for (let attempt = 1; ; attempt++) {
      let produced = false;
      try {
        for await (const text of streamOnce(system, turns, signal)) {
          produced = true;
          yield text;
        }
        return;
      } catch (err) {
        const retryable = err instanceof StreamError && !produced && attempt < 3 && !signal?.aborted;
        if (!retryable) throw err;
        await sleep(err.code === 429 ? 5_000 : 1_500 * attempt);
      }
    }
  },

  async complete({ system, prompt, maxTokens = 256, json = false }) {
    const res = await call(`models/${env.chatModel}:generateContent`, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: maxTokens,
        ...(json ? { responseMimeType: 'application/json' } : {}),
      },
    });
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    return parts.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('').trim();
  },
};
