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
