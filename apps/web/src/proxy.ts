import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Everything except static files, the health check, and the sign-in routes,
  // which handle the session themselves.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|health$|auth/|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)',
  ],
};
