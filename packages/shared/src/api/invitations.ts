import { z } from 'zod';
import { emailSchema, memberRoleSchema } from './common.js';

export const inviteMemberSchema = z.object({
  email: emailSchema,
  /** Nobody becomes an owner through an invitation. */
  role: memberRoleSchema.exclude(['owner']),
});
export type InviteMemberInput = z.output<typeof inviteMemberSchema>;

export const invitationResponseSchema = z.object({
  id: z.uuid(),
  /** Shown only once: the token in it is not stored. */
  url: z.url(),
  expiresAt: z.iso.datetime(),
});
export type InvitationResponse = z.output<typeof invitationResponseSchema>;

export const acceptInvitationSchema = z.object({
  /** The last part of the invitation link. */
  token: z.string().min(1).max(200),
});
export type AcceptInvitationInput = z.output<typeof acceptInvitationSchema>;

export const membershipResponseSchema = z.object({
  tenantId: z.uuid(),
  role: memberRoleSchema,
});
export type MembershipResponse = z.output<typeof membershipResponseSchema>;

/** Without the link: only its hash is stored. */
export const openInvitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: memberRoleSchema,
  expiresAt: z.iso.datetime(),
  isExpired: z.boolean(),
});
export type OpenInvitation = z.output<typeof openInvitationSchema>;

export const invitationListResponseSchema = z.object({
  invitations: z.array(openInvitationSchema),
});
export type InvitationListResponse = z.output<typeof invitationListResponseSchema>;
