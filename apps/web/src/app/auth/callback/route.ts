import { connection, NextResponse, type NextRequest } from 'next/server';
import { safeRedirect } from '@/lib/auth/redirect';
import { createClient } from '@/lib/auth/supabase/server';
import { getEnv } from '@/lib/server-env';

/** Finishes signing in after Google or a confirmation email. */
export async function GET(request: NextRequest) {
  // Only for real requests. Otherwise the build runs it too, without settings.
  await connection();
  const { WEB_URL } = getEnv();
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(safeRedirect(searchParams.get('next'), WEB_URL));
  }
  // Also when a confirmation email is opened on another device: the address is
  // confirmed, but only the first device can finish signing in.
  return NextResponse.redirect(new URL('/login?error=callback', WEB_URL));
}
