import { NextResponse, type NextRequest } from 'next/server';
import { validateEnv } from '@/env';
import { safeRedirect } from '@/lib/redirect';
import { createClient } from '@/lib/supabase/server';

/** Finishes signing in after Google or a confirmation email. */
export async function GET(request: NextRequest) {
  const { WEB_URL } = validateEnv(process.env);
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
