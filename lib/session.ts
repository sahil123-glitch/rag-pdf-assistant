import { SignJWT, jwtVerify } from 'jose';
import { env } from './env';

// Kept free of database imports so the edge-friendly proxy (middleware) can use it.
export const SESSION_COOKIE = 'session';
export const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const key = () => new TextEncoder().encode(env.authSecret);

export async function signSession(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(key());
}

/** Returns the user id, or null for a missing / tampered / expired token. */
export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

