import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { START_PAGE, withNext } from '@/lib/auth/redirect';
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

  const { pathname, search } = request.nextUrl;

  // A login token stays valid for up to an hour after its account was deleted.
  // Without businesses, such a person ends up on these pages, where nothing can
  // work. Only here, because it asks Supabase Auth on every request.
  let isGone = false;
  if (data && /^\/(onboarding|invite)(\/|$)/.test(pathname)) {
    const { error } = await supabase.auth.getUser();
    // Other errors, such as Auth being down, must not sign anyone out.
    isGone = error?.code === 'user_not_found' || isAuthSessionMissingError(error);
    if (isGone) await supabase.auth.signOut({ scope: 'local' });
  }

  // Only a shortcut. The pages and the API check the login themselves.
  const isSignedIn = data && !isGone;
  if (
    !isSignedIn &&
    request.method === 'GET' &&
    /^\/(app|onboarding|preview)(\/|$)/.test(pathname)
  ) {
    // Whoever signs in after a deleted account may already have a business.
    const next = isGone ? START_PAGE : pathname + search;
    const login = NextResponse.redirect(new URL(withNext('/login', next), WEB_URL));
    // Without these, a session that ended would stay in the browser.
    for (const cookie of response.cookies.getAll()) login.cookies.set(cookie);
    login.headers.set('cache-control', 'private, no-store');
    return login;
  }

  // Return this exact response: another one would lose the new cookies.
  return response;
}
