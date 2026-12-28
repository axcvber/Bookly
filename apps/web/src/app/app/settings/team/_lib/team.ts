import type { MemberResponse } from '@bookly/shared';

type Role = MemberResponse['role'];

export interface TeamActions {
  /** Roles to choose from, with the current one. Empty: nothing can be changed. */
  roles: Role[];
  canRemove: boolean;
  /** Why nothing can be changed, when that is not obvious. */
  reason?: string;
}

const none: TeamActions = { roles: [], canRemove: false };

/**
 * What to offer for a member, following the rules in ARCHITECTURE.md §5. The API
 * checks them again and decides.
 */
export function teamActions(
  myRole: Role,
  member: Pick<MemberResponse, 'role' | 'isYou'>,
  owners: number,
): TeamActions {
  if (myRole === 'staff') return none;
  if (myRole === 'admin' && (member.role === 'owner' || member.isYou)) return none;
  if (member.role === 'owner' && owners < 2) {
    return { ...none, reason: 'A business needs an owner' };
  }
  return {
    roles: myRole === 'owner' ? ['owner', 'admin', 'staff'] : ['admin', 'staff'],
    // You leave through the business menu, where everyone finds it.
    canRemove: !member.isYou,
  };
}
