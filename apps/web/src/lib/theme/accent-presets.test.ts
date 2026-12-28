import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { accentTokens, contrastRatio } from '@bookly/shared';
import { accentPresets, DEFAULT_ACCENT, isAccent } from './accent-presets';

it('the default is the colour of the design', () => {
  const css = readFileSync(`${import.meta.dirname}/../../../../../docs/design/tokens.css`, 'utf8');
  expect(css).toContain(`--color-primary: ${DEFAULT_ACCENT};`);
  expect(accentPresets[0]?.value).toBe(DEFAULT_ACCENT);
});

it.each(accentPresets)('$label is used as it is, without darkening it', ({ value }) => {
  expect(isAccent(value)).toBe(true);
  const tokens = accentTokens(value);
  expect(tokens['--color-primary']).toBe(value);
  expect(contrastRatio(value, tokens['--color-on-primary'])).toBeGreaterThanOrEqual(4.5);
});
