import { createHash, randomBytes } from 'node:crypto';
import { isUniqueViolation, type Database } from '@bookly/db';
import type { InviteMemberInput, MembershipResponse } from '@bookly/shared';
import { DomainError } from './errors.js';

const VALID_FOR_DAYS = 7;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface NewInvitation {
  id: string;
  /** Returned once and never stored. Do not log it. */
  token: string;
  expiresAt: Date;
}

export async function inviteMember(
  db: Database,
  { tenantId, userId, now }: { tenantId: string; userId: string; now: Date },
  { email, role }: InviteMemberInput,
): Promise<NewInvitation> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + VALID_FOR_DAYS * 24 * 60 * 60 * 1000);

  return db.withTenant(tenantId, async (tx) => {
    // Read here and not taken from the caller, so it is never out of date.
    const inviter = await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
    });
    if (!inviter) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
    if (inviter.role === 'staff') {
      throw new DomainError('ROLE_NOT_ALLOWED', 'Only owners and admins can invite people.');
    }

    // A new link replaces the old one.
    await tx.invitation.deleteMany({ where: { tenantId, email, acceptedAt: null } });
    const invitation = await tx.invitation.create({
      data: { tenantId, email, role, tokenHash: hashToken(token), expiresAt },
    });
    await tx.auditLogEntry.create({
      data: {
        tenantId,
        actor: `user:${userId}`,
        action: 'member.invited',
        target: `invitation:${invitation.id}`,
        data: { role },
      },
    });
    return { id: invitation.id, token, expiresAt };
  });
}

/** `user` must come from a verified login with a confirmed email address. */
export async function acceptInvitation(
  db: Database,
  { user, token, now }: { user: { id: string; email: string }; token: string; now: Date },
): Promise<MembershipResponse> {
  const notFound = () =>
    new DomainError('INVITATION_NOT_FOUND', 'This invitation does not exist or was replaced.');

  const ref = await db.findInvitationByTokenHash(hashToken(token));
  if (!ref) throw notFound();
  const { tenantId, invitationId } = ref;

  try {
    return await db.withTenant(tenantId, async (tx) => {
      const invitation = await tx.invitation.findUnique({ where: { id: invitationId } });
      if (!invitation) throw notFound();
      // First, so that nobody else learns anything about the invitation.
      if (invitation.email !== user.email.toLowerCase()) {
        throw new DomainError(
          'INVITATION_WRONG_EMAIL',
          'This invitation was sent to another email address.',
        );
      }

      // The condition makes the database pick one winner among parallel requests.
      const claimed = await tx.invitation.updateMany({
        where: { id: invitationId, acceptedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now },
      });
      if (claimed.count === 0) {
        const membership = await tx.membership.findUnique({
          where: { tenantId_userId: { tenantId, userId: user.id } },
        });
        const current = await tx.invitation.findUnique({ where: { id: invitationId } });
        if (!current) throw notFound();
        if (!current.acceptedAt) {
          throw new DomainError('INVITATION_EXPIRED', 'This invitation has expired.');
        }
        // A second click by the same person: they are in, so it is not an error.
        if (membership) return { tenantId, role: membership.role };
        throw new DomainError('INVITATION_USED', 'This invitation was already used.');
      }

      const { id, role } = await tx.membership.create({
        data: { tenantId, userId: user.id, role: invitation.role },
      });
      await tx.auditLogEntry.create({
        data: {
          tenantId,
          actor: `user:${user.id}`,
          action: 'member.joined',
          target: `membership:${id}`,
          data: { role },
        },
      });
      return { tenantId, role };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new DomainError('ALREADY_MEMBER', 'You already belong to this business.');
    }
    throw error;
  }
}
