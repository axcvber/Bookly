import type { Database } from '@bookly/db';
import {
  acceptInvitation,
  cancelInvitation,
  inviteMember,
  listInvitations,
  type Actor,
} from '@bookly/domain';
import type {
  InvitationResponse,
  InviteMemberInput,
  MembershipResponse,
  OpenInvitation,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';
import { invitationLimits } from '../limits/limits.js';
import { LimitsService } from '../limits/limits.service.js';

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    private readonly limits: LimitsService,
  ) {}

  list(tenantId: string): Promise<OpenInvitation[]> {
    return listInvitations(this.db, { tenantId, now: new Date() });
  }

  async invite(actor: Actor, input: InviteMemberInput): Promise<InvitationResponse> {
    await this.limits.count([
      { name: 'invite-user', who: actor.userId, ...invitationLimits.user },
      { name: 'invite-business', who: actor.tenantId, ...invitationLimits.business },
    ]);
    const linkSecret = this.config.get('BOOKING_LINK_SECRET', { infer: true });
    const context = { ...actor, now: new Date(), linkSecret };
    const invitation = await inviteMember(this.db, context, input);
    const webUrl = this.config.get('WEB_URL', { infer: true });
    return {
      id: invitation.id,
      url: new URL(`/invite/${invitation.token}`, webUrl).toString(),
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  cancel(actor: Actor, invitationId: string): Promise<void> {
    return cancelInvitation(this.db, actor, invitationId);
  }

  accept(user: AuthenticatedUser, token: string): Promise<MembershipResponse> {
    return acceptInvitation(this.db, { user, token, now: new Date() });
  }
}
