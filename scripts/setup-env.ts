// Creates .env and infra/local/.env with random secrets for local development.
// If they exist, it only adds variables that newer versions of the project need.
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

const appPassword = hex(16);
const migratorPassword = hex(16);
const migratorUrl = `postgresql://bookly_migrator:${migratorPassword}@localhost:5432`;
// Used nowhere else, so they can be added to an existing setup.
const migratorValues = {
  BOOKLY_MIGRATOR_PASSWORD: migratorPassword,
  MIGRATION_DATABASE_URL: `${migratorUrl}/postgres?schema=app`,
  SHADOW_DATABASE_URL: `${migratorUrl}/bookly_shadow?schema=app`,
};
const publishableKey = opaqueKey('sb_publishable_');

function fill(example: string, values: Record<string, string>): string {
  let content = readFileSync(example, 'utf8');
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    if (!line.test(content)) throw new Error(`${name} is not in ${example}`);
    content = content.replace(line, () => `${name}=${value}`);
  }
  const empty = [...content.matchAll(/^(\w+)=$/gm)].map((match) => match[1]);
  if (empty.length > 0) throw new Error(`No value for ${empty.join(', ')}`);
  return content;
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
  const current = readFileSync(targets.services, 'utf8');
  const missing = Object.entries(migratorValues).filter(
    ([name]) => !new RegExp(`^${name}=`, 'm').test(current),
  );
  if (missing.length === 0) {
    console.log('Nothing to do: both files already exist and are complete');
    return;
  }
  if (missing.length !== Object.keys(migratorValues).length) {
    throw new Error('Some bookly_migrator variables are missing. Remove the rest and run again.');
  }
  const lines = missing.map(([name, value]) => `${name}=${value}\n`).join('');
  appendFileSync(targets.services, `${current.endsWith('\n') ? '' : '\n'}${lines}`);
  console.log(`Added ${missing.map(([name]) => name).join(', ')} to infra/local/.env`);
}

const app = fill(`${targets.app}.example`, {
  DATABASE_URL: `postgresql://bookly_app:${appPassword}@localhost:5432/postgres`,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
});
const services = fill(`${targets.services}.example`, {
  POSTGRES_PASSWORD: hex(16),
  BOOKLY_APP_PASSWORD: appPassword,
  ...migratorValues,
  JWT_SECRET: jwtSecret,
  // Single quotes stop Docker Compose from interpreting the JSON.
  JWT_KEYS: `'${JSON.stringify([privateJwk, legacyJwk])}'`,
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

// `wx` refuses to overwrite; 0600 keeps other users of this machine out.
writeFileSync(targets.app, app, { flag: 'wx', mode: 0o600 });
writeFileSync(targets.services, services, { flag: 'wx', mode: 0o600 });
console.log('Created .env and infra/local/.env');
