// Applies the migrations as bookly_migrator. Safe to run again.
import { spawnSync } from 'node:child_process';

const db = `${import.meta.dirname}/../packages/db`;

function prisma(...args: string[]): { ok: boolean; output: string } {
  const result = spawnSync(`${db}/node_modules/.bin/prisma`, args, {
    cwd: db,
    encoding: 'utf8',
    // The update notice recommends Prisma 8, which we chose not to use yet.
    env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
}

// See prisma/migrations/0_baseline for the reason.
const baseline = prisma('migrate', 'resolve', '--applied', '0_baseline');
const alreadyDone = baseline.output.includes('P3008');
if (!baseline.ok && !alreadyDone) {
  console.error(baseline.output);
  process.exit(1);
}

const deploy = prisma('migrate', 'deploy');
console.log(deploy.output);
process.exit(deploy.ok ? 0 : 1);
