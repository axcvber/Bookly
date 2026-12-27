'use server';

import {
  idSchema,
  moveSchema,
  saveServiceCategorySchema,
  serviceCategoryResponseSchema,
  type MoveDirection,
} from '@bookly/shared';
import { z } from 'zod';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

// As in the settings, the ID of the business comes from the page, not the cookie.

export type Kind = 'services' | 'service-categories';

const kindSchema = z.enum(['services', 'service-categories']);

function pathOf(businessId: string, kind: Kind, id?: string) {
  const list = `/businesses/${idSchema.parse(businessId)}/${kindSchema.parse(kind)}` as const;
  return id ? (`${list}/${idSchema.parse(id)}` as const) : list;
}

export async function saveCategory(_state: FormState, form: FormData): Promise<FormState> {
  const values = { name: text(form, 'name') };
  const input = saveServiceCategorySchema.safeParse(values);
  if (!input.success) return { fields: fieldErrors(input.error), values };
  const id = text(form, 'categoryId');
  const error = await runChange(() =>
    api(pathOf(text(form, 'businessId'), 'service-categories', id), {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: serviceCategoryResponseSchema,
    }),
  );
  return error ? { error, values } : { isSaved: true };
}

export async function move(businessId: string, kind: Kind, id: string, direction: MoveDirection) {
  return runChange(() =>
    api(`${pathOf(businessId, kind, id)}/move`, {
      method: 'POST',
      body: moveSchema.parse({ direction }),
      response: z.undefined(),
    }),
  );
}

export async function archiveService(businessId: string, id: string) {
  return runChange(() =>
    api(`${pathOf(businessId, 'services', id)}/archive`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );
}

export async function restoreService(businessId: string, id: string) {
  return runChange(() =>
    api(`${pathOf(businessId, 'services', id)}/restore`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );
}

export async function deleteCategory(businessId: string, id: string) {
  return runChange(() =>
    api(pathOf(businessId, 'service-categories', id), {
      method: 'DELETE',
      response: z.undefined(),
    }),
  );
}
