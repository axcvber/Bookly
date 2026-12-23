import type { Database } from '@bookly/db';
import { DomainError } from '@bookly/domain';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import type { AuthenticatedRequest } from './current-user.js';

/**
 * Runs before every route with a `:tenantId`, and lets only members through.
 * Others get "not found", so they cannot test which businesses exist.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { params, user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!('tenantId' in params)) return true;

    const tenantId = z.uuid().safeParse(params['tenantId']);
    if (user && tenantId.success) {
      const memberships = await this.db.findMembershipsByUser(user.id);
      if (memberships.some((membership) => membership.tenantId === tenantId.data.toLowerCase())) {
        return true;
      }
    }
    throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  }
}
