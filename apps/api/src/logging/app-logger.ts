import { AsyncLocalStorage } from 'node:async_hooks';
import { REDACTED_FIELDS } from '@bookly/shared';
import { ConsoleLogger } from '@nestjs/common';

/** Belongs to the request that is being handled, also deep inside other code. */
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

/**
 * One JSON object per line in production, readable text in development. Every
 * `Logger` in the app writes through it, so each line has the request ID.
 */
export class AppLogger extends ConsoleLogger {
  constructor({ json }: { json: boolean }) {
    super({ json, colors: !json, flattenParams: true, redact: REDACTED_FIELDS });
  }

  protected override getJsonLogObject(
    ...args: Parameters<ConsoleLogger['getJsonLogObject']>
  ): ReturnType<ConsoleLogger['getJsonLogObject']> {
    return { ...super.getJsonLogObject(...args), ...requestContext.getStore() };
  }
}
