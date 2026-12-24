import { randomUUID } from 'node:crypto';
import { idSchema, REQUEST_ID_HEADER, requestIdSchema } from '@bookly/shared';
import { Logger, type INestApplication } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../auth/current-user.js';
import { requestContext } from './app-logger.js';

const logger = new Logger('Request');

/**
 * Gives every request an ID and writes one line when it is done. Call it before
 * the app starts: a module's middleware would run after the body is read, and
 * miss requests with broken JSON.
 */
export function useRequestLog(app: INestApplication): void {
  app.use((request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    const requestId =
      requestIdSchema.safeParse(request.headers[REQUEST_ID_HEADER]).data ?? randomUUID();
    const startedAt = performance.now();
    response.setHeader(REQUEST_ID_HEADER, requestId);
    response.on('close', () =>
      requestContext.run({ requestId }, () => writeLine(request, response, startedAt)),
    );
    requestContext.run({ requestId }, next);
  });
}

function writeLine(request: AuthenticatedRequest, response: Response, startedAt: number): void {
  // The pattern, such as /businesses/:tenantId, because an address can contain
  // anything, also a secret.
  const { path } = (request.route ?? {}) as { path?: unknown };
  const route = typeof path === 'string' ? path : 'unknown';
  if (route === '/health') return;

  const { method, params, user } = request;
  const { statusCode: status } = response;
  const tenantId = idSchema.safeParse(params?.['tenantId']).data;
  const fields = {
    method,
    route,
    status,
    durationMs: Math.round(performance.now() - startedAt),
    ...(user && { userId: user.id }),
    ...(tenantId && { tenantId }),
    // The other side hung up before the answer was complete.
    ...(!response.writableFinished && { aborted: true }),
  };
  const line = `${method} ${route} ${status}`;
  if (status >= 500) logger.error(line, fields);
  else logger.log(line, fields);
}
