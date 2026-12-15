import { describe, expect, it } from 'vitest';
import { chunkPages } from '@/lib/rag/chunk';

describe('chunkPages', () => {
  it('keeps page numbers and never crosses a page boundary', () => {
    const chunks = chunkPages(['Page one talks about apples. It is short.', 'Page two is about oranges.']);
    expect(chunks.map((c) => c.pageNumber)).toEqual([1, 2]);
    expect(chunks[1].content).toContain('oranges');
    expect(chunks.map((c) => c.index)).toEqual([0, 1]);
  });

  it('splits long pages near the target size with sentence overlap', () => {
    const sentences = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} explains an idea in detail.`);
    const chunks = chunkPages([sentences.join(' ')], { size: 300, overlap: 80 });
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(360);
    // The last sentence of a chunk is repeated at the start of the next one.
    const lastOfFirst = chunks[0].content.split('. ').at(-1)!;
    expect(chunks[1].content.startsWith(lastOfFirst.replace(/\.$/, ''))).toBe(true);
  });

  it('cleans whitespace, re-joins hyphenated words and skips empty pages', () => {
    const chunks = chunkPages(['', 'Retrieval aug-\nmented   generation\n\nworks well with citations.']);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].pageNumber).toBe(2);
    expect(chunks[0].content).toBe('Retrieval augmented generation works well with citations.');
  });

  it('hard-splits a giant sentence', () => {
    const chunks = chunkPages(['x'.repeat(2500)], { size: 1000, overlap: 0 });
    expect(chunks).toHaveLength(3);
  });
});
