import { randomUUID } from 'node:crypto';
import { REQUEST_ID_HEADER } from '@bookly/shared';
import type { NextRequest } from 'next/server';
import { contentSecurityPolicy, isPaymentPath } from '@/lib/security-headers';
import { getEnv } from '@/lib/server-env';
import { updateSession } from '@/lib/auth/supabase/proxy';

export async function proxy(request: NextRequest) {
  // Always our own. The pages find it in their headers and pass it to the API.
  const requestId = randomUUID();
  request.headers.set(REQUEST_ID_HEADER, requestId);

  const { WEB_URL, FILES_URL, REALTIME_URL } = getEnv();
  const policy = contentSecurityPolicy({
    nonce: randomUUID(),
    https: WEB_URL.startsWith('https:'),
    development: process.env.NODE_ENV === 'development',
    filesUrl: FILES_URL,
    realtimeUrl: REALTIME_URL,
    isPaymentPage: isPaymentPath(request.nextUrl.pathname),
  });
  // Next.js reads the nonce from here and adds it to its scripts.
  request.headers.set('content-security-policy', policy);

  const response = await updateSession(request);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  // Everything except static files, the health check, and the sign-in routes,
  // which handle the session themselves. /auth/confirm is a page like the others.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|health$|auth/(?:callback|google|signout)$|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)',
  ],
};
