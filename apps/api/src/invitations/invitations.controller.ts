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
import { Body, Controller, Delete, Get, HttpStatus, Param, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { InvitationsService } from './invitations.service.js';

@Controller()
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get('businesses/:tenantId/invitations')
  @Endpoint({
    summary: 'List the invitations that were not accepted yet',
    roles: ['owner', 'admin'],
    response: invitationListResponseSchema,
  })
  async list(@Param('tenantId') tenantId: string): Promise<InvitationListResponse> {
    return { invitations: await this.invitations.list(tenantId) };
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
    return this.invitations.cancel({ tenantId, userId: user.id }, invitationId);
  }

  @Post('businesses/:tenantId/invitations')
  @Endpoint({
    summary: 'Invite someone to the team by email. The link is shown only once',
    limit: 'by-kind',
    status: HttpStatus.CREATED,
    response: invitationResponseSchema,
    hasInput: true,
    roles: ['owner', 'admin'],
    errors: ['ALREADY_MEMBER'],
  })
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: inviteMemberSchema }) input: InviteMemberInput,
  ): Promise<InvitationResponse> {
    return this.invitations.invite({ tenantId, userId: user.id }, input);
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
    return this.invitations.accept(user, token);
  }
}
