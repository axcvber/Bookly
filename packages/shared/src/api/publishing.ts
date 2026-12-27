import { z } from 'zod';

/** How far a business is on its way to its first online booking. */
export const setupResponseSchema = z.object({
  /** Whether customers can book online. */
  isPublished: z.boolean(),
  hasServices: z.boolean(),
  /** Whether someone who can be booked offers one of them and has working hours. */
  hasStaff: z.boolean(),
});
export type SetupResponse = z.output<typeof setupResponseSchema>;

export const setPublishedSchema = z.object({ isPublished: z.boolean() });
export type SetPublishedInput = z.output<typeof setPublishedSchema>;
