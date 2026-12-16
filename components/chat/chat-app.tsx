'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle, ArrowUp, Check, Copy, FileText, Files, Loader2, LogOut, Menu, MessageSquarePlus,
  Paperclip, Square, Trash2, UploadCloud, X,
} from 'lucide-react';
import { Logo } from '../logo';
import { Answer } from './markdown';
import { api, formatBytes, streamAnswer, timeAgo, uploadPdf } from './client';
import type { ChatSummary, Doc, Me, Message, Source } from './types';

const GENERIC_SUGGESTIONS = ['Summarize this document', 'What are the key points?', 'Make 5 MCQs from this PDF', 'List the important definitions'];

/** One summary chip, then questions written for the attached PDFs, topped up with generic ones. */
function suggestionsFor(attached: Doc[]): string[] {
  const specific = attached.flatMap((d) => d.suggestions ?? []);
  return [...new Set([GENERIC_SUGGESTIONS[0], ...specific, ...GENERIC_SUGGESTIONS.slice(1)])].slice(0, 4);
}

type Upload = { name: string; progress: number; stage: 'uploading' | 'processing' };

export default function ChatApp() {
  const router = useRouter();
  const params = useSearchParams();
  const chatId = params.get('c');

  const [me, setMe] = useState<Me | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [chatDocIds, setChatDocIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [error, setError] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const skipNextLoad = useRef<string | null>(null);

  const refreshChats = useCallback(() => api<{ chats: ChatSummary[] }>('/api/chats').then((d) => setChats(d.chats)), []);
  const refreshDocs = useCallback(() => api<{ documents: Doc[] }>('/api/documents').then((d) => setDocs(d.documents)), []);

  useEffect(() => {
    api<{ user: Me | null }>('/api/auth/me').then((d) => setMe(d.user));
    refreshChats().catch(() => {});
    refreshDocs().catch(() => {});
  }, [refreshChats, refreshDocs]);

  // Load the selected chat whenever ?c= changes.
  useEffect(() => {
    if (chatId && skipNextLoad.current === chatId) {
      skipNextLoad.current = null; // we just created this chat locally; keep the in-flight answer
      return;
    }
    abortRef.current?.abort();
    setSource(null);
    setError('');
    if (!chatId) {
      setMessages([]);
      setChatDocIds([]);
      return;
    }
    setLoadingChat(true);
    api<{ chat: { documentIds: string[] }; messages: Message[] }>(`/api/chats/${chatId}`)
      .then((d) => {
        setMessages(d.messages);
        setChatDocIds(d.chat.documentIds);
      })
      .catch((e) => {
        setError(e.message);
        router.replace('/chat');
      })
      .finally(() => setLoadingChat(false));
  }, [chatId, router]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const goto = (id: string | null) => {
    setSidebarOpen(false);
    router.push(id ? `/chat?c=${id}` : '/chat');
  };

  /** Create a chat on demand (first upload or first question). */
  async function ensureChat(documentIds: string[] = chatDocIds) {
    if (chatId) return chatId;
    const { chat } = await api<{ chat: { id: string } }>('/api/chats', { method: 'POST', json: { documentIds } });
    skipNextLoad.current = chat.id;
    router.replace(`/chat?c=${chat.id}`);
    refreshChats();
    return chat.id;
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!list.length) return setError('Please choose a PDF file.');
    setError('');
    try {
      const id = await ensureChat();
      for (const file of list) {
        if (file.size > 4 * 1024 * 1024) {
          setError(`${file.name} is larger than 4 MB.`);
          continue;
        }
        setUpload({ name: file.name, progress: 0, stage: 'uploading' });
        const doc = await uploadPdf(file, id, (p) => setUpload({ name: file.name, progress: p, stage: p >= 100 ? 'processing' : 'uploading' }));
        setDocs((d) => [doc, ...d]);
        setChatDocIds((ids) => [...new Set([...ids, doc.id])]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpload(null);
    }
  }

  async function toggleDoc(docId: string) {
    const next = chatDocIds.includes(docId) ? chatDocIds.filter((d) => d !== docId) : [...chatDocIds, docId];
    setChatDocIds(next);
    try {
      if (chatId) await api(`/api/chats/${chatId}/documents`, { method: 'PUT', json: { documentIds: next } });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function deleteDoc(doc: Doc) {
    if (!confirm(`Delete "${doc.filename}"? It will be removed from all chats.`)) return;
    await api(`/api/documents/${doc.id}`, { method: 'DELETE' }).catch((e) => setError(e.message));
    setDocs((d) => d.filter((x) => x.id !== doc.id));
    setChatDocIds((ids) => ids.filter((x) => x !== doc.id));
  }

  async function deleteChat(chat: ChatSummary) {
    if (!confirm(`Delete chat "${chat.title}"?`)) return;
    await api(`/api/chats/${chat.id}`, { method: 'DELETE' }).catch((e) => setError(e.message));
    setChats((c) => c.filter((x) => x.id !== chat.id));
    if (chat.id === chatId) goto(null);
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || streaming) return;
    if (!chatDocIds.length) return setError('Upload or select a PDF first.');
    setError('');
    setInput('');

    const assistantId = `a-${Date.now()}`;
    setMessages((m) => [
      ...m,
      { id: `u-${Date.now()}`, role: 'user', content: q, sources: [] },
      { id: assistantId, role: 'assistant', content: '', sources: [], pending: true },
    ]);
    const patch = (fn: (msg: Message) => Message) => setMessages((m) => m.map((x) => (x.id === assistantId ? fn(x) : x)));

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    try {
      const id = await ensureChat();
      await streamAnswer(
        id,
        q,
        (e) => {
          if (e.type === 'sources') patch((x) => ({ ...x, sources: e.sources }));
          else if (e.type === 'delta') patch((x) => ({ ...x, content: x.content + e.text }));
          else if (e.type === 'reset') patch((x) => ({ ...x, content: '' }));
          else if (e.type === 'error') patch((x) => withError(x, e.message));
        },
        controller.signal,
      );
    } catch (e) {
      if ((e as Error).name !== 'AbortError') patch((x) => withError(x, (e as Error).message));
    } finally {
      patch((x) => ({ ...x, pending: false }));
      setStreaming(false);
      abortRef.current = null;
      refreshChats();
    }
  }

  /** A failed answer with no text shows as an error box; a partial one keeps its text plus a warning. */
  function withError(msg: Message, message: string): Message {
    return msg.content ? { ...msg, content: `${msg.content}\n\n> ⚠️ ${message}` } : { ...msg, error: true, content: message };
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  const attached = docs.filter((d) => chatDocIds.includes(d.id));
  const empty = !loadingChat && messages.length === 0;

  return (
    <div
      className="flex h-dvh overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => e.target.files && handleFiles(e.target.files).then(() => (e.target.value = ''))} />

      {/* ---------- Sidebar ---------- */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-slate-900/30 md:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform md:static md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <Logo className="text-lg" />
          <button className="btn-ghost p-2 md:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-3">
          <button className="btn-primary w-full" onClick={() => goto(null)}>
            <MessageSquarePlus className="size-4" /> New chat
          </button>
        </div>

        <nav className="mt-4 min-h-0 flex-1 overflow-y-auto px-3">
          <p className="px-2 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">Chats</p>
          {chats.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">No chats yet</p>}
          {chats.map((c) => (
            <div key={c.id} className={`group flex items-center rounded-lg ${c.id === chatId ? 'bg-brand-50' : 'hover:bg-slate-100'}`}>
              <button onClick={() => goto(c.id)} className="min-w-0 flex-1 px-2 py-2 text-left">
                <p className={`truncate text-sm ${c.id === chatId ? 'font-semibold text-brand-700' : 'text-slate-700'}`}>{c.title}</p>
                <p className="text-[11px] text-slate-400">{timeAgo(c.updated_at)}</p>
              </button>
              <button onClick={() => deleteChat(c)} className="mr-1 rounded p-1.5 text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-white hover:text-rose-600" aria-label="Delete chat">
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}

          <p className="mt-6 flex items-center justify-between px-2 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Your PDFs
            <button onClick={() => fileRef.current?.click()} className="rounded p-1 text-slate-500 normal-case hover:bg-slate-100" title="Upload PDF">
              <UploadCloud className="size-4" />
            </button>
          </p>
          {docs.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">No PDFs uploaded</p>}
          {docs.map((d) => (
            <div key={d.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100">
              <FileText className={`size-4 shrink-0 ${chatDocIds.includes(d.id) ? 'text-brand-600' : 'text-slate-400'}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-700" title={d.filename}>{d.filename}</p>
                <p className="text-[11px] text-slate-400">
                  {d.page_count} pages · {formatBytes(d.size_bytes)}
                </p>
              </div>
              <button onClick={() => deleteDoc(d)} className="rounded p-1.5 text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-white hover:text-rose-600" aria-label="Delete PDF">
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <div className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-xs font-bold text-white">
              {(me?.name ?? '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{me?.name ?? '…'}</p>
              <p className="truncate text-[11px] text-slate-400">{me?.isGuest ? 'Guest session' : me?.email}</p>
            </div>
            <button onClick={logout} className="btn-ghost p-2" title="Log out" aria-label="Log out">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ---------- Main ---------- */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 md:px-5">
          <button className="btn-ghost p-2 md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{chats.find((c) => c.id === chatId)?.title ?? 'New chat'}</h1>
          <div className="relative">
            <button className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setPickerOpen((o) => !o)}>
              <Files className="size-4" /> {attached.length ? `${attached.length} PDF${attached.length > 1 ? 's' : ''}` : 'Select PDFs'}
            </button>
            {pickerOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setPickerOpen(false)} />
                <div className="card absolute right-0 z-20 mt-2 w-80 p-2 shadow-xl">
                  <p className="px-2 py-1.5 text-xs font-semibold text-slate-500">Search these PDFs in this chat</p>
                  <div className="max-h-72 overflow-y-auto">
                    {docs.map((d) => (
                      <label key={d.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-slate-50">
                        <input type="checkbox" className="size-4 accent-brand-600" checked={chatDocIds.includes(d.id)} onChange={() => toggleDoc(d.id)} />
                        <span className="min-w-0 flex-1 truncate text-sm">{d.filename}</span>
                        <span className="text-[11px] text-slate-400">{d.page_count}p</span>
                      </label>
                    ))}
                    {!docs.length && <p className="px-2 py-3 text-sm text-slate-400">No PDFs yet.</p>}
                  </div>
                  <button className="btn-ghost mt-1 w-full text-xs" onClick={() => { setPickerOpen(false); fileRef.current?.click(); }}>
                    <UploadCloud className="size-4" /> Upload new PDF
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
            {loadingChat && (
              <div className="flex justify-center py-20 text-slate-400">
                <Loader2 className="size-6 animate-spin" />
              </div>
            )}

            {empty && (
              <div className="py-6 md:py-12">
                <div className="text-center">
                  <h2 className="text-2xl font-bold tracking-tight">{attached.length ? 'Ask anything about your PDFs' : 'Start by adding a PDF'}</h2>
                  <p className="mt-2 text-sm text-slate-500">Answers are grounded in your documents and cite the exact page.</p>
                </div>

                {attached.length > 0 ? (
                  <>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {attached.map((d) => (
                        <span key={d.id} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs text-slate-600 ring-1 ring-slate-200">
                          <FileText className="size-3.5 text-brand-600" /> {d.filename}
                        </span>
                      ))}
                    </div>
                    <div className="mx-auto mt-8 grid max-w-xl gap-2 sm:grid-cols-2">
                      {suggestionsFor(attached).map((s) => (
                        <button key={s} onClick={() => ask(s)} className="card px-4 py-3 text-left text-sm text-slate-700 transition hover:border-brand-300 hover:bg-brand-50">
                          {s}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={!!upload}
                    className="mx-auto mt-8 flex w-full max-w-xl flex-col items-center rounded-3xl border-2 border-dashed border-slate-300 bg-white px-6 py-14 text-center transition hover:border-brand-400 hover:bg-brand-50/40"
                  >
                    <span className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600">
                      <UploadCloud className="size-7" />
                    </span>
                    <span className="mt-4 font-semibold">Drop a PDF here or click to upload</span>
                    <span className="mt-1 text-xs text-slate-400">Text-based PDFs up to 4 MB{docs.length ? ', or pick an existing one from “Select PDFs”' : ''}</span>
                  </button>
                )}
              </div>
            )}

            <div className="space-y-6">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-sm whitespace-pre-wrap text-white shadow-sm">{m.content}</div>
                  </div>
                ) : (
                  <AssistantMessage key={m.id} message={m} onSource={setSource} />
                ),
              )}
            </div>
          </div>
        </div>

        {/* ---------- Composer ---------- */}
        <div className="border-t border-slate-200 bg-white px-3 pt-3 pb-4 md:px-6">
          <div className="mx-auto max-w-3xl">
            {upload && (
              <div className="mb-2 flex items-center gap-3 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-700">
                <Loader2 className="size-4 animate-spin" />
                <span className="min-w-0 flex-1 truncate">
                  {upload.stage === 'uploading' ? `Uploading ${upload.name}… ${upload.progress}%` : `Reading, chunking and embedding ${upload.name}…`}
                </span>
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-brand-100">
                  <div className={`h-full bg-brand-600 transition-all ${upload.stage === 'processing' ? 'animate-pulse' : ''}`} style={{ width: `${upload.stage === 'processing' ? 100 : upload.progress}%` }} />
                </div>
              </div>
            )}
            {error && (
              <div className="mb-2 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">
                <AlertCircle className="size-4 shrink-0" /> <span className="flex-1">{error}</span>
                <button onClick={() => setError('')} aria-label="Dismiss"><X className="size-3.5" /></button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
              className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100"
            >
              <button type="button" onClick={() => fileRef.current?.click()} disabled={!!upload} className="btn-ghost p-2.5" title="Attach PDF" aria-label="Attach PDF">
                <Paperclip className="size-5" />
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder={attached.length ? 'Ask a question about your PDFs…' : 'Upload a PDF to start asking questions'}
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2.5 text-sm outline-none placeholder:text-slate-400"
              />
              {streaming ? (
                <button type="button" onClick={() => abortRef.current?.abort()} className="btn bg-slate-900 p-2.5 text-white hover:bg-slate-700" title="Stop" aria-label="Stop generating">
                  <Square className="size-4 fill-current" />
                </button>
              ) : (
                <button disabled={!input.trim() || !attached.length} className="btn-primary p-2.5" aria-label="Send">
                  <ArrowUp className="size-5" />
                </button>
              )}
            </form>
            <p className="mt-2 text-center text-[11px] text-slate-400">Answers come only from your selected PDFs. Always check the cited pages.</p>
          </div>
        </div>
      </main>

      {/* ---------- Source panel ---------- */}
      {source && (
        <>
          <div className="fixed inset-0 z-40 bg-slate-900/20 lg:hidden" onClick={() => setSource(null)} />
          <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl lg:static lg:z-auto lg:w-96 lg:shadow-none">
            <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
              <span className="cite mt-0.5 h-6 min-w-6 text-xs">{source.n}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold" title={source.filename}>{source.filename}</p>
                <p className="text-xs text-slate-500">Page {source.page}</p>
              </div>
              <button onClick={() => setSource(null)} className="btn-ghost p-1.5" aria-label="Close source">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <p className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">Excerpt used for the answer</p>
              <blockquote className="rounded-xl border-l-4 border-brand-400 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">{source.text}</blockquote>
            </div>
          </aside>
        </>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-brand-600/10 backdrop-blur-[2px]">
          <div className="card flex flex-col items-center px-10 py-8 text-brand-700 shadow-2xl">
            <UploadCloud className="size-10" />
            <p className="mt-2 font-semibold">Drop PDFs to add them to this chat</p>
          </div>
        </div>
      )}
    </div>
  );
}

function AssistantMessage({ message, onSource }: { message: Message; onSource: (s: Source) => void }) {
  const [copied, setCopied] = useState(false);
  const sources = message.sources ?? [];
  const cite = (n: number) => {
    const s = sources.find((x) => x.n === n);
    if (s) onSource(s);
  };
  const cited = new Set([...message.content.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  const shown = sources.filter((s) => cited.has(s.n));

  return (
    <div className="flex gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1">
        {message.pending && !message.content ? (
          <div className="flex items-center gap-2 py-1.5 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> {sources.length ? `Reading ${sources.length} relevant passages…` : 'Searching your documents…'}
          </div>
        ) : message.error ? (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {message.content}
          </div>
        ) : (
          <Answer text={message.content} onCite={cite} streaming={message.pending} />
        )}

        {!message.pending && shown.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {shown.map((s) => (
              <button
                key={s.n}
                onClick={() => onSource(s)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200 transition hover:ring-brand-300"
              >
                <span className="font-semibold text-brand-700">{s.n}</span>
                <span className="max-w-48 truncate">{s.filename}</span>
                <span className="text-slate-400">p.{s.page}</span>
              </button>
            ))}
          </div>
        )}

        {!message.pending && !message.error && message.content && (
          <button
            onClick={() => {
              navigator.clipboard.writeText(message.content.replace(/\[(\d{1,2})\]/g, ''));
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
    </div>
  );
}
