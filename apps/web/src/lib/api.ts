import { errorResponseSchema } from '@bookly/shared';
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
}

interface ApiRequest<Schema extends z.ZodType> {
  url: string;
  token: string;
  response: Schema;
  method?: 'GET' | 'POST';
  body?: unknown;
}

/** Only for the server: the browser never gets the login token. */
export async function callApi<Schema extends z.ZodType>({
  url,
  token,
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
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    answer = await response.json();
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
