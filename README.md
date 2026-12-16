# PDF Assistant: RAG over your PDFs with PostgreSQL + pgvector

Upload PDFs and ask questions in plain language. Answers are **grounded only in your documents**, stream in real time,
and every claim is **cited to the exact file and page**. Click a citation to see the passage it came from.

**Live:** https://rag-pdf-assistant-omega.vercel.app. Click **Try it as a guest**; no sign-up needed.

## Features

- **Upload pipeline**: PDF validation (magic bytes, size, page limits) → per-page text extraction → sentence-aware chunking with overlap → Gemini embeddings → bulk insert into Postgres in one transaction
- **Hybrid retrieval in PostgreSQL**: pgvector cosine similarity combined with Postgres full-text search, merged with **Reciprocal Rank Fusion**
- **Grounded answers with citations**: inline `[1]` chips, source list with page numbers, a side panel showing the exact excerpt
- **Streaming**: answer tokens stream from Gemini to the browser as newline-delimited JSON; you can stop generation at any time
- **Conversational**: follow-up questions are rewritten into standalone search queries using chat history
- **Summaries**: "summarise / key points" questions sample chunks evenly across the whole document instead of using top-k
- **Multi-PDF chats**: choose which PDFs each chat searches; documents are reusable across chats
- **Accounts**: email/password or one-click guest; chats and PDFs are private to each user
- **Responsive UI**: drag-and-drop upload with progress, chat history sidebar, mobile drawer

## Tech stack

| Layer | Tech |
|---|---|
| App | Next.js 16 (App Router, Route Handlers), React 19, TypeScript, Tailwind CSS |
| Database | PostgreSQL + **pgvector** (Neon in production), `node-postgres` connection pool |
| AI | Google Gemini API: `gemini-embedding-001` (768-dim) for embeddings, Gemini Flash for answers |
| PDF parsing | `unpdf` (serverless build of PDF.js) |
| Auth | bcrypt password hashing, JWT (`jose`) in an httpOnly cookie, route protection in `proxy.ts` |
| Testing | Vitest against a real Postgres + pgvector (PGlite, in memory), Playwright E2E, GitHub Actions CI |

## Architecture

```
Browser ──upload (multipart)──► POST /api/documents
                                  │ validate %PDF- magic bytes, size, quota
                                  │ unpdf: text per page
                                  │ chunk (≈1000 chars, 200 overlap, never crosses a page)
                                  │ Gemini batchEmbedContents (RETRIEVAL_DOCUMENT, 768 dims)
                                  ▼
                        PostgreSQL: documents, chunks(embedding vector(768), tsv tsvector)

Browser ──question──► POST /api/chats/:id/messages   (streams NDJSON back)
                        │ 1. rewrite follow-up → standalone query (uses last 6 messages)
                        │ 2. embed query (RETRIEVAL_QUERY)
                        │ 3. hybrid search in SQL ─ semantic: ORDER BY embedding <=> $query
                        │                          ─ keyword:  tsv @@ websearch_to_tsquery
                        │                          ─ fuse:     Σ 1/(60 + rank)
                        │ 4. send {"type":"sources"} immediately
                        │ 5. Gemini streamGenerateContent → {"type":"delta"} …
                        ▼ 6. save answer + sources → {"type":"done"}
```

### Database schema (`db/schema.sql`)

`users` · `documents` · `chunks (document_id, chunk_index, page_number, content, embedding vector(768), tsv tsvector GENERATED)` ·
`chats` · `chat_documents` (many-to-many) · `messages (role, content, sources jsonb)`.
Indexes: GIN on `tsv`, HNSW (`vector_cosine_ops`) on `embedding`, B-tree on `(document_id, chunk_index)`.
Deleting a document cascades to its chunks and chat links.

## Design decisions

1. **Why Postgres for vectors?** The relational data (users, chats, ownership) and the vectors live in one database. Ownership filtering, joins, transactions and cascading deletes are plain SQL, and there's no second datastore to keep in sync.
2. **Hybrid search + RRF.** Embeddings understand paraphrases but blur exact tokens like `ZX-9931`, error codes or names. Full-text search is the opposite. RRF merges the two *rankings* (`1/(60+rank)`), so their very different score scales never need calibrating. One test asserts that an exact invoice number is found.
3. **Page-aware chunking.** Chunks never span two pages, so each citation points to an exact page. Sentence boundaries plus about 200 characters of overlap keep facts from being cut in half.
4. **Asymmetric embeddings.** Documents use `RETRIEVAL_DOCUMENT` and questions use `RETRIEVAL_QUERY`. Vectors are truncated to 768 dimensions and re-normalised, which keeps storage small and cosine distance correct.
5. **No external calls inside a transaction.** Embeddings are generated *before* `BEGIN`. The transaction only covers the inserts (bulk `unnest()`, 200 rows per statement), so a slow API never holds a connection or locks.
6. **Grounding.** The system prompt allows only the numbered excerpts, requires `[n]` citations and requires the model to say "the documents don't cover this" rather than guess. Temperature is 0.2.
7. **Security.** Every query is scoped to the current user. Other users' chats and documents return **404**, not 403 (no IDOR or existence leaks). Passwords are hashed with bcrypt (cost 12), and login runs a dummy hash for unknown emails so timing doesn't reveal which accounts exist. The session is an httpOnly, SameSite=Lax JWT cookie, and mutating requests are also checked for a same-origin `Origin` header. Inputs are validated with zod, uploads are checked by magic bytes rather than trusting the extension, and answers are rendered without raw HTML (no XSS from model output).
8. **Quotas in the database.** Daily question and upload limits are `count(*)` queries, so they hold across stateless serverless instances and protect the Gemini free tier.
9. **Serverless-friendly.** There is a small pool per instance (`max: 3` on Vercel), which should be used with Neon's pooled connection string. Migrations run idempotently before every `next build`.

### Scaling notes

- At small scale, Postgres filters chunks by `document_id` (B-tree) and computes exact distances, which gives 100% recall. For large corpora, the HNSW index takes over. With pgvector ≥ 0.8, enable `hnsw.iterative_scan` so filtered ANN queries still return enough rows.
- Large PDFs: move ingestion to a background job (a queue plus worker) and upload directly to object storage to get past the 4.5 MB serverless body limit.
- Possible quality upgrades: a cross-encoder reranker, citation verification, and OCR for scanned PDFs.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY for real answers
npm run dev                  # starts an embedded Postgres+pgvector on :5433, migrates, runs Next.js on :3000
```

No Postgres install is needed: `npm run dev` runs [PGlite](https://pglite.dev) (Postgres compiled to WebAssembly) with pgvector,
stored in `./.pglite`. Without `GEMINI_API_KEY` the app runs in **offline demo mode**, with deterministic fake embeddings and answers that quote the top passage.

```bash
npm test          # Vitest: chunker + hybrid search/ownership tests on real Postgres + pgvector
npm run typecheck
```

## Deploy (Vercel + Neon, both free)

1. **Database**: in Vercel go to *Storage → Create → Neon (Postgres)* and connect it to the project. This sets `DATABASE_URL`. Neon supports pgvector, and the migration enables it automatically.
2. **Environment variables** (Project → Settings → Environment Variables):
   - `AUTH_SECRET`: generate one with `openssl rand -base64 32`
   - `GEMINI_API_KEY`: from https://aistudio.google.com/apikey
   - optional: `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL`
3. Redeploy. `npm run build` runs `scripts/migrate.mjs` (creates tables and indexes), then `next build`.
