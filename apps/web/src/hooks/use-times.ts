import { addDays, availabilityResponseSchema, type AvailabilityResponse } from '@bookly/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

/** Where the free times come from. */
export interface TimesSource {
  /** Of our own server, such as /b/atelier-nord/times */
  path: string;
  /** For example the service. Null until it is known what to look for. */
  query: Record<string, string> | null;
}

async function load({ path, query }: TimesSource, week: string): Promise<AvailabilityResponse> {
  const search = new URLSearchParams({ ...query, from: week, to: addDays(week, 6) });
  const response = await fetch(`${path}?${search.toString()}`);
  if (!response.ok) throw new Error(`The free times answered ${response.status}`);
  return availabilityResponseSchema.parse(await response.json());
}

/** For `invalidateQueries`, after an appointment changed. */
export const timesKey = 'times';

/**
 * The free times of the week from this Monday on. They change all the time, so they are
 * loaded again when someone comes back. While others load, `data` still has the last
 * ones and `isPlaceholderData` is true.
 */
export const useTimes = (source: TimesSource, week: string) =>
  useQuery({
    queryKey: [timesKey, source, week],
    queryFn: () => load(source, week),
    enabled: source.query !== null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });
