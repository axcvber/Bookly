// Creates .env and infra/local/.env with random secrets for local development.
// If they exist, it only adds variables that newer versions of the project need.
// With --production it creates infra/dokploy/.env instead.
// The keys match Supabase's own utils/generate-keys.sh and add-new-auth-keys.sh.
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = `${import.meta.dirname}/..`;
const targets = { app: `${root}/.env`, services: `${root}/infra/local/.env` };

const hex = (bytes: number) => randomBytes(bytes).toString('hex');
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

const jwtSecret = hex(32);
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const { x, y, d, crv } = privateKey.export({ format: 'jwk' });
const kid = randomUUID();
const publicJwk = { kty: 'EC', kid, use: 'sig', key_ops: ['verify'], alg: 'ES256', crv, x, y };
const privateJwk = { ...publicJwk, key_ops: ['sign', 'verify'], d };
const legacyJwk = { kty: 'oct', k: Buffer.from(jwtSecret).toString('base64url'), alg: 'HS256' };

function apiToken(alg: 'HS256' | 'ES256', role: 'anon' | 'service_role'): string {
  const iat = Math.floor(Date.now() / 1000);
  const fiveYears = 5 * 365 * 24 * 60 * 60;
  const header = alg === 'ES256' ? { alg, typ: 'JWT', kid } : { alg, typ: 'JWT' };
  const body = `${encode(header)}.${encode({ role, iss: 'supabase', iat, exp: iat + fiveYears })}`;
  const signature =
    alg === 'ES256'
      ? sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' })
      : createHmac('sha256', jwtSecret).update(body).digest();
  return `${body}.${signature.toString('base64url')}`;
}

function opaqueKey(prefix: string): string {
  const key = prefix + randomBytes(17).toString('base64url').slice(0, 22);
  const checksum = createHash('sha256').update(`supabase-self-hosted|${key}`).digest('base64url');
  return `${key}_${checksum.slice(0, 8)}`;
}

// Filled in by hand, see the comments in the example files.
const optional = new Set(['GOOGLE_CLIENT_ID', 'GOOGLE_SECRET', 'RESEND_API_KEY', 'S3_ENDPOINT']);

const appPassword = hex(16);
const migratorPassword = hex(16);
const migratorUrl = `postgresql://bookly_migrator:${migratorPassword}@localhost:5432`;
// Used nowhere else, so they can be added to an existing setup.
const migratorValues: Record<string, string> = {
  BOOKLY_MIGRATOR_PASSWORD: migratorPassword,
  MIGRATION_DATABASE_URL: `${migratorUrl}/postgres?schema=app`,
  SHADOW_DATABASE_URL: `${migratorUrl}/bookly_shadow?schema=app`,
};
// In both files, so each group can only be added together.
const storageValues: Record<string, string> = {
  S3_ACCESS_KEY_ID: hex(16),
  S3_SECRET_ACCESS_KEY: hex(32),
};
const realtimeValues: Record<string, string> = { REALTIME_JWT_SECRET: hex(32) };
const sharedValues = { ...storageValues, ...realtimeValues };
// Only in the .env of the apps.
const appValues: Record<string, string> = { BOOKING_LINK_SECRET: hex(32) };
// Stripe creates the real ones. With these the apps start, and the tests can sign events
// themselves.
const stripeValues: Record<string, string> = {
  STRIPE_SECRET_KEY: `sk_test_${hex(32)}`,
  STRIPE_PUBLISHABLE_KEY: `pk_test_${hex(32)}`,
  STRIPE_CONNECT_WEBHOOK_SECRET: `whsec_${hex(32)}`,
  STRIPE_BILLING_WEBHOOK_SECRET: `whsec_${hex(32)}`,
};
const publishableKey = opaqueKey('sb_publishable_');
// Single quotes stop Docker Compose from interpreting the JSON.
const jwtKeys = `'${JSON.stringify([privateJwk, legacyJwk])}'`;

function fill(example: string, values: Record<string, string>): string {
  let content = readFileSync(example, 'utf8');
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    if (!line.test(content)) throw new Error(`${name} is not in ${example}`);
    content = content.replace(line, () => `${name}=${value}`);
  }
  const empty = [...content.matchAll(/^(\w+)=$/gm)]
    .map((match) => match[1] ?? '')
    .filter((name) => !optional.has(name));
  if (empty.length > 0) throw new Error(`No value for ${empty.join(', ')}`);
  return content;
}

// `wx` refuses to overwrite; 0600 keeps other users of this machine out.
const create = (path: string, content: string) =>
  writeFileSync(path, content, { flag: 'wx', mode: 0o600 });

