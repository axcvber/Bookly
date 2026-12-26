import 'server-only';
import type { z } from 'zod';
import { callOurApi, type OurApiRequest } from '@/lib/api/call-our-api';

/** For customers, who have no login: calls what is open to everyone. */
export const publicApi = <Schema extends z.ZodType>(
  slug: string,
  path: '' | `/${string}`,
  request: OurApiRequest<Schema>,
): Promise<z.output<Schema>> =>
  callOurApi(`/public/businesses/${encodeURIComponent(slug)}${path}`, request);

/** For the link of an appointment. Its token is a secret, so it is not logged. */
export const manageApi = <Schema extends z.ZodType>(
  token: string,
  path: '' | `/${string}`,
  request: OurApiRequest<Schema>,
): Promise<z.output<Schema>> =>
  callOurApi(`/public/appointments/${encodeURIComponent(token)}${path}`, {
    ...request,
    logPath: '/public/appointments/:token',
  });
