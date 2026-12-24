import 'server-only';
import { errorResponseSchema, REQUEST_ID_HEADER } from '@bookly/shared';
import type { z } from 'zod';

/** Contains no answer text, because that can be customer data. */
export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly code: string,
    readonly status?: number,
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
  token: string;
  /** So that both logs can be matched. */
  requestId?: string | undefined;
  /** What the answer looks like. For an answer without content: z.undefined(). */
  response: Schema;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/** Only for the server: the browser never gets the login token. */
export async function callApi<Schema extends z.ZodType>({
  url,
  token,
  requestId,
  response: schema,
  method = 'GET',
  body,
}: ApiRequest<Schema>): Promise<z.output<Schema>> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(requestId && { [REQUEST_ID_HEADER]: requestId }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    answer = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError('API_UNAVAILABLE');
  }
  if (!response.ok) {
    const error = errorResponseSchema.safeParse(answer);
    throw new ApiError(error.data?.code ?? 'UNEXPECTED_ANSWER', response.status);
  }
  const result = schema.safeParse(answer);
  if (!result.success) throw new ApiError('UNEXPECTED_ANSWER', response.status);
  return result.data;
}
