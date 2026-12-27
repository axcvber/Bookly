import type { TenantTx } from '@bookly/db';
import { DomainError } from './errors.js';
import type { Actor } from './members.js';

/** Who looks at the calendar or changes it. */
export interface Viewer {
  /** Owners and admins. Everyone else only has to do with their own appointments. */
  isManager: boolean;
  /** Their own staff profile, if there is one. */
  own: string | undefined;
}

/** The role is read here again, so that no caller can forget it. */
export async function findViewer(tx: TenantTx, { tenantId, userId }: Actor): Promise<Viewer> {
  const member = await tx.membership.findFirst({
    where: { tenantId, userId },
    include: { staff: { select: { id: true } } },
  });
  if (!member) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return { isManager: member.role !== 'staff', own: member.staff?.id };
}

export const mayUse = ({ isManager, own }: Viewer, staffId: string): boolean =>
  isManager || own === staffId;
