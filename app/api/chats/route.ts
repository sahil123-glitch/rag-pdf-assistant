import { z } from 'zod';
import { json, readJson, route } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';
import { ownedDocumentIds, setChatDocuments, type ChatRow } from '@/lib/chat';

export const GET = route(async () => {
  const user = await requireUser();
  const chats = await query<ChatRow>(
    'SELECT id, title, created_at, updated_at FROM chats WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100',
    [user.id],
  );
  return json({ chats });
});

const schema = z.object({ documentIds: z.array(z.string()).max(30).optional() });

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = schema.parse(req.headers.get('content-length') === '0' ? {} : await readJson(req));
  const chat = await queryOne<ChatRow>(
    'INSERT INTO chats (user_id) VALUES ($1) RETURNING id, title, created_at, updated_at',
    [user.id],
  );
  const docs = await ownedDocumentIds(user.id, body.documentIds ?? []);
  if (docs.length) await setChatDocuments(chat!.id, docs);
  return json({ chat: { ...chat, documentIds: docs } }, 201);
});
