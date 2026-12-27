'use server';

import {
  idSchema,
  saveStaffSchema,
  staffResponseSchema,
  type SaveStaffInput,
} from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { fieldErrors } from '@/lib/forms/form-state';

export interface PersonResult {
  /** Of the person, also when they are new. */
  id?: string;
  error?: string;
  fields?: Record<string, string | undefined>;
}

/** Without the hours, which are saved after this. */
export async function savePerson(
  businessId: string,
  id: string | undefined,
  person: SaveStaffInput,
): Promise<PersonResult> {
  const input = saveStaffSchema.safeParse(person);
  if (!input.success) return { fields: fieldErrors(input.error) };
  const list = `/businesses/${idSchema.parse(businessId)}/staff` as const;
  let savedId: string | undefined;
  const error = await runChange(async () => {
    const saved = await api(id ? `${list}/${idSchema.parse(id)}` : list, {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: staffResponseSchema,
    });
    savedId = saved.id;
  });
  return { ...(savedId && { id: savedId }), ...(error && { error }) };
}
