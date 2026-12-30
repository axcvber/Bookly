import { z } from 'zod';

/** Whether customers can pay this business online. Details are only at Stripe. */
export const paymentAccountResponseSchema = z.object({
  /** `none`: nothing is connected yet. */
  status: z.enum(['none', 'incomplete', 'in_review', 'ready', 'refused', 'closed']),
  /** Stripe wants something from the owner. Also possible when the status is `ready`. */
  needsAction: z.boolean(),
  /** Connecting needs one. */
  hasCountry: z.boolean(),
});
export type PaymentAccountResponse = z.output<typeof paymentAccountResponseSchema>;

/** The address of Stripe's form. It works once and for a few minutes. */
export const onboardingLinkResponseSchema = z.object({ url: z.url() });
export type OnboardingLinkResponse = z.output<typeof onboardingLinkResponseSchema>;
