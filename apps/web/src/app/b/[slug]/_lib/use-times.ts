import { addDays, availabilityResponseSchema, type AvailabilityResponse } from '@bookly/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

export interface TimesQuery {
  slug: string;
  serviceId: string | null;
  /** Null for "anyone available" */
  staffId: string | null;
  /** The Monday */
  week: string;
}

async function load({ slug, serviceId, staffId, week }: TimesQuery): Promise<AvailabilityResponse> {
  const query = new URLSearchParams({
    ...{ serviceId: serviceId ?? '', from: week, to: addDays(week, 6) },
    ...(staffId && { staffId }),
  });
  const response = await fetch(`/b/${encodeURIComponent(slug)}/times?${query.toString()}`);
  if (!response.ok) throw new Error(`The free times answered ${response.status}`);
  return availabilityResponseSchema.parse(await response.json());
}

/**
 * Free times change all the time, so they are loaded again when someone comes back.
 * While others load, `data` still has the last ones and `isPlaceholderData` is true.
 */
export const useTimes = (query: TimesQuery) =>
  useQuery({
    queryKey: ['times', query],
    queryFn: () => load(query),
    enabled: query.serviceId !== null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });
