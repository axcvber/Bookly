'use server';

import { idSchema, imageKindSchema, profileResponseSchema, type ImageKind } from '@bookly/shared';
import { errorMessage } from '@/lib/api/error-messages';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

// As in actions.ts, the ID of the business comes from the page, not the cookie.

/** Returns what went wrong, or nothing. */
async function changeImage(
  businessId: string,
  kind: ImageKind,
  request: { method: 'PUT'; body: FormData } | { method: 'DELETE' },
): Promise<string | undefined> {
  const path =
    `/businesses/${idSchema.parse(businessId)}/images/${imageKindSchema.parse(kind)}` as const;
  return runChange(() => api(path, { ...request, response: profileResponseSchema }));
}

export async function saveImage(businessId: string, kind: ImageKind, form: FormData) {
  const file = form.get('file');
  if (!(file instanceof Blob)) return errorMessage('IMAGE_NOT_VALID');
  const body = new FormData();
  body.set('file', file, kind);
  return changeImage(businessId, kind, { method: 'PUT', body });
}

export async function removeImage(businessId: string, kind: ImageKind) {
  return changeImage(businessId, kind, { method: 'DELETE' });
}
