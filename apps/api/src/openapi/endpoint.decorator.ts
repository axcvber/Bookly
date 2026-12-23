import type { DomainErrorCode } from '@bookly/domain';
import { errorResponseSchema } from '@bookly/shared';
import { applyDecorators, HttpCode, HttpStatus, SerializeOptions } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../auth/public.decorator.js';
import { domainErrorStatus } from '../errors/errors.filter.js';

interface EndpointOptions {
  summary: string;
  /** Checks the response, removes unknown fields and documents it. */
  response: z.ZodType;
  status?: HttpStatus.OK | HttpStatus.CREATED;
  /** The rules that can refuse this request. */
  errors?: DomainErrorCode[];
  /** Whether it takes input that can be invalid. */
  hasInput?: boolean;
  /** Opens the route to everyone. */
  isPublic?: boolean;
}

/** Everything a route needs, so that its behaviour and its docs cannot differ. */
export function Endpoint({
  summary,
  response,
  status = HttpStatus.OK,
  errors = [],
  hasInput = false,
  isPublic = false,
}: EndpointOptions) {
  const codes = new Map<number, string[]>();
  const add = (errorStatus: number, code: string) =>
    codes.set(errorStatus, [...(codes.get(errorStatus) ?? []), code]);

  if (hasInput) add(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  if (!isPublic) add(HttpStatus.UNAUTHORIZED, 'NOT_SIGNED_IN');
  for (const code of errors) add(domainErrorStatus[code], code);
  add(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR');

  return applyDecorators(
    HttpCode(status),
    SerializeOptions({ schema: response }),
    ApiOperation({ summary }),
    ApiResponse({ status, description: 'Success', standardSchema: response }),
    ...[...codes].map(([errorStatus, names]) =>
      ApiResponse({
        status: errorStatus,
        description: names.map((name) => `\`${name}\``).join(', '),
        standardSchema: errorResponseSchema,
      }),
    ),
    isPublic ? Public() : ApiBearerAuth(),
  );
}
