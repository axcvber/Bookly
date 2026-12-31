'use server';

import { idSchema } from '@bookly/shared';
import { z } from 'zod';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-messages';
import { publicApi } from '@/lib/api/public-api';

/** Returns what went wrong, or nothing. Safe to repeat. */
export async function releaseTime(slug: string, id: string): Promise<string | undefined> {
  try {
    await publicApi(z.string().parse(slug), `/payments/${idSchema.parse(id)}/release`, {
      ...{ method: 'POST', response: z.undefined() },
    });
    return undefined;
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return apiErrorMessage(error);
  }
}
