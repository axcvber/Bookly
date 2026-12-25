import type { BusinessResponse } from '@bookly/shared';

export const BUSINESS_COOKIE = 'bookly-business';

/** The cookie is only a wish: people can change it, so it must match a membership. */
export function pickBusiness(
  businesses: BusinessResponse[],
  wanted: string | undefined,
): BusinessResponse | undefined {
  return businesses.find(({ id }) => id === wanted) ?? businesses[0];
}
