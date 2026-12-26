import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '../../../..');

/** `@bookly/db/admin` bypasses Row-Level Security, so nothing else may use it. */
it('only the demos import the admin connection', () => {
  const sources = ['apps', 'packages'].flatMap((group) =>
    readdirSync(join(root, group)).flatMap((name) => {
      const folder = join(root, group, name, 'src');
      try {
        return readdirSync(folder, { recursive: true, encoding: 'utf8' })
          .filter((file) => /\.tsx?$/.test(file) && !file.includes('generated'))
          .map((file) => join(folder, file));
      } catch {
        return [];
      }
    }),
  );
  expect(sources.length).toBeGreaterThan(100);
  const users = sources
    .filter((file) =>
      /from '(@bookly\/db\/admin|\.\/admin(\.js)?)'/.test(readFileSync(file, 'utf8')),
    )
    .map((file) => relative(root, file));
  expect(users.sort()).toEqual(['apps/api/src/demos/cli.ts', 'apps/api/src/demos/demos.ts']);
});
