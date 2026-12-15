import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

/** Route protection (Next.js 16 "proxy", formerly middleware). API routes check auth themselves. */
export async function proxy(request: NextRequest) {
  const loggedIn = !!(await verifySession(request.cookies.get(SESSION_COOKIE)?.value));
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/chat') && !loggedIn) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if ((pathname === '/login' || pathname === '/register') && loggedIn) {
    return NextResponse.redirect(new URL('/chat', request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ['/chat/:path*', '/login', '/register'] };
