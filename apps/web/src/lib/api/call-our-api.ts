import 'server-only';
import { REQUEST_ID_HEADER, requestIdSchema } from '@bookly/shared';
import { headers } from 'next/headers';
import type { z } from 'zod';
import { ApiError, callApi } from '@/lib/api/client';
import { log } from '@/lib/logging/log';
import { getEnv } from '@/lib/server-env';

export interface OurApiRequest<Schema extends z.ZodType> {
  response: Schema;
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/** What `api()` and `publicApi()` have in common. Pages and actions use those. */
export async function callOurApi<Schema extends z.ZodType>(
  path: `/${string}`,
  {
    logPath = path,
    ...request
  }: OurApiRequest<Schema> & {
    token?: string;
    /** What to log instead, when the path contains a secret. */
    logPath?: string;
  },
): Promise<z.output<Schema>> {
  const { API_URL } = getEnv();
  const requestId = requestIdSchema.safeParse((await headers()).get(REQUEST_ID_HEADER)).data;
  const url = new URL(path, API_URL).toString();
  try {
    return await callApi({ ...request, url, requestId });
  } catch (error) {
    // The API itself logs what it refuses. This is about answers that nobody expects.
    if (error instanceof ApiError && error.isUnexpected) {
      const { code, status } = error;
      log('error', 'A call to the API failed', { path: logPath, code, status, requestId });
    }
    throw error;
  }
}
