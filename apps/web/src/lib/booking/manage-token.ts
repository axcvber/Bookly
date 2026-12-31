// The link to manage an appointment is a secret, and Stripe's script knows the address of the
// payment page. So the token waits in this tab instead, for the confirmation.

const keyOf = (paymentId: string) => `manage-token:${paymentId}`;

export function keepManageToken(paymentId: string, token: string): void {
  try {
    window.sessionStorage.setItem(keyOf(paymentId), token);
  } catch {
    // Switched off in this browser. The email has the link, too.
  }
}

export function findManageToken(paymentId: string): string | undefined {
  try {
    return window.sessionStorage.getItem(keyOf(paymentId)) ?? undefined;
  } catch {
    return undefined;
  }
}
