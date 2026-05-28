export interface TextChunk {
  text: string;
  index: number;
}

export function chunkText(
  text: string,
  chunkSize: number = 650,
  overlapSize: number = 125
): TextChunk[] {
  const chunks: TextChunk[] = [];

  // Remove extra whitespace
  const cleanText = text.replace(/\s+/g, " ").trim();

  if (cleanText.length === 0) {
    return chunks;
  }

  const step = chunkSize - overlapSize;

  for (let i = 0; i < cleanText.length; i += step) {
    const end = Math.min(i + chunkSize, cleanText.length);
    const chunkText = cleanText.slice(i, end).trim();

    if (chunkText.length > 0) {
      chunks.push({
        text: chunkText,
        index: chunks.length,
      });
    }

    // Break if we've reached the end
    if (end === cleanText.length) {
      break;
    }
  }

  return chunks;
}

export function validateChunks(chunks: TextChunk[]): boolean {
  return chunks.length > 0 && chunks.every((chunk) => chunk.text.length > 0);
}
