'use server';

import { idSchema } from '@bookly/shared';
import { z } from 'zod';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-messages';
import { api, rememberBusiness, requireUser } from '@/lib/auth/session';

export async function switchBusiness(id: string): Promise<void> {
  const wanted = idSchema.safeParse(id);
  const { businesses } = await requireUser();
  const business = businesses.find((item) => item.id === wanted.data);
  if (business) await rememberBusiness(business.id);
}

/** Returns what went wrong, or nothing. */
export async function leaveBusiness(id: string): Promise<string | undefined> {
  try {
    await api(`/businesses/${idSchema.parse(id)}/leave`, {
      method: 'POST',
      response: z.undefined(),
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return errorMessage(error.code);
  }
}
