import { json, route } from '@/lib/api';
import { getCurrentUser, publicUser } from '@/lib/auth';

export const GET = route(async () => {
  const user = await getCurrentUser();
  return json({ user: user ? publicUser(user) : null });
});
