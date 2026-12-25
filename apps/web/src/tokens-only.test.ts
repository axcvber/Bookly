import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Colours come from docs/design/tokens.css, so that a business can replace the
// accent and nothing falls out of the design.
const rawColor =
  /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|color-mix)\(|-(red|green|blue|yellow|gray|grey|zinc|slate|neutral|stone|black|white)(-\d+)?\b(?=[\s'"`/])/i;

// Except /dev/components, which tries out other accents.
const files = globSync('**/*.tsx', { cwd: import.meta.dirname }).filter(
  (file) => !file.startsWith('app/dev/'),
);

it('finds the components', () => {
  expect(files.length).toBeGreaterThan(20);
});

it.each(files)('%s uses no raw colours', (file) => {
  const lines = readFileSync(`${import.meta.dirname}/${file}`, 'utf8')
    .split('\n')
    .map((line) => line.replaceAll(/(on-)?staff-\w+(-container)?/g, ''))
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && rawColor.test(line));
  expect(lines).toEqual([]);
});

it.each(['bg-white', 'text-red-500', 'bg-[#fff]', 'fill-[rgb(0,0,0)]'])(
  'would catch %s',
  (name) => {
    expect(rawColor.test(`className="${name}"`)).toBe(true);
  },
);
