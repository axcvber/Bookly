import type { Database, MemberRole } from '@bookly/db';
import { changeRole, leaveBusiness, listMembers, removeMember, type Actor } from '@bookly/domain';
import type { MemberResponse } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class MembersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(actor: Actor): Promise<MemberResponse[]> {
    return listMembers(this.db, actor);
  }

  changeRole(actor: Actor, memberId: string, role: MemberRole): Promise<MemberResponse> {
    return changeRole(this.db, actor, memberId, role);
  }

  remove(actor: Actor, memberId: string): Promise<void> {
    return removeMember(this.db, actor, memberId);
  }

  leave(actor: Actor): Promise<void> {
    return leaveBusiness(this.db, actor);
  }

  /** The role someone has in a business right now, if any. */
  async findRole({ tenantId, userId }: Actor): Promise<MemberRole | undefined> {
    const memberships = await this.db.findMembershipsByUser(userId);
    return memberships.find((item) => item.tenantId === tenantId)?.role;
  }
}
