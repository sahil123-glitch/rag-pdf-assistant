import { json, route, ApiError, isUuid } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { assertUploadQuota, getOwnedChat } from '@/lib/chat';
import { ingestPdf, listDocuments } from '@/lib/rag/ingest';

export const runtime = 'nodejs';
export const maxDuration = 60; // parsing + embedding a large PDF can take a while

export const GET = route(async () => {
  const user = await requireUser();
  return json({ documents: await listDocuments(user.id) });
});

// POST multipart/form-data: file=<pdf>, chatId=<optional chat to attach it to>
export const POST = route(async (req) => {
  const user = await requireUser();
  await assertUploadQuota(user.id);

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new ApiError(400, 'Choose a PDF file to upload');

  const chatId = form?.get('chatId');
  if (isUuid(chatId)) await getOwnedChat(chatId, user.id);

  const document = await ingestPdf({
    userId: user.id,
    filename: file.name,
    data: new Uint8Array(await file.arrayBuffer()),
    chatId: isUuid(chatId) ? chatId : undefined,
  });
  return json({ document }, 201);
});
