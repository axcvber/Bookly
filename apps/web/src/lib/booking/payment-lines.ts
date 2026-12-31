import { formatPrice } from '@/lib/format';

const LOCALE = 'en-GB';

interface Amounts {
  priceMinor: number;
  /** The part of it that is paid online */
  onlineMinor: number;
  currency: string;
}

/** What is paid online and what at the appointment. Nothing if all of it is paid there. */
export function paymentLines(
  { priceMinor, onlineMinor, currency }: Amounts,
  /** For example "Pay now" */
  onlineLabel: string,
): { label: string; amount: string }[] {
  if (onlineMinor === 0) return [];
  const line = (label: string, minor: number) => ({
    ...{ label, amount: formatPrice(minor, currency, LOCALE) },
  });
  const rest = priceMinor - onlineMinor;
  return [line(onlineLabel, onlineMinor), ...(rest > 0 ? [line('At your appointment', rest)] : [])];
}
