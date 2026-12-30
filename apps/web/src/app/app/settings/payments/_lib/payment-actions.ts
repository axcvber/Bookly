'use server';

import { idSchema, onboardingLinkResponseSchema } from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

/** Returns the address of Stripe's form, or what went wrong. */
export async function startOnboarding(
  businessId: string,
): Promise<{ url?: string; error?: string }> {
  let url: string | undefined;
  const error = await runChange(async () => {
    const link = await api(`/businesses/${idSchema.parse(businessId)}/payments/onboarding`, {
      ...{ method: 'POST', response: onboardingLinkResponseSchema },
    });
    ({ url } = link);
  });
  return { ...(url && { url }), ...(error && { error }) };
}
