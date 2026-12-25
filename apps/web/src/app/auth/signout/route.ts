import { NextResponse, type NextRequest } from 'next/server';
import { BUSINESS_COOKIE } from '@/lib/auth/business-cookie';
import { text } from '@/lib/forms/form-state';
import { pathOf, safeRedirect, withNext } from '@/lib/auth/redirect';
import { createClient } from '@/lib/auth/supabase/server';
import { getEnv } from '@/lib/server-env';

/**
 * A route and not a Server Action, so that the browser loads a new page. Next.js
 * keeps earlier pages in memory, and the next person must not find them there.
 */
export async function POST(request: NextRequest) {
  const { WEB_URL } = getEnv();
  const next = safeRedirect(text(await request.formData(), 'next'), WEB_URL);
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  const login = NextResponse.redirect(new URL(withNext('/login', pathOf(next)), WEB_URL), 303);
  login.cookies.delete(BUSINESS_COOKIE);
  return login;
}
