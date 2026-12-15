import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { json, readJson, route, ApiError } from '@/lib/api';
import { queryOne } from '@/lib/db';
import { publicUser, startSession, type User } from '@/lib/auth';

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').max(128),
});

// Compared against when the email doesn't exist, so response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 12);

export const POST = route(async (req) => {
  const { email, password } = schema.parse(await readJson(req));
  const user = await queryOne<User & { password_hash: string | null }>(
    'SELECT id, email, name, is_guest, password_hash FROM users WHERE email = $1',
    [email],
  );
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new ApiError(401, 'Invalid email or password');
  await startSession(user.id);
  return json({ user: publicUser(user) });
});
