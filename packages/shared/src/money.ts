/**
 * How many decimals a currency has, from ISO 4217. Not from Intl: its answer
 * depends on the version of Node or the browser (0 for HUF instead of 2), and a
 * different answer would change the meaning of every stored price.
 */
const digitsByCurrency = new Map(
  Object.entries({
    0: 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF',
    3: 'BHD IQD JOD KWD LYD OMR TND',
    4: 'CLF UYW',
  }).flatMap(([digits, codes]) => codes.split(' ').map((code) => [code, Number(digits)] as const)),
);

export const currencyDigits = (currency: string): number => digitsByCurrency.get(currency) ?? 2;

/**
 * The least that a card payment can be, in minor units, as Stripe publishes it:
 * https://docs.stripe.com/currencies#minimum-and-maximum-charge-amounts. Customers can only
 * pay online in these currencies. For all of them, Stripe counts the decimals as we do.
 */
const onlineMinimums = new Map(
  Object.entries({
    ...{ USD: 50, AED: 200, ARS: 50, AUD: 50, BRL: 50, CAD: 50, CHF: 50, COP: 50, CZK: 1500 },
    ...{ DKK: 250, EUR: 50, GBP: 30, HKD: 400, HUF: 17500, IDR: 50, ILS: 50, INR: 50 },
    ...{ JPY: 50, KRW: 50, MXN: 1000, MYR: 200, NOK: 300, NZD: 50, PHP: 50, PLN: 200 },
    ...{ RON: 200, RUB: 50, SEK: 300, SGD: 50, THB: 1000, ZAR: 50 },
  }),
);

/** Undefined when customers cannot pay online in this currency. */
export const onlineMinimum = (currency: string): number | undefined => onlineMinimums.get(currency);

export interface ServicePayment {
  priceMinor: number;
  paymentMode: 'none' | 'deposit' | 'full';
  /** Only for a deposit */
  depositMinor: number | null;
}

/** What a customer pays online when booking. The rest is paid at the appointment. */
export function dueOnline({ priceMinor, paymentMode, depositMinor }: ServicePayment): number {
  if (paymentMode === 'none') return 0;
  return paymentMode === 'full' ? priceMinor : (depositMinor ?? 0);
}

/** Why customers cannot pay this online, or undefined when they can. */
export function paymentProblem(
  service: ServicePayment,
  currency: string,
): 'currency' | 'too_low' | 'not_below_price' | undefined {
  if (service.paymentMode === 'none') return undefined;
  const minimum = onlineMinimum(currency);
  if (minimum === undefined) return 'currency';
  if (dueOnline(service) < minimum) return 'too_low';
  const isDeposit = service.paymentMode === 'deposit';
  return isDeposit && dueOnline(service) >= service.priceMinor ? 'not_below_price' : undefined;
}

/** In minor units. The database checks the same limit. */
export const MAX_PRICE_MINOR = 1_000_000_000;

/**
 * Minor units from what someone typed: "85", "85.50" or "85,50" for EUR. Returns
 * undefined instead of guessing, because "1.200" can mean two things.
 */
export function parsePrice(text: string, currency: string): number | undefined {
  const [, whole, decimals = ''] = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim()) ?? [];
  const digits = currencyDigits(currency);
  if (whole === undefined || decimals.length > digits) return undefined;
  const minor = Number(whole + decimals.padEnd(digits, '0'));
  return minor <= MAX_PRICE_MINOR ? minor : undefined;
}

/** The opposite of parsePrice, for a form: 8500 EUR → "85", 8550 EUR → "85.50". */
export function priceText(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  const text = String(minor).padStart(digits + 1, '0');
  const split = text.length - digits;
  const decimals = text.slice(split);
  return /[1-9]/.test(decimals) ? `${text.slice(0, split)}.${decimals}` : text.slice(0, split);
}
