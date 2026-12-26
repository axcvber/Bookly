import type { MemberRole } from '@bookly/db';
import type { DomainErrorCode } from '@bookly/domain';
import { errorResponseSchema } from '@bookly/shared';
import {
  applyDecorators,
  HttpCode,
  HttpStatus,
  SerializeOptions,
  SetMetadata,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../auth/public.decorator.js';
import { ROLES } from '../auth/tenant.guard.js';
import { domainErrorStatus } from '../errors/errors.filter.js';

interface EndpointOptions {
  summary: string;
  /**
   * Checks the response, removes unknown fields and documents it. Leave it out
   * when there is nothing to return.
   */
  response?: z.ZodType;
  status?: HttpStatus.OK | HttpStatus.CREATED;
  /** Who may use it. Required for every route with a `:tenantId`. */
  roles?: MemberRole[];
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
  roles,
  errors = [],
  hasInput = false,
  isPublic = false,
}: EndpointOptions) {
  const codes = new Map<number, Set<string>>();
  const add = (errorStatus: number, code: string) =>
    codes.set(errorStatus, (codes.get(errorStatus) ?? new Set()).add(code));

  if (hasInput) add(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  if (!isPublic) add(HttpStatus.UNAUTHORIZED, 'NOT_SIGNED_IN');
  // TenantGuard answers with these.
  const fromGuard: DomainErrorCode[] = roles ? ['BUSINESS_NOT_FOUND', 'ROLE_NOT_ALLOWED'] : [];
  for (const code of [...fromGuard, ...errors]) add(domainErrorStatus[code], code);
  add(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR');
  add(HttpStatus.SERVICE_UNAVAILABLE, 'BUSY');

  return applyDecorators(
    ...(response
      ? [
          HttpCode(status),
          SerializeOptions({ schema: response }),
          ApiResponse({ status, description: 'Success', standardSchema: response }),
        ]
      : [
          HttpCode(HttpStatus.NO_CONTENT),
          ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Success' }),
        ]),
    ApiOperation({ summary, ...(roles && { description: `For: ${roles.join(', ')}.` }) }),
    ...(roles ? [SetMetadata(ROLES, roles)] : []),
    ...[...codes].map(([errorStatus, names]) =>
      ApiResponse({
        status: errorStatus,
        description: [...names].map((name) => `\`${name}\``).join(', '),
        standardSchema: errorResponseSchema,
      }),
    ),
    isPublic ? Public() : ApiBearerAuth(),
  );
}
