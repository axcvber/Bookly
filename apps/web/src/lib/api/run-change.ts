import 'server-only';
import { refresh } from 'next/cache';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-messages';

/**
 * For Server Actions that change something: returns what went wrong, or nothing.
 * The page reloads either way, because an error often means that it was old.
 */
export async function runChange(
  run: () => Promise<unknown>,
  /** Where a code means something else than usual. */
  special?: Record<string, string>,
): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return apiErrorMessage(error, special);
  } finally {
    refresh();
  }
}
