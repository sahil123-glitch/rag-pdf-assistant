import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Database, FileSearch, MessagesSquare, Quote, Upload, Zap } from 'lucide-react';
import { Logo } from '@/components/logo';
import { GuestButton } from '@/components/guest-button';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const FEATURES = [
  { icon: Quote, title: 'Answers with citations', text: 'Every claim links to the exact PDF and page it came from, so you can verify it in one click.' },
  { icon: FileSearch, title: 'Hybrid search', text: 'Semantic vector search (pgvector) plus Postgres full-text search, fused with Reciprocal Rank Fusion.' },
  { icon: MessagesSquare, title: 'Real conversations', text: 'Ask follow-ups like “what about its limitations?”; questions are rewritten using chat history.' },
  { icon: BookOpenCheck, title: 'Multi-PDF chats', text: 'Attach several documents to one chat and compare them, or summarise a whole file.' },
  { icon: Zap, title: 'Streaming responses', text: 'Answers stream token by token from Gemini while sources appear instantly.' },
  { icon: Database, title: 'Private by design', text: 'Every query is scoped to your own documents; sessions use httpOnly cookies.' },
];

export default async function Home() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <div className="min-h-dvh bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo className="text-xl" />
        <nav className="flex items-center gap-2">
          {user ? (
            <Link href="/chat" className="btn-primary">Open app <ArrowRight className="size-4" /></Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">Log in</Link>
              <Link href="/register" className="btn-primary">Sign up</Link>
            </>
          )}
        </nav>
      </header>

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-48 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-brand-200 via-violet-100 to-sky-100 opacity-70 blur-3xl" />
        <div className="relative mx-auto max-w-4xl px-6 pt-16 pb-20 text-center md:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200">
            Retrieval-Augmented Generation · PostgreSQL + pgvector · Gemini
          </span>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight md:text-6xl">
            Chat with your PDFs.
            <br />
            <span className="bg-gradient-to-r from-brand-600 to-violet-500 bg-clip-text text-transparent">Get answers you can verify.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600">
            Upload lecture notes, research papers or reports and ask questions in plain language. Answers are grounded in your documents and cite the exact page.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            {user ? (
              <Link href="/chat" className="btn-primary px-6 py-3 text-base">Go to my chats <ArrowRight className="size-4" /></Link>
            ) : (
              <>
                <Link href="/register" className="btn-primary px-6 py-3 text-base">Get started free <ArrowRight className="size-4" /></Link>
                <GuestButton className="btn-secondary px-6 py-3 text-base" />
              </>
            )}
          </div>
        </div>

        <div className="relative mx-auto mb-20 max-w-3xl px-6">
          <div className="card overflow-hidden shadow-xl">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
              <Upload className="size-3.5" /> research-paper.pdf · 14 pages
            </div>
            <div className="space-y-4 p-6 text-sm">
              <div className="ml-auto w-fit max-w-md rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-white">What dataset did the authors use, and how big was it?</div>
              <div className="max-w-xl rounded-2xl rounded-bl-md bg-slate-50 px-4 py-3 text-slate-700 ring-1 ring-slate-200">
                The authors trained on the <b>OpenWebText</b> corpus <span className="cite">1</span>, about <b>38 GB</b> of text after deduplication <span className="cite">2</span>.
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">1 · research-paper.pdf · p.4</span>
                  <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">2 · research-paper.pdf · p.5</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">How it works</h2>
          <ol className="mx-auto mt-10 grid max-w-4xl gap-4 text-sm md:grid-cols-4">
            {['Upload a PDF', 'Text is split into chunks and embedded', 'Your question retrieves the best chunks', 'Gemini answers using only those chunks'].map((s, i) => (
              <li key={s} className="card p-5">
                <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                <p className="mt-3 font-medium text-slate-700">{s}</p>
              </li>
            ))}
          </ol>
          <div className="mt-16 grid gap-8 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="size-7 text-brand-600" />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="py-8 text-center text-sm text-slate-500">
        Built with Next.js, TypeScript, PostgreSQL + pgvector and the Gemini API.
      </footer>
    </div>
  );
}
