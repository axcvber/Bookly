import { expect, it } from 'vitest';
import { slugify } from './slug.js';

it.each([
  ['Atelier Nord', 'atelier-nord'],
  ['Frisør & Søn', 'frisor-son'],
  ['  Café   Zoë!  ', 'cafe-zoe'],
  ['Straße 42', 'strasse-42'],
  ['Салон', 'business'],
  ['---', 'business'],
])('turns "%s" into "%s"', (name, slug) => {
  expect(slugify(name)).toBe(slug);
});

it('stays valid when a long name is cut', () => {
  expect(slugify(`${'a'.repeat(49)} b`)).toBe('a'.repeat(49));
});
