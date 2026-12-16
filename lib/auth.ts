import { cookies } from 'next/headers';
import { env } from './env';
import { MAX_AGE_SECONDS, SESSION_COOKIE, signSession, verifySession } from './session';
import { queryOne } from './db';
import { ApiError } from './api';
export { SESSION_COOKIE };

export interface User {
  id: string;
  email: string | null;
  name: string;
  is_guest: boolean;
}


/** Session token lives in an httpOnly cookie: unreadable by JavaScript, so XSS can't steal it. */
export async function startSession(userId: string) {
  (await cookies()).set(SESSION_COOKIE, await signSession(userId), {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<User | null> {
  const userId = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const user = await queryOne<User>('SELECT id, email, name, is_guest FROM users WHERE id = $1', [userId]);
  // A valid token for a deleted account: drop the cookie so the user isn't stuck "logged in".
  // (Cookies can only be changed in route handlers / server actions; elsewhere just ignore.)
  if (!user) await endSession().catch(() => {});
  return user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'Please log in to continue');
  return user;
}

export const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, isGuest: u.is_guest });
