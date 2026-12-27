// Creates the database roles and the bucket for images in the local services. Safe
// to run again.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = `${import.meta.dirname}/..`;
for (const name of ['BOOKLY_MIGRATOR_PASSWORD', 'BOOKLY_APP_PASSWORD', 'SUPABASE_SECRET_KEY']) {
  if (!process.env[name]) throw new Error(`${name} is missing. Run pnpm env:setup.`);
}

const psql = ['psql', '-qX', '-U', 'supabase_admin', '-h', 'localhost', '-d', 'postgres'];
function runSql(file: string): void {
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
      input: readFileSync(`${root}/infra/database/${file}`),
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  );
}
runSql('roles.sql');
console.log('The roles bookly_migrator and bookly_app are ready');
runSql('realtime.sql');
console.log('Live updates are allowed');

const bucket = 'bookly';
const response = await fetch('http://localhost:8000/storage/v1/bucket', {
  method: 'POST',
  headers: {
    apikey: process.env['SUPABASE_SECRET_KEY'] ?? '',
    'content-type': 'application/json',
  },
  // Public to read, as in production. Only the API can write.
  body: JSON.stringify({ id: bucket, name: bucket, public: true }),
});
const answer = (await response.json()) as { error?: string };
if (!response.ok && answer.error !== 'Duplicate') {
  throw new Error(`Creating the bucket returned ${response.status}: ${answer.error}`);
}
console.log(`The bucket ${bucket} is ready`);
