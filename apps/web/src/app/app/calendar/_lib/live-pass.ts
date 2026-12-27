import { livePassResponseSchema } from '@bookly/shared';
import { z } from 'zod';

const livePassSchema = livePassResponseSchema.extend({ url: z.url() });
export type LivePass = z.output<typeof livePassSchema>;

/** Null if there will be none: signed out, or no longer in the team. */
export async function loadLivePass(businessId: string): Promise<LivePass | null> {
  const response = await fetch(`/app/calendar/live?businessId=${businessId}`);
  // Without a login the answer is the page to sign in.
  if (response.redirected || [401, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error(`The live pass answered ${response.status}`);
  return livePassSchema.parse(await response.json());
}
