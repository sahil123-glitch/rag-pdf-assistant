import { z } from 'zod';
import { ApiError, readJson, route } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';
import { LIMITS } from '@/lib/env';
import { assertQuestionQuota, chatDocumentIds, getOwnedChat } from '@/lib/chat';
import { AIError, getAI } from '@/lib/ai';
import { isBroadQuestion, retrieveForQuestion } from '@/lib/rag/retrieve';
import { REWRITE_PROMPT, SYSTEM_PROMPT, buildTurns, rewritePrompt, toSources } from '@/lib/rag/prompt';

export const runtime = 'nodejs';
export const maxDuration = 120;

const schema = z.object({ content: z.string().trim().min(1, 'Ask a question').max(LIMITS.maxQuestionLength) });

const NOT_FOUND = "I couldn't find anything about that in the selected documents. Try rephrasing, or attach a different PDF.";

/**
 * Ask a question about the chat's PDFs. Responds with a stream of newline-delimited JSON events:
 *   {"type":"sources","sources":[...]}   retrieved excerpts (sent first, so the UI can show them)
 *   {"type":"delta","text":"..."}         answer tokens as Gemini generates them
 *   {"type":"reset"}                      discard the partial answer; it is being regenerated
 *   {"type":"done","messageId":123}       answer saved
 *   {"type":"error","message":"..."}
 */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const chat = await getOwnedChat((await params).id, user.id);
  const { content: question } = schema.parse(await readJson(req));

  const documentIds = await chatDocumentIds(chat.id);
  if (!documentIds.length) throw new ApiError(400, 'Attach at least one PDF to this chat first.');
  await assertQuestionQuota(user);

  // Previous turns (before saving the new question) for follow-up understanding.
  const history = (
    await query<{ role: 'user' | 'assistant'; content: string }>(
      'SELECT role, content FROM messages WHERE chat_id = $1 ORDER BY id DESC LIMIT 6',
      [chat.id],
    )
  ).reverse();

  await query('INSERT INTO messages (chat_id, role, content) VALUES ($1, $2, $3)', [chat.id, 'user', question]);
  await query(
    `UPDATE chats SET updated_at = now(), title = CASE WHEN title = 'New chat' THEN $2 ELSE title END WHERE id = $1`,
    [chat.id, question.length > 60 ? `${question.slice(0, 57)}…` : question],
  );

  const ai = getAI();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          /* client disconnected; keep going so the answer is still saved */
        }
      };
      let answer = '';
      let sources: ReturnType<typeof toSources> = [];
      try {
        // 1. Follow-ups like "what about its limitations?" are rewritten into a standalone query.
        let searchQuery = question;
        if (history.length) {
          searchQuery = (await ai.complete({ system: REWRITE_PROMPT, prompt: rewritePrompt(history, question) }).catch(() => '')) || question;
        }

        // 2. Retrieve: whole-document tasks (summaries, notes, MCQs…) get coverage sampling plus
        //    the best matches; lookups get hybrid search.
        const broad = isBroadQuestion(question) || isBroadQuestion(searchQuery);
        const [queryEmbedding] = await ai.embed([searchQuery], 'query');
        const chunks = await retrieveForQuestion({ documentIds, queryText: searchQuery, queryEmbedding, broad });
        sources = toSources(chunks);
        send({ type: 'sources', sources });

        // 3. Generate, streaming tokens straight through to the browser.
        if (!sources.length) {
          answer = NOT_FOUND;
          send({ type: 'delta', text: answer });
        } else {
          const turns = buildTurns(history, question, sources);
          // If Gemini fails mid-answer (overload, cut-off stream), tell the browser to discard the
          // partial text and regenerate, rather than leaving a half answer.
          for (let attempt = 1; ; attempt++) {
            try {
              for await (const text of ai.streamChat({ system: SYSTEM_PROMPT, turns, signal: req.signal })) {
                answer += text;
                send({ type: 'delta', text });
              }
              break;
            } catch (err) {
              if (!(err instanceof AIError && err.retryable) || attempt >= 3 || req.signal.aborted) throw err;
              console.warn(`[chat] regenerating answer after: ${err.message}`);
              if (answer) send({ type: 'reset' });
              answer = '';
              await new Promise((r) => setTimeout(r, 2_000 * attempt));
            }
          }
        }
      } catch (err) {
        if (req.signal.aborted) {
          answer += answer ? '\n\n_(stopped)_' : '_(stopped)_';
        } else {
          console.error('[chat] answer failed', err);
          const message = err instanceof AIError ? err.message : 'Something went wrong while answering. Please try again.';
          send({ type: 'error', message });
          // Keep whatever was generated, but never save a cut-off answer as if it were complete.
          answer = answer ? `${answer}\n\n> ⚠️ ${message}` : `⚠️ ${message}`;
        }
      }

      // 4. Persist the answer with its sources so the conversation can be reopened later.
      try {
        const saved = await queryOne<{ id: number }>(
          'INSERT INTO messages (chat_id, role, content, sources) VALUES ($1, $2, $3, $4) RETURNING id',
          [chat.id, 'assistant', answer, JSON.stringify(sources)],
        );
        send({ type: 'done', messageId: saved?.id });
      } catch (err) {
        console.error('[chat] failed to save answer', err);
      }
      try {
        controller.close();
      } catch {
        /* client already gone */
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
});
