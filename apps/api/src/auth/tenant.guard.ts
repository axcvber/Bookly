import type { Database, MemberRole } from '@bookly/db';
import { DomainError } from '@bookly/domain';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import type { AuthenticatedRequest } from './current-user.js';

/** Set by `@Endpoint({ roles })`. */
export const ROLES = 'roles';

/**
 * Runs before every route with a `:tenantId`, and lets only members with one of
 * the route's roles through. Everyone else gets "not found", so they cannot test
 * which businesses exist.
 *
 * The role is read on every request, so removing someone takes effect at once.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { params, user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!('tenantId' in params)) return true;

    const roles = this.reflector.get<MemberRole[] | undefined>(ROLES, context.getHandler());
    if (!roles) throw new Error('A route with :tenantId needs @Endpoint({ roles })');

    const role = user && (await this.findRole(user.id, params['tenantId']));
    if (!role) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
    if (!roles.includes(role)) {
      throw new DomainError('ROLE_NOT_ALLOWED', 'Your role does not allow this.');
    }
    return true;
  }

  private async findRole(userId: string, param: unknown): Promise<MemberRole | undefined> {
    const tenantId = z.uuid().safeParse(param);
    if (!tenantId.success) return undefined;
    const memberships = await this.db.findMembershipsByUser(userId);
    return memberships.find((item) => item.tenantId === tenantId.data.toLowerCase())?.role;
  }
}
