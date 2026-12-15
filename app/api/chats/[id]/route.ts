import { z } from 'zod';
import { json, readJson, route } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { chatDocumentIds, getOwnedChat } from '@/lib/chat';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const chat = await getOwnedChat((await params).id, user.id);
  const [messages, documentIds] = await Promise.all([
    query('SELECT id, role, content, sources, created_at FROM messages WHERE chat_id = $1 ORDER BY id', [chat.id]),
    chatDocumentIds(chat.id),
  ]);
  return json({ chat: { ...chat, documentIds }, messages });
});

const patchSchema = z.object({ title: z.string().trim().min(1).max(100) });

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const chat = await getOwnedChat((await params).id, user.id);
  const { title } = patchSchema.parse(await readJson(req));
  await query('UPDATE chats SET title = $1 WHERE id = $2', [title, chat.id]);
  return json({ chat: { ...chat, title } });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const chat = await getOwnedChat((await params).id, user.id);
  await query('DELETE FROM chats WHERE id = $1', [chat.id]);
  return new Response(null, { status: 204 });
});
