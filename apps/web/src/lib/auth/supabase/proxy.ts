import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { withNext } from '@/lib/auth/redirect';
import { getEnv } from '@/lib/server-env';

/** Keeps people signed in: renews an expired session and stores it again. */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { WEB_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = getEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items, headers) {
        // The page being rendered needs the new session, and so does the browser.
        for (const { name, value } of items) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
        // Stops a cache from storing one person's session for others.
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  // This call does the renewal. Do not put other code between it and the client.
  const { data } = await supabase.auth.getClaims();

  // Only a shortcut. The pages and the API check the login themselves.
  const { pathname, search } = request.nextUrl;
  if (!data && request.method === 'GET' && /^\/(app|onboarding)(\/|$)/.test(pathname)) {
    const login = NextResponse.redirect(new URL(withNext('/login', pathname + search), WEB_URL));
    // Without these, a session that ended would stay in the browser.
    for (const cookie of response.cookies.getAll()) login.cookies.set(cookie);
    login.headers.set('cache-control', 'private, no-store');
    return login;
  }

  // Return this exact response: another one would lose the new cookies.
  return response;
}
