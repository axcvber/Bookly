import { VISITOR_ADDRESS_HEADER } from '@bookly/shared';
import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { visitorOf } from './visitor.js';

const LOG_INTERVAL = 60 * 60_000;

/** Finds out who is asking. The web app says so, see `callOurApi` there. */
@Injectable()
export class VisitorService {
  private readonly logger = new Logger(VisitorService.name);
  private lastWarning = 0;

  /** Null when it cannot be known. Limits for one visitor then do not apply. */
  find(request: Request): string | null {
    const visitor = visitorOf(request.header(VISITOR_ADDRESS_HEADER));
    if (!visitor) this.warn();
    return visitor;
  }

  /** Normal in development. In production, the proxy in front of us is set up wrong. */
  private warn(): void {
    if (process.env['NODE_ENV'] !== 'production') return;
    if (Date.now() - this.lastWarning < LOG_INTERVAL) return;
    this.lastWarning = Date.now();
    this.logger.warn('The address of a visitor is missing or private, so they are not limited');
  }
}
