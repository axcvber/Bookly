import type { Database } from '@bookly/db';
import { acceptInvitation, inviteMember } from '@bookly/domain';
import {
  acceptInvitationSchema,
  invitationResponseSchema,
  inviteMemberSchema,
  membershipResponseSchema,
  type AcceptInvitationInput,
  type InvitationResponse,
  type InviteMemberInput,
  type MembershipResponse,
} from '@bookly/shared';
import { Body, Controller, HttpStatus, Inject, Param, Post } from '@nestjs/common';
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

  @Post('businesses/:tenantId/invitations')
  @Endpoint({
    summary: 'Invite someone to the team. The link is shown only once',
    status: HttpStatus.CREATED,
    response: invitationResponseSchema,
    hasInput: true,
    errors: ['BUSINESS_NOT_FOUND', 'ROLE_NOT_ALLOWED'],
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
