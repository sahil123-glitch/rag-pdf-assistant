import { z } from 'zod';
import { json, readJson, route } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { getOwnedChat, ownedDocumentIds, setChatDocuments } from '@/lib/chat';

const schema = z.object({ documentIds: z.array(z.string()).max(30) });

/** Replace the set of PDFs this chat searches. */
export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const chat = await getOwnedChat((await params).id, user.id);
  const { documentIds } = schema.parse(await readJson(req));
  const owned = await ownedDocumentIds(user.id, documentIds);
  await setChatDocuments(chat.id, owned);
  return json({ documentIds: owned });
});
