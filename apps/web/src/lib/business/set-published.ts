'use server';

import { idSchema, setPublishedSchema, setupResponseSchema } from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

/** Switches online booking on or off. Returns what went wrong, or nothing. */
export async function setPublished(businessId: string, isPublished: boolean) {
  return runChange(() =>
    api(`/businesses/${idSchema.parse(businessId)}/published`, {
      method: 'PUT',
      body: setPublishedSchema.parse({ isPublished }),
      response: setupResponseSchema,
    }),
  );
}
