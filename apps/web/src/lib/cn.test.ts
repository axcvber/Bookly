import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cn } from './cn';

const tokens = readFileSync(`${import.meta.dirname}/../../../../docs/design/tokens.css`, 'utf8');
const names = (prefix: string) =>
  [...tokens.matchAll(new RegExp(`^  --${prefix}-([a-z-]+?):`, 'gm'))]
    .map((match) => match[1] ?? '')
    .filter((name) => !name.includes('--'));

// Read from tokens.css, so a new token that cn does not know fails here.
it.each(names('text'))('keeps text-%s next to a colour, and lets it be replaced', (name) => {
  expect(cn(`text-${name}`, 'text-primary')).toBe(`text-${name} text-primary`);
  expect(cn('text-body-md', `text-${name}`)).toBe(`text-${name}`);
});

it.each(names('radius').filter((name) => name.length > 2))('replaces rounded-%s', (name) => {
  expect(cn(`rounded-${name}`, 'rounded-full')).toBe('rounded-full');
});

it.each(names('spacing'))('replaces p-%s', (name) => {
  expect(cn(`p-${name}`, 'p-2')).toBe('p-2');
});
