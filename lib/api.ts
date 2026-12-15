import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler: CSRF origin check, consistent JSON errors, no leaked internals. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) return json({ error: err.message }, err.status);
      if (err instanceof ZodError) {
        const issue = err.issues[0];
        const field = issue?.path.join('.');
        return json({ error: field ? `${field}: ${issue.message}` : issue?.message ?? 'Invalid input' }, 400);
      }
      console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, err);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

/** State-changing requests from a browser must come from our own origin (defence in depth vs CSRF). */
function assertSameOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (new URL(origin).host !== host) throw new ApiError(403, 'Cross-origin request blocked');
}

export async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, 'Malformed JSON body');
  }
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function assertUuid(v: unknown, label = 'id'): string {
  if (!isUuid(v)) throw new ApiError(404, `${label} not found`);
  return v;
}
