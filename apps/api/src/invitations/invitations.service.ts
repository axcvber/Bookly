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

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  list(tenantId: string): Promise<OpenInvitation[]> {
    return listInvitations(this.db, { tenantId, now: new Date() });
  }

  async invite(actor: Actor, input: InviteMemberInput): Promise<InvitationResponse> {
    const invitation = await inviteMember(this.db, { ...actor, now: new Date() }, input);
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
