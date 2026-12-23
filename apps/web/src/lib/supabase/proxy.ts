import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { validateEnv } from '@/env';

/** Keeps people signed in: renews an expired session and stores it again. */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = validateEnv(process.env);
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
  await supabase.auth.getClaims();

  // Return this exact response: another one would lose the new cookies.
  return response;
}
