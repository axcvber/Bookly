import { connection, NextResponse, type NextRequest } from 'next/server';
import { safeRedirect } from '@/lib/auth/redirect';
import { createClient } from '@/lib/auth/supabase/server';
import { getEnv } from '@/lib/server-env';

/** Starts signing in with Google. `next` is where to go afterwards. */
export async function GET(request: NextRequest) {
  // Only for real requests. Otherwise the build runs it too, without settings.
  await connection();
  const { WEB_URL, SUPABASE_URL, SUPABASE_PUBLIC_URL } = getEnv();
  const callback = new URL('/auth/callback', WEB_URL);
  const next = safeRedirect(request.nextUrl.searchParams.get('next'), WEB_URL);
  callback.searchParams.set('next', next.pathname + next.search);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: callback.toString() },
  });
  if (error) return NextResponse.redirect(new URL('/login?error=google', WEB_URL));
  // The browser goes there, and it cannot reach our private address.
  return NextResponse.redirect(data.url.replace(SUPABASE_URL, SUPABASE_PUBLIC_URL));
}
