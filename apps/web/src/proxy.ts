import { randomUUID } from 'node:crypto';
import { REQUEST_ID_HEADER } from '@bookly/shared';
import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  // Always our own. The pages find it in their headers and pass it to the API.
  const requestId = randomUUID();
  request.headers.set(REQUEST_ID_HEADER, requestId);
  const response = await updateSession(request);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

export const config = {
  // Everything except static files, the health check, and the sign-in routes,
  // which handle the session themselves.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|health$|auth/|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)',
  ],
};
