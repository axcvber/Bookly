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
