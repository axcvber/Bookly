import 'server-only';
import type { AuthAttemptInput } from '@bookly/shared';
import { z } from 'zod';
import { callOurApi } from '@/lib/api/call-our-api';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-messages';

/**
 * Call it before Supabase, which only sees our server and cannot limit visitors.
 * Returns what to say when it was one attempt too many.
 */
export async function countAttempt(
  kind: AuthAttemptInput['kind'],
  email: string,
): Promise<string | undefined> {
  try {
    await callOurApi('/public/auth-attempts', {
      ...{ method: 'POST', body: { kind, email }, response: z.undefined() },
    });
    return undefined;
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return apiErrorMessage(error);
  }
}
