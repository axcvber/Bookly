import 'server-only';
import { dateIn, type Overlaps } from '@bookly/shared';
import type { OverlapList } from '@/components/schedule/overlap-dialog';
import { ApiError } from '@/lib/api/client';
import { runChange } from '@/lib/api/run-change';
import { formatDay, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

/** Empty when it was saved. */
export interface ScheduleResult {
  error?: string;
  /** Nothing was saved yet: ask first. */
  overlaps?: OverlapList;
}

/**
 * Like `runChange`, for what changes when people work. Nothing was saved when it
 * returns appointments. Run it again with their key to save anyway.
 */
export async function changeSchedule(
  run: (query: string) => Promise<unknown>,
  acceptedKey: string | undefined,
): Promise<ScheduleResult> {
  let overlaps: OverlapList | undefined;
  const error = await runChange(async () => {
    try {
      await run(acceptedKey ? `?${new URLSearchParams({ overlaps: acceptedKey }).toString()}` : '');
    } catch (problem) {
      if (!(problem instanceof ApiError && problem.details.overlaps)) throw problem;
      overlaps = describe(problem.details.overlaps);
    }
  });
  return { ...(error && { error }), ...(overlaps && { overlaps }) };
}

// Dates are written here and not in the browser, which may write them differently.
function describe({ count, key, timezone, first }: Overlaps): OverlapList {
  const today = dateIn(timezone, new Date());
  const clock = (moment: string) => formatTime(new Date(moment), timezone, LOCALE);
  return {
    ...{ count, key },
    first: first.map(({ startsAt, endsAt, ...item }) => ({
      ...item,
      day: formatDay(dateIn(timezone, new Date(startsAt)), today, LOCALE),
      time: `${clock(startsAt)}–${clock(endsAt)}`,
    })),
  };
}
