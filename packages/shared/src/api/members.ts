import { z } from 'zod';
import { memberRoleSchema } from './common.js';

export const memberResponseSchema = z.object({
  id: z.uuid(),
  /** The address they joined with. */
  email: z.string(),
  role: memberRoleSchema,
  joinedAt: z.iso.datetime(),
  isYou: z.boolean(),
});
export type MemberResponse = z.output<typeof memberResponseSchema>;

export const memberListResponseSchema = z.object({ members: z.array(memberResponseSchema) });
export type MemberListResponse = z.output<typeof memberListResponseSchema>;

export const changeRoleSchema = z.object({ role: memberRoleSchema });
export type ChangeRoleInput = z.output<typeof changeRoleSchema>;
