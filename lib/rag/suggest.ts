import { getAI } from '../ai';
import type { Chunk } from './chunk';

const SUGGEST_PROMPT = `You write starter questions for a student who just uploaded a PDF to a Q&A assistant.
Return a JSON array of exactly 4 strings. Each is a question or request under 70 characters that this specific document can answer.
Mix them: 2 about specific facts or concepts in the document (use its real terms and names), 1 "Explain … in simple words" request, and 1 study task such as "Make 5 MCQs on …".
Do not ask for a summary. Output only the JSON array.`;

/** Spread a sample of the document's text over its whole length (start, middle, end). */
function sample(chunks: Chunk[], maxChars = 6000): string {
  const step = Math.max(1, Math.floor(chunks.length / 8));
  const picked = chunks.filter((_, i) => i % step === 0).slice(0, 8);
  return picked.map((c) => c.content).join('\n\n').slice(0, maxChars);
}

/** Document-specific question suggestions. Best effort: any failure just means no suggestions. */
export async function suggestQuestions(chunks: Chunk[], filename: string): Promise<string[]> {
  if (!chunks.length) return [];
  try {
    const raw = await getAI().complete({
      system: SUGGEST_PROMPT,
      prompt: `Document: ${filename}\n\nExcerpts:\n${sample(chunks)}`,
      maxTokens: 400,
      json: true,
    });
    const parsed: unknown = JSON.parse(raw.replace(/^```(json)?|```$/g, '').trim());
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q): q is string => typeof q === 'string')
      .map((q) => q.trim())
      .filter((q) => q.length > 5 && q.length <= 120)
      .slice(0, 4);
  } catch (err) {
    console.warn('[suggest] skipped:', (err as Error).message);
    return [];
  }
}
