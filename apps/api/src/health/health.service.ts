import { Injectable } from '@nestjs/common';

export interface Health {
  status: 'ok';
}

@Injectable()
export class HealthService {
  /** Liveness only: it must not fail because a dependency is down. */
  check(): Health {
    return { status: 'ok' };
  }
}
