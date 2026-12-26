'use server';

import {
  idSchema,
  moveSchema,
  saveStaffSchema,
  setBookableSchema,
  staffResponseSchema,
  type MoveDirection,
} from '@bookly/shared';
import { z } from 'zod';
import { errorMessage } from '@/lib/api/error-messages';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

// As in the settings, the ID of the business comes from the page, not the cookie.

const listOf = (businessId: string) => `/businesses/${idSchema.parse(businessId)}/staff` as const;
const pathOf = (businessId: string, id: string) =>
  `${listOf(businessId)}/${idSchema.parse(id)}` as const;

export async function saveStaff(_state: FormState, form: FormData): Promise<FormState> {
  const names = ['name', 'title', 'membershipId'];
  const values = Object.fromEntries(names.map((name) => [name, text(form, name)]));
  const input = saveStaffSchema.safeParse({ ...values, serviceIds: form.getAll('serviceIds') });
  if (!input.success) {
    return { fields: fieldErrors(input.error, { title: 'Use up to 100 characters.' }), values };
  }
  const businessId = text(form, 'businessId');
  const id = text(form, 'staffId');
  let savedId = '';
  const error = await runChange(async () => {
    const saved = await api(id ? pathOf(businessId, id) : listOf(businessId), {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: staffResponseSchema,
    });
    savedId = saved.id;
  });
  if (error) return { error, values };
  // A new person still needs a photo.
  return { isSaved: true, ...(!id && { goTo: `/app/staff/${savedId}` }) };
}

export async function setBookable(businessId: string, id: string, bookable: boolean) {
  return runChange(() =>
    api(`${pathOf(businessId, id)}/bookable`, {
      method: 'PUT',
      body: setBookableSchema.parse({ bookable }),
      response: staffResponseSchema,
    }),
  );
}

export async function savePhoto(businessId: string, id: string, form: FormData) {
  const file = form.get('file');
  if (!(file instanceof Blob)) return errorMessage('IMAGE_NOT_VALID');
  const body = new FormData();
  body.set('file', file, 'photo');
  return runChange(() =>
    api(`${pathOf(businessId, id)}/photo`, { method: 'PUT', body, response: staffResponseSchema }),
  );
}

export async function removePhoto(businessId: string, id: string) {
  return runChange(() =>
    api(`${pathOf(businessId, id)}/photo`, { method: 'DELETE', response: staffResponseSchema }),
  );
}

export async function moveStaff(businessId: string, id: string, direction: MoveDirection) {
  return runChange(() =>
    api(`${pathOf(businessId, id)}/move`, {
      method: 'POST',
      body: moveSchema.parse({ direction }),
      response: z.undefined(),
    }),
  );
}

export async function archiveStaff(businessId: string, id: string) {
  return runChange(() =>
    api(`${pathOf(businessId, id)}/archive`, { method: 'POST', response: z.undefined() }),
  );
}

export async function restoreStaff(businessId: string, id: string) {
  return runChange(() =>
    api(`${pathOf(businessId, id)}/restore`, { method: 'POST', response: z.undefined() }),
  );
}

export async function deleteStaff(businessId: string, id: string) {
  return runChange(() =>
    api(pathOf(businessId, id), { method: 'DELETE', response: z.undefined() }),
  );
}
