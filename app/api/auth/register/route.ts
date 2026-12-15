import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { json, readJson, route, ApiError } from '@/lib/api';
import { queryOne } from '@/lib/db';
import { publicUser, startSession, type User } from '@/lib/auth';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const POST = route(async (req) => {
  const { name, email, password } = schema.parse(await readJson(req));
  const hash = await bcrypt.hash(password, 12);
  // ON CONFLICT avoids a check-then-insert race between two simultaneous sign-ups.
  const user = await queryOne<User>(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, name, is_guest`,
    [name, email, hash],
  );
  if (!user) throw new ApiError(409, 'An account with this email already exists');
  await startSession(user.id);
  return json({ user: publicUser(user) }, 201);
});
