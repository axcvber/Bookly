import type { Database } from '@bookly/db';
import { acceptInvitation, cancelInvitation, inviteMember, listInvitations } from '@bookly/domain';
import {
  acceptInvitationSchema,
  idSchema,
  invitationListResponseSchema,
  invitationResponseSchema,
  inviteMemberSchema,
  membershipResponseSchema,
  type AcceptInvitationInput,
  type InvitationListResponse,
  type InvitationResponse,
  type InviteMemberInput,
  type MembershipResponse,
} from '@bookly/shared';
import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.module.js';
import type { Env } from '../env.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';

@Controller()
export class InvitationsController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('businesses/:tenantId/invitations')
  @Endpoint({
    summary: 'List the invitations that were not accepted yet',
    roles: ['owner', 'admin'],
    response: invitationListResponseSchema,
  })
  async list(@Param('tenantId') tenantId: string): Promise<InvitationListResponse> {
    return { invitations: await listInvitations(this.db, { tenantId, now: new Date() }) };
  }

  @Delete('businesses/:tenantId/invitations/:invitationId')
  @Endpoint({
    summary: 'Cancel an invitation, so that its link stops working',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['INVITATION_NOT_FOUND'],
  })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('invitationId', { schema: idSchema }) invitationId: string,
  ): Promise<void> {
    return cancelInvitation(this.db, { tenantId, userId: user.id }, invitationId);
  }

  @Post('businesses/:tenantId/invitations')
  @Endpoint({
    summary: 'Invite someone to the team. The link is shown only once',
    status: HttpStatus.CREATED,
    response: invitationResponseSchema,
    hasInput: true,
    roles: ['owner', 'admin'],
    errors: ['ALREADY_MEMBER'],
  })
  async invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: inviteMemberSchema }) input: InviteMemberInput,
  ): Promise<InvitationResponse> {
    const actor = { tenantId, userId: user.id, now: new Date() };
    const { id, token, expiresAt } = await inviteMember(this.db, actor, input);
    const webUrl = this.config.get('WEB_URL', { infer: true });
    return {
      id,
      url: new URL(`/invite/${token}`, webUrl).toString(),
      expiresAt: expiresAt.toISOString(),
    };
  }

  @Post('invitations/accept')
  @Endpoint({
    summary: 'Accept an invitation and join the business',
    response: membershipResponseSchema,
    hasInput: true,
    errors: [
      'INVITATION_NOT_FOUND',
      'INVITATION_WRONG_EMAIL',
      'INVITATION_EXPIRED',
      'INVITATION_USED',
      'ALREADY_MEMBER',
    ],
  })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: acceptInvitationSchema }) { token }: AcceptInvitationInput,
  ): Promise<MembershipResponse> {
    return acceptInvitation(this.db, { user, token, now: new Date() });
  }
}
