import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getEnv } from '@/lib/server-env';

/**
 * Supabase client for server code. Create a new one for every request.
 *
 * To find out who the user is, use `auth.getClaims()`. Never trust
 * `auth.getSession()` here: it reads the cookie without checking it.
 */
export async function createClient() {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = getEnv();
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. proxy.ts does it for them.
        }
      },
    },
  });
}
