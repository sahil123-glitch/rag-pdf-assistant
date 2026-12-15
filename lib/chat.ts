import { query, queryOne } from './db';
import { ApiError, assertUuid, isUuid } from './api';
import { LIMITS } from './env';
import type { User } from './auth';

export interface ChatRow {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

/** Load a chat only if it belongs to the user; otherwise 404 (never reveal other users' chats). */
export async function getOwnedChat(chatId: unknown, userId: string) {
  const id = assertUuid(chatId, 'Chat');
  const chat = await queryOne<ChatRow>('SELECT id, title, created_at, updated_at FROM chats WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!chat) throw new ApiError(404, 'Chat not found');
  return chat;
}

export async function chatDocumentIds(chatId: string) {
  const rows = await query<{ document_id: string }>('SELECT document_id FROM chat_documents WHERE chat_id = $1', [chatId]);
  return rows.map((r) => r.document_id);
}

/** Keep only document ids the user actually owns. */
export async function ownedDocumentIds(userId: string, ids: unknown[]) {
  const valid = ids.filter(isUuid);
  if (!valid.length) return [];
  const rows = await query<{ id: string }>('SELECT id FROM documents WHERE user_id = $1 AND id = ANY($2::uuid[])', [userId, valid]);
  return rows.map((r) => r.id);
}

export async function setChatDocuments(chatId: string, documentIds: string[]) {
  await query(
    `WITH removed AS (
       DELETE FROM chat_documents WHERE chat_id = $1 AND NOT (document_id = ANY($2::uuid[]))
     )
     INSERT INTO chat_documents (chat_id, document_id)
     SELECT $1, unnest($2::uuid[])
     ON CONFLICT DO NOTHING`,
    [chatId, documentIds],
  );
}

/** Daily quota, counted in the database so it works across stateless serverless instances. */
export async function assertQuestionQuota(user: User) {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM messages m JOIN chats c ON c.id = m.chat_id
     WHERE c.user_id = $1 AND m.role = 'user' AND m.created_at > now() - interval '24 hours'`,
    [user.id],
  );
  const limit = user.is_guest ? LIMITS.guestQuestionsPerDay : LIMITS.questionsPerDay;
  if ((row?.n ?? 0) >= limit) throw new ApiError(429, `Daily limit of ${limit} questions reached. Please come back tomorrow.`);
}

export async function assertUploadQuota(userId: string) {
  const row = await queryOne<{ today: number; total: number }>(
    `SELECT count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today, count(*)::int AS total
     FROM documents WHERE user_id = $1`,
    [userId],
  );
  if ((row?.total ?? 0) >= LIMITS.maxDocumentsPerUser) {
    throw new ApiError(429, `You can store up to ${LIMITS.maxDocumentsPerUser} PDFs. Delete some to upload more.`);
  }
  if ((row?.today ?? 0) >= LIMITS.uploadsPerDay) throw new ApiError(429, 'Daily upload limit reached. Please try again tomorrow.');
}
