import 'server-only';
import { REQUEST_ID_HEADER, requestIdSchema } from '@bookly/shared';
import type { Instrumentation } from 'next';
import { describeError, log } from '@/lib/logging/log';

export function logRequestError(
  ...[error, request, context]: Parameters<Instrumentation.onRequestError>
): void {
  log('error', 'A request failed', {
    ...describeError(error),
    method: request.method,
    // The pattern, such as /invite/[token]. The real address contains a secret.
    route: context.routePath,
    routeType: context.routeType,
    requestId: requestIdSchema.safeParse(request.headers[REQUEST_ID_HEADER]).data,
  });
}
