import type { Database, MemberRole, TenantTx } from '@bookly/db';
import type { MemberResponse } from '@bookly/shared';
import { DomainError } from './errors.js';

/** Who does something, and in which business. */
export interface Actor {
  tenantId: string;
  userId: string;
}

export async function listMembers(
  db: Database,
  { tenantId, userId }: Actor,
): Promise<MemberResponse[]> {
  const members = await db.withTenant(tenantId, (tx) =>
    tx.membership.findMany({ where: { tenantId }, orderBy: { createdAt: 'asc' } }),
  );
  return members.map((member) => toResponse(member, userId));
}

export async function changeRole(
  db: Database,
  actor: Actor,
  memberId: string,
  role: MemberRole,
): Promise<MemberResponse> {
  return db.withTenant(actor.tenantId, async (tx) => {
    const { target } = await lockTeam(tx, actor, memberId, role);
    if (target.role === role) return toResponse(target, actor.userId);
    if (target.role === 'owner') await assertAnotherOwner(tx, actor.tenantId);

    const updated = await tx.membership.update({ where: { id: memberId }, data: { role } });
    await audit(tx, actor, 'member.role_changed', target.userId, { from: target.role, to: role });
    return toResponse(updated, actor.userId);
  });
}

export async function removeMember(db: Database, actor: Actor, memberId: string): Promise<void> {
  await db.withTenant(actor.tenantId, async (tx) => {
    const { target } = await lockTeam(tx, actor, memberId);
    if (target.role === 'owner') await assertAnotherOwner(tx, actor.tenantId);
    await tx.membership.delete({ where: { id: memberId } });
    await audit(tx, actor, 'member.removed', target.userId, { role: target.role });
  });
}

export async function leaveBusiness(db: Database, actor: Actor): Promise<void> {
  await db.withTenant(actor.tenantId, async (tx) => {
    const { self } = await lockTeam(tx, actor);
    if (self.role === 'owner') await assertAnotherOwner(tx, actor.tenantId);
    await tx.membership.delete({ where: { id: self.id } });
    await audit(tx, actor, 'member.left', actor.userId, { role: self.role });
  });
}

/**
 * Makes changes to a team run one after another. Otherwise two owners could
 * demote each other at the same moment and leave the business without one.
 * Everything is read after the lock, so the rules see the latest state.
 */
async function lockTeam(tx: TenantTx, actor: Actor): Promise<{ self: Member }>;
async function lockTeam(
  tx: TenantTx,
  actor: Actor,
  memberId: string,
  newRole?: MemberRole,
): Promise<{ self: Member; target: Member }>;
async function lockTeam(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  memberId?: string,
  newRole?: MemberRole,
): Promise<{ self: Member; target?: Member }> {
  await tx.$queryRaw`select id from app.tenants where id = ${tenantId}::uuid for no key update`;

  const self = await tx.membership.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
  });
  if (!self) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  if (memberId === undefined) return { self };

  if (self.role === 'staff') {
    throw new DomainError('ROLE_NOT_ALLOWED', 'Only owners and admins can manage the team.');
  }
  const target = await tx.membership.findUnique({ where: { id: memberId } });
  if (!target) throw new DomainError('MEMBER_NOT_FOUND', 'This person is not on the team.');
  if (self.role !== 'owner' && (target.role === 'owner' || newRole === 'owner')) {
    throw new DomainError('ROLE_NOT_ALLOWED', 'Only an owner can do this to or for an owner.');
  }
  // A slip would lock them out of the settings. An owner can do it for them.
  if (self.role === 'admin' && newRole !== undefined && target.id === self.id) {
    throw new DomainError('ROLE_NOT_ALLOWED', 'Ask an owner to change your role.');
  }
  return { self, target };
}

async function assertAnotherOwner(tx: TenantTx, tenantId: string): Promise<void> {
  const owners = await tx.membership.count({ where: { tenantId, role: 'owner' } });
  if (owners < 2) {
    throw new DomainError('LAST_OWNER', 'A business needs an owner. Make someone else one first.');
  }
}

function audit(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  targetUserId: string,
  data: Record<string, string>,
) {
  return tx.auditLogEntry.create({
    data: { tenantId, actor: `user:${userId}`, action, target: `user:${targetUserId}`, data },
  });
}

interface Member {
  id: string;
  userId: string;
  email: string;
  role: MemberRole;
  createdAt: Date;
}

function toResponse(member: Member, currentUserId: string): MemberResponse {
  const { id, userId, email, role, createdAt } = member;
  return { id, email, role, joinedAt: createdAt.toISOString(), isYou: userId === currentUserId };
}
