import 'server-only';
import {
  errorResponseSchema,
  REQUEST_ID_HEADER,
  VISITOR_ADDRESS_HEADER,
  type Overlaps,
} from '@bookly/shared';
import type { z } from 'zod';

interface ErrorDetails {
  /** Has names of customers: only show it, never log it. */
  overlaps?: Overlaps | undefined;
  /** After too many requests. */
  retryAfterSec?: number | undefined;
}

/** Its message contains no answer text, because that can be customer data. */
export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly code: string,
    readonly status?: number,
    readonly details: ErrorDetails = {},
  ) {
    super(code);
  }

  /** The API is down, broken or answers something unknown. Not a refusal. */
  get isUnexpected(): boolean {
    return this.status === undefined || this.status >= 500 || this.code === 'UNEXPECTED_ANSWER';
  }
}

interface ApiRequest<Schema extends z.ZodType> {
  url: string;
  /** Left out for what is public. */
  token?: string;
  /** So that both logs can be matched. */
  requestId?: string | undefined;
  /** For the limits of what is public. */
  visitor?: string | undefined;
  /** What the answer looks like. For an answer without content: z.undefined(). */
  response: Schema;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON, except for a form with a file. */
  body?: unknown;
}

/** Only for the server: the browser never gets the login token. */
export async function callApi<Schema extends z.ZodType>({
  url,
  token,
  requestId,
  visitor,
  response: schema,
  method = 'GET',
  body,
}: ApiRequest<Schema>): Promise<z.output<Schema>> {
  const isForm = body instanceof FormData;
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(requestId && { [REQUEST_ID_HEADER]: requestId }),
        ...(visitor && { [VISITOR_ADDRESS_HEADER]: visitor }),
        // For a form, fetch sets the type itself.
        ...(body !== undefined && !isForm && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: isForm ? body : JSON.stringify(body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    answer = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError('API_UNAVAILABLE');
  }
  if (!response.ok) {
    const error = errorResponseSchema.safeParse(answer);
    const { code = 'UNEXPECTED_ANSWER', overlaps, retryAfterSec } = error.data ?? {};
    throw new ApiError(code, response.status, { overlaps, retryAfterSec });
  }
  const result = schema.safeParse(answer);
  if (!result.success) throw new ApiError('UNEXPECTED_ANSWER', response.status);
  return result.data;
}
