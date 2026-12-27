'use server';

import { idSchema, parsePrice, saveServiceSchema, serviceResponseSchema } from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';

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
    staffIds: form.has('hasStaff') ? form.getAll('staffIds') : undefined,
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
  const list = `/businesses/${idSchema.parse(text(form, 'businessId'))}/services` as const;
  const error = await runChange(() =>
    api(id ? `${list}/${idSchema.parse(id)}` : list, {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: serviceResponseSchema,
    }),
  );
  return error ? { error, values } : { isSaved: true };
}
