// Creates the database roles in the local database. Safe to run again.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = `${import.meta.dirname}/..`;
for (const name of ['BOOKLY_MIGRATOR_PASSWORD', 'BOOKLY_APP_PASSWORD']) {
  if (!process.env[name]) throw new Error(`${name} is missing. Run pnpm env:setup.`);
}

const psql = ['psql', '-qX', '-U', 'supabase_admin', '-h', 'localhost', '-d', 'postgres'];
execFileSync(
  'docker',
  [
    ...['compose', '-f', `${root}/infra/local/compose.yml`, 'exec', '-T'],
    // Names only: docker reads the values from the environment, so they do not
    // show up in the process list.
    ...['-e', 'BOOKLY_MIGRATOR_PASSWORD', '-e', 'BOOKLY_APP_PASSWORD'],
    ...['db', ...psql, '-v', 'shadow_database=bookly_shadow'],
  ],
  {
    input: readFileSync(`${root}/infra/database/roles.sql`),
    stdio: ['pipe', 'inherit', 'inherit'],
  },
);
console.log('The roles bookly_migrator and bookly_app are ready');
