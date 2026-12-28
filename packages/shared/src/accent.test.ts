import { describe, expect, it } from 'vitest';
import { accentTokens, contrastRatio } from './accent.js';

// Every 51st step of each channel: 216 colours across the whole range, plus
// greys, where neither white nor dark text is readable around the middle.
const steps = [0, 51, 102, 153, 204, 255];
const hex = (...parts: number[]) =>
  `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
const colors = [
  ...steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => hex(r, g, b)))),
  ...Array.from({ length: 64 }, (_, index) => hex(index * 4, index * 4, index * 4)),
];

describe('accentTokens', () => {
  it('makes every pair readable for any colour', () => {
    const unreadable = colors.filter((color) => {
      const t = accentTokens(color);
      return !(
        contrastRatio(t['--color-primary'], t['--color-on-primary']) >= 4.5 &&
        contrastRatio(t['--color-primary-container'], t['--color-on-primary-container']) >= 4.5 &&
        contrastRatio(t['--color-primary-tint'], t['--color-on-primary-tint']) >= 4.5 &&
        contrastRatio(t['--color-primary-strong'], '#ffffff') >= 4.5 &&
        contrastRatio(t['--color-primary-strong'], '#efeded') >= 4.5
      );
    });
    expect(unreadable).toEqual([]);
  });

  it('keeps a dark accent as it is', () => {
    expect(accentTokens('#005136')).toMatchObject({
      '--color-primary': '#005136',
      '--color-on-primary': '#ffffff',
      '--color-primary-strong': '#005136',
    });
  });

  it('puts dark text on a light accent, and darkens it only for text and focus rings', () => {
    const tokens = accentTokens('#ffd400');
    expect(tokens['--color-primary']).toBe('#ffd400');
    expect(tokens['--color-on-primary']).toBe('#1b1c1c');
    expect(tokens['--color-primary-strong']).not.toBe('#ffd400');
  });

  it.each(['red', '#fff', '#005136;}body{display:none', '', '#00513g'])('refuses "%s"', (value) => {
    expect(() => accentTokens(value)).toThrow();
  });
});
