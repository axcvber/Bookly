import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { visitorLimits, type VisitorLimit } from './limits.js';
import { LimitsService } from './limits.service.js';
import { VisitorService } from './visitor.service.js';

const LIMIT = 'limit';

export const VisitorLimited = (limit: VisitorLimit) => SetMetadata(LIMIT, limit);

/** Runs before every route, and counts for those with a `limit` in `@Endpoint()`. */
@Injectable()
export class LimitsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limits: LimitsService,
    private readonly visitors: VisitorService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const name = this.reflector.get<VisitorLimit | undefined>(LIMIT, context.getHandler());
    if (!name) return true;
    const who = this.visitors.find(context.switchToHttp().getRequest<Request>());
    if (who) await this.limits.count(visitorLimits[name].map((limit) => ({ ...limit, name, who })));
    return true;
  }
}
