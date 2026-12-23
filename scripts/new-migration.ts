// Drafts a migration from the difference between schema.prisma and the existing
// migrations: pnpm db:new-migration add_services
//
// It replaces `prisma migrate dev`, which sees Supabase's own auth tables as
// drift and offers to reset the auth schema.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const name = process.argv[2] ?? '';
if (!/^[a-z0-9_]+$/.test(name)) {
  console.error('Give the migration a name, for example: pnpm db:new-migration add_services');
  process.exit(1);
}

const db = `${import.meta.dirname}/../packages/db`;
mkdirSync(`${db}/prisma/migrations`, { recursive: true });
const sql = execFileSync(
  `${db}/node_modules/.bin/prisma`,
  [
    ...['migrate', 'diff', '--script'],
    ...['--from-migrations', 'prisma/migrations', '--to-schema', 'prisma/schema.prisma'],
  ],
  {
    cwd: db,
    env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);

const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const directory = `${db}/prisma/migrations/${timestamp}_${name}`;
mkdirSync(directory);
writeFileSync(`${directory}/migration.sql`, sql);
console.log(`Created ${directory}/migration.sql
Before running pnpm db:migrate, review it and add by hand: RLS policies, grants
for bookly_app and check constraints. Remove any statement about the auth schema.`);
