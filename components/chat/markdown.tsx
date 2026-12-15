'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Markdown answer where "[3]" citation markers become clickable chips. */
export function Answer({ text, onCite, streaming }: { text: string; onCite: (n: number) => void; streaming?: boolean }) {
  // Turn [3] (and [2][3]) into links to "#cite-3" so the renderer can swap them for buttons.
  const withLinks = text.replace(/\[(\d{1,2})\](?!\()/g, '[$1](#cite-$1)');
  return (
    <div className={`prose prose-sm prose-slate max-w-none prose-p:my-2 prose-ul:my-2 prose-li:my-0.5 prose-headings:mt-4 prose-headings:mb-2 prose-pre:bg-slate-900 ${streaming ? 'caret' : ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children }) {
            const m = href?.match(/^#cite-(\d+)$/);
            if (m) {
              return (
                <button type="button" className="cite" onClick={() => onCite(Number(m[1]))} title={`Show source ${m[1]}`}>
                  {m[1]}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            );
          },
        }}
      >
        {withLinks}
      </ReactMarkdown>
    </div>
  );
}
