import type { SetupResponse } from '@bookly/shared';

export const LAST_STEP = '/onboarding/publish';

/** The first page of the setup with something left to do. */
export function nextStep({ hasServices, hasStaff }: SetupResponse) {
  if (!hasServices) return '/onboarding/services';
  return hasStaff ? LAST_STEP : '/onboarding/staff';
}