if (process.argv.includes('--production')) {
  const target = `${root}/infra/dokploy/.env`;
  if (existsSync(target)) {
    // New secrets would no longer match the ones in the running database.
    console.error(`${target} already exists. Nothing was changed.`);
    process.exit(1);
  }
  // Cloudflare creates the keys for R2, and Stripe its own.
  for (const name of Object.keys({ ...storageValues, ...stripeValues })) optional.add(name);
  const content = fill(`${target}.example`, {
    POSTGRES_PASSWORD: hex(16),
    BOOKLY_APP_PASSWORD: appPassword,
    BOOKLY_MIGRATOR_PASSWORD: migratorPassword,
    JWT_SECRET: jwtSecret,
    JWT_KEYS: jwtKeys,
    SUPABASE_PUBLISHABLE_KEY: publishableKey,
    ...appValues,
    ...realtimeValues,
    REALTIME_SECRET_KEY_BASE: hex(32),
    REALTIME_DB_ENC_KEY: hex(8),
  });
  create(target, content);
  console.log('Created infra/dokploy/.env. See infra/dokploy/README.md for the next steps.');
  process.exit(0);
}

const existing = Object.values(targets).filter((path) => existsSync(path));
if (existing.length === 1) {
  console.error(`Only ${existing[0]} exists. Restore the other file, or delete this one.`);
  process.exit(1);
}
if (existing.length === 2) {
  addMissing();
  process.exit(0);
}

/** Never replaces a value: the database already stores the old ones. */
function addMissing(): void {
  let added = false;
  const inFile = (target: string, name: string) =>
    new RegExp(`^${name}=`, 'm').test(readFileSync(target, 'utf8'));
  for (const group of [storageValues, realtimeValues]) {
    const names = Object.keys(group);
    const found = Object.values(targets).flatMap((target) =>
      names.map((name) => inFile(target, name)),
    );
    if (found.includes(true) && found.includes(false)) {
      throw new Error(`Some of ${names.join(', ')} are missing. Remove the rest and run again.`);
    }
  }
  for (const target of Object.values(targets)) {
    const current = readFileSync(target, 'utf8');
    const has = (name: string) => inFile(target, name);
    const example = readFileSync(`${target}.example`, 'utf8');
    const missing = [...example.matchAll(/^(\w+)=(.*)$/gm)]
      .map((match) => ({ name: match[1] ?? '', value: match[2] ?? '' }))
      .filter(({ name }) => !has(name));

    const migrator = missing.filter(({ name }) => name in migratorValues);
    if (migrator.length > 0 && migrator.length !== Object.keys(migratorValues).length) {
      throw new Error('Some bookly_migrator variables are missing. Remove the rest and run again.');
    }

    const lines = missing.map(({ name, value }) => {
      const generated = { ...migratorValues, ...sharedValues, ...appValues, ...stripeValues };
      const filled = generated[name] ?? value;
      if (filled === '' && !optional.has(name)) {
        throw new Error(`${name} is missing in ${target} and has to match other secrets there.`);
      }
      return `${name}=${filled}\n`;
    });
    if (lines.length === 0) continue;
    appendFileSync(target, `${current.endsWith('\n') ? '' : '\n'}${lines.join('')}`);
    console.log(`Added ${missing.map(({ name }) => name).join(', ')} to ${target}`);
    added = true;
  }
  if (!added) console.log('Nothing to do: both files already exist and are complete');
}

const app = fill(`${targets.app}.example`, {
  DATABASE_URL: `postgresql://bookly_app:${appPassword}@localhost:5432/postgres`,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
  ...sharedValues,
  ...appValues,
  ...stripeValues,
});
const services = fill(`${targets.services}.example`, {
  POSTGRES_PASSWORD: hex(16),
  BOOKLY_APP_PASSWORD: appPassword,
  ...migratorValues,
  ...sharedValues,
  JWT_SECRET: jwtSecret,
  JWT_KEYS: jwtKeys,
  JWT_JWKS: `'${JSON.stringify({ keys: [publicJwk, legacyJwk] })}'`,
  ANON_KEY: apiToken('HS256', 'anon'),
  SERVICE_ROLE_KEY: apiToken('HS256', 'service_role'),
  ANON_KEY_ASYMMETRIC: apiToken('ES256', 'anon'),
  SERVICE_ROLE_KEY_ASYMMETRIC: apiToken('ES256', 'service_role'),
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
  SUPABASE_SECRET_KEY: opaqueKey('sb_secret_'),
  SECRET_KEY_BASE: hex(32),
  REALTIME_DB_ENC_KEY: hex(8),
  PG_META_CRYPTO_KEY: hex(16),
  DASHBOARD_PASSWORD: hex(16),
});

create(targets.app, app);
create(targets.services, services);
console.log('Created .env and infra/local/.env');
