'use server';

import { idSchema } from '@bookly/shared';
import { rememberBusiness, requireUser } from '@/lib/session';

export async function switchBusiness(id: string): Promise<void> {
  const wanted = idSchema.safeParse(id);
  const { businesses } = await requireUser();
  const business = businesses.find((item) => item.id === wanted.data);
  if (business) await rememberBusiness(business.id);
}
