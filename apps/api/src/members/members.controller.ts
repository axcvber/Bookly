import type { Database } from '@bookly/db';
import { changeRole, leaveBusiness, listMembers, removeMember } from '@bookly/domain';
import {
  changeRoleSchema,
  idSchema,
  memberListResponseSchema,
  memberResponseSchema,
  type ChangeRoleInput,
  type MemberListResponse,
  type MemberResponse,
} from '@bookly/shared';
import { Body, Controller, Delete, Get, Inject, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.module.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';

@Controller('businesses/:tenantId')
export class MembersController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('members')
  @Endpoint({
    summary: 'List the team',
    roles: ['owner', 'admin'],
    response: memberListResponseSchema,
  })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<MemberListResponse> {
    return { members: await listMembers(this.db, { tenantId, userId: user.id }) };
  }

  @Patch('members/:memberId')
  @Endpoint({
    summary: 'Change the role of a member. Only owners can change owners or make new ones',
    roles: ['owner', 'admin'],
    response: memberResponseSchema,
    hasInput: true,
    errors: ['MEMBER_NOT_FOUND', 'LAST_OWNER'],
  })
  changeRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('memberId', { schema: idSchema }) memberId: string,
    @Body({ schema: changeRoleSchema }) { role }: ChangeRoleInput,
  ): Promise<MemberResponse> {
    return changeRole(this.db, { tenantId, userId: user.id }, memberId, role);
  }

  @Delete('members/:memberId')
  @Endpoint({
    summary: 'Remove someone from the team. Only owners can remove owners',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['MEMBER_NOT_FOUND', 'LAST_OWNER'],
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('memberId', { schema: idSchema }) memberId: string,
  ): Promise<void> {
    return removeMember(this.db, { tenantId, userId: user.id }, memberId);
  }

  @Post('leave')
  @Endpoint({
    summary: 'Leave the business',
    roles: ['owner', 'admin', 'staff'],
    errors: ['LAST_OWNER'],
  })
  leave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<void> {
    return leaveBusiness(this.db, { tenantId, userId: user.id });
  }
}
