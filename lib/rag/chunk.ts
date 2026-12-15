export interface Chunk {
  index: number;
  pageNumber: number;
  content: string;
}

export interface ChunkOptions {
  /** Target size in characters (~250 tokens at 1000). */
  size?: number;
  /** Characters of trailing context repeated at the start of the next chunk. */
  overlap?: number;
}

const clean = (text: string) =>
  text
    .replace(/-\n(?=[a-z])/g, '') // re-join words hyphenated across lines
    .replace(/\s+/g, ' ')
    .trim();

/** Split into sentences; very long "sentences" (tables, code) are hard-split. */
function sentences(text: string, max: number): string[] {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\[])/);
  return parts.flatMap((s) => {
    if (s.length <= max) return [s];
    const out: string[] = [];
    for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max));
    return out;
  });
}

/**
 * Sentence-aware chunking with overlap. Chunks never cross a page boundary, so each one
 * can be cited with an exact page number. Overlap keeps a fact that straddles two chunks
 * retrievable from either side.
 */
export function chunkPages(pages: string[], { size = 1000, overlap = 200 }: ChunkOptions = {}): Chunk[] {
  const chunks: Chunk[] = [];

  pages.forEach((raw, i) => {
    const pageNumber = i + 1;
    const text = clean(raw);
    if (!text) return;

    let current: string[] = [];
    let length = 0;

    const flush = () => {
      const content = current.join(' ').trim();
      if (content.length >= 20) chunks.push({ index: chunks.length, pageNumber, content });
    };

    for (const sentence of sentences(text, size)) {
      if (length + sentence.length > size && current.length) {
        flush();
        // Start the next chunk with the last sentences of this one (up to `overlap` chars).
        const carried: string[] = [];
        let carriedLen = 0;
        for (let j = current.length - 1; j >= 0 && carriedLen + current[j].length <= overlap; j--) {
          carried.unshift(current[j]);
          carriedLen += current[j].length + 1;
        }
        current = carried;
        length = carriedLen;
      }
      current.push(sentence);
      length += sentence.length + 1;
    }
    flush();
  });

  return chunks;
}
