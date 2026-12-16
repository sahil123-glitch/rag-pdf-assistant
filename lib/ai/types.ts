export type EmbedKind = 'document' | 'query';

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AIProvider {
  /** One embedding vector (EMBEDDING_DIMENSIONS long, unit length) per input text. */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  /** Stream the model's answer token-by-token. */
  streamChat(opts: { system: string; turns: ChatTurn[]; signal?: AbortSignal }): AsyncIterable<string>;
  /** Single non-streamed completion (query rewriting, question suggestions). */
  complete(opts: { system: string; prompt: string; maxTokens?: number; json?: boolean }): Promise<string>;
}

export class AIError extends Error {
  /** `retryable`: a transient upstream failure (overload, cut-off stream) worth one more try. */
  constructor(message: string, public status = 502, public retryable = false) {
    super(message);
  }
}

export function normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}
