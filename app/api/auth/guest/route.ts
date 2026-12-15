import { json, route } from '@/lib/api';
import { queryOne } from '@/lib/db';
import { publicUser, startSession, type User } from '@/lib/auth';

/** One-click demo account: no email or password, lower daily question quota. */
export const POST = route(async () => {
  const user = await queryOne<User>(
    `INSERT INTO users (name, is_guest) VALUES ('Guest', true) RETURNING id, email, name, is_guest`,
  );
  await startSession(user!.id);
  return json({ user: publicUser(user!) }, 201);
});
