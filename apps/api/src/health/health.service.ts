import type { HealthResponse } from '@bookly/shared';
import { Injectable } from '@nestjs/common';

@Injectable()
export class HealthService {
  /** Liveness only: it must not fail because a dependency is down. */
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
