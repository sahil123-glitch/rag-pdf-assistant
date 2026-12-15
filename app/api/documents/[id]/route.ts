import { route, ApiError, assertUuid } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const id = assertUuid((await params).id, 'Document');
  // Ownership is part of the WHERE clause; chunks and chat links cascade.
  const rows = await query('DELETE FROM documents WHERE id = $1 AND user_id = $2 RETURNING id', [id, user.id]);
  if (!rows.length) throw new ApiError(404, 'Document not found');
  return new Response(null, { status: 204 });
});
