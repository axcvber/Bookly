import 'server-only';
import { countryCodes } from '@bookly/shared';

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

const regions = new Intl.DisplayNames('en', { type: 'region' });

export const countries = countryCodes
  .map((value) => ({ value, label: regions.of(value) ?? value }))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));
