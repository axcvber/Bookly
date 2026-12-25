'use server';

import {
  idSchema,
  moveSchema,
  parsePrice,
  saveServiceCategorySchema,
  saveServiceSchema,
  serviceCategoryResponseSchema,
  serviceResponseSchema,
  type MoveDirection,
} from '@bookly/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/error-messages';
import { fieldErrors, text, type FormState } from '@/lib/forms';
import { api } from '@/lib/session';

// As in the settings, the ID of the business comes from the page, not the cookie.

export type Kind = 'services' | 'service-categories';

/** Returns what went wrong, or nothing. The list reloads either way. */
async function change(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return errorMessage(error.code);
  } finally {
    refresh();
  }
}

const kindSchema = z.enum(['services', 'service-categories']);

function pathOf(businessId: string, kind: Kind, id?: string) {
  const list = `/businesses/${idSchema.parse(businessId)}/${kindSchema.parse(kind)}` as const;
  return id ? (`${list}/${idSchema.parse(id)}` as const) : list;
}

/** An empty field, or anything but digits, is not a number of minutes. */
const wholeNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value) : undefined);

const serviceFields = [
  ...['name', 'categoryId', 'description', 'durationMin', 'price'],
  ...['bufferBeforeMin', 'bufferAfterMin'],
];

export async function saveService(_state: FormState, form: FormData): Promise<FormState> {
  const values = Object.fromEntries(serviceFields.map((name) => [name, text(form, name)]));
  const currency = text(form, 'currency');
  const input = saveServiceSchema.safeParse({
    ...values,
    currency,
    priceMinor: parsePrice(text(form, 'price'), currency),
    durationMin: wholeNumber(text(form, 'durationMin')),
    bufferBeforeMin: wholeNumber(text(form, 'bufferBeforeMin') || '0'),
    bufferAfterMin: wholeNumber(text(form, 'bufferAfterMin') || '0'),
  });
  if (!input.success) {
    const buffer = 'Enter 0 to 240 minutes.';
    const { priceMinor: price, ...fields } = fieldErrors(input.error, {
      description: 'Use up to 500 characters.',
      durationMin: 'Enter 5 to 720 minutes.',
      bufferBeforeMin: buffer,
      bufferAfterMin: buffer,
      priceMinor:
        'Enter only the number, such as 85 or 1200, without separators for thousands. For a free service, enter 0.',
    });
    return { fields: { ...fields, ...(price && { price }) }, values };
  }
  const id = text(form, 'serviceId');
  const error = await change(() =>
    api(pathOf(text(form, 'businessId'), 'services', id), {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: serviceResponseSchema,
    }),
  );
  return error ? { error, values } : { isSaved: true };
}

export async function saveCategory(_state: FormState, form: FormData): Promise<FormState> {
  const values = { name: text(form, 'name') };
  const input = saveServiceCategorySchema.safeParse(values);
  if (!input.success) return { fields: fieldErrors(input.error), values };
  const id = text(form, 'categoryId');
  const error = await change(() =>
    api(pathOf(text(form, 'businessId'), 'service-categories', id), {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: serviceCategoryResponseSchema,
    }),
  );
  return error ? { error, values } : { isSaved: true };
}

export async function move(businessId: string, kind: Kind, id: string, direction: MoveDirection) {
  return change(() =>
    api(`${pathOf(businessId, kind, id)}/move`, {
      method: 'POST',
      body: moveSchema.parse({ direction }),
      response: z.undefined(),
    }),
  );
}

export async function archiveService(businessId: string, id: string) {
  return change(() =>
    api(`${pathOf(businessId, 'services', id)}/archive`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );
}

export async function restoreService(businessId: string, id: string) {
  return change(() =>
    api(`${pathOf(businessId, 'services', id)}/restore`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );
}

export async function deleteCategory(businessId: string, id: string) {
  return change(() =>
    api(pathOf(businessId, 'service-categories', id), {
      method: 'DELETE',
      response: z.undefined(),
    }),
  );
}
