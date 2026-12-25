import 'server-only';

/** Built on the server, so that both forms and every browser show the same lists. */
export const timezones = [
  ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC'),
  'UTC',
];

const names = new Intl.DisplayNames('en', { type: 'currency' });

export const currencies = Intl.supportedValuesOf('currency').map((value) => ({
  value,
  label: `${value} – ${names.of(value)}`,
}));
