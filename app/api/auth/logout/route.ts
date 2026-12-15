import { route } from '@/lib/api';
import { endSession } from '@/lib/auth';

export const POST = route(async () => {
  await endSession();
  return new Response(null, { status: 204 });
});
