/** What a customer has paid online, not what they still have to. */
export const paidMinorOf = (
  payment: { status: 'open' | 'paid'; amountMinor: number } | null,
): number => (payment?.status === 'paid' ? payment.amountMinor : 0);
