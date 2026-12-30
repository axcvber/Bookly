'use server';

import {
  idSchema,
  onboardingLinkResponseSchema,
  paymentAccountResponseSchema,
} from '@bookly/shared';
import { refresh } from 'next/cache';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-messages';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

/**
 * Returns the address of Stripe's form, or what went wrong. Without runChange: that would
 * show the new state of the page for a moment before the browser leaves it.
 */
export async function startOnboarding(
  businessId: string,
): Promise<{ url: string } | { error: string }> {
  try {
    return await api(`/businesses/${idSchema.parse(businessId)}/payments/onboarding`, {
      ...{ method: 'POST', response: onboardingLinkResponseSchema },
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Often means that the page was old.
    refresh();
    return { error: apiErrorMessage(error) };
  }
}

/** Returns what went wrong, or nothing. */
export async function disconnectStripe(businessId: string): Promise<string | undefined> {
  return runChange(() =>
    api(`/businesses/${idSchema.parse(businessId)}/payments`, {
      ...{ method: 'DELETE', response: paymentAccountResponseSchema },
    }),
  );
}
