// Proves that the local services work the way the project relies on.
// "Healthy" containers are not enough: this uses them like the apps will.
import { execFile } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const run = promisify(execFile);
const supabase = 'http://localhost:8000';
const mailpit = 'http://localhost:8025';
const composeFile = `${import.meta.dirname}/../infra/local/compose.yml`;
const publishableKey = required('SUPABASE_PUBLISHABLE_KEY');
const secretKey = required('SUPABASE_SECRET_KEY');
const realtimeSecret = required('REALTIME_JWT_SECRET');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run pnpm env:setup.`);
  return value;
}

function expect(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function request(url: string, key?: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(key && { apikey: key }) },
    ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { status: response.status, body };
}

async function inContainer(service: string, ...command: string[]): Promise<string> {
  const args = ['compose', '-f', composeFile, 'exec', '-T', service, ...command];
  const { stdout } = await run('docker', args, { timeout: 15_000 });
  return stdout.trim();
}

const sql = (query: string) => inContainer('db', 'psql', '-U', 'postgres', '-Atc', query);

async function until<T>(what: string, attempt: () => Promise<T | undefined>): Promise<T> {
  for (let tries = 0; tries < 20; tries++) {
    const result = await attempt();
    if (result !== undefined) return result;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Signs up a throwaway user, checks the email and the login, then removes both. */
async function signUpAndLogIn() {
  const email = `check-${randomUUID()}@bookly.test`;
  const password = randomUUID();
  const signUp = await request(`${supabase}/auth/v1/signup`, publishableKey, {
    method: 'POST',
    body: { email, password },
  });
  expect(signUp.status === 200, `sign-up returned ${signUp.status}`);
  const user = `${supabase}/auth/v1/admin/users/${(signUp.body as { id: string }).id}`;

  try {
    const search = `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`;
    await until('the confirmation email', async () => {
      const { body } = await request(search);
      return (body as { messages: unknown[] }).messages[0];
    });
    await request(search, undefined, { method: 'DELETE' });

    await request(user, secretKey, { method: 'PUT', body: { email_confirm: true } });
    const login = await request(`${supabase}/auth/v1/token?grant_type=password`, publishableKey, {
      method: 'POST',
      body: { email, password },
    });
    expect(login.status === 200, `login returned ${login.status}`);
    const [header = ''] = (login.body as { access_token: string }).access_token.split('.');
    const { alg } = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg: string };
    expect(alg === 'ES256', `login token is signed with ${alg}`);
  } finally {
    const removed = await request(user, secretKey, { method: 'DELETE' });
    expect(removed.status === 200, `could not delete the test user ${email}`);
  }
}

function joinRealtimeChannel(): Promise<void> {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 60;
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role: 'authenticated', exp })}`;
  const pass = `${body}.${createHmac('sha256', realtimeSecret).update(body).digest('base64url')}`;
  const url = `ws://localhost:8001/realtime/v1/websocket?vsn=1.0.0&apikey=${pass}`;
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('no answer to the channel join')), 10_000);
    socket.onerror = () => finish(new Error('the connection failed'));
    socket.onopen = () =>
      socket.send(
        JSON.stringify({ topic: 'realtime:check', event: 'phx_join', payload: {}, ref: '1' }),
      );
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as { ref?: string; payload?: { status?: string } };
      if (message.ref !== '1') return;
      finish(message.payload?.status === 'ok' ? undefined : new Error('the join was refused'));
    };
  });
}

const checks: Record<string, () => Promise<void>> = {
  'PostgreSQL is version 17': async () => {
    const version = await sql('show server_version_num');
    expect(version.startsWith('17'), `found ${version}`);
  },
  'btree_gist is available for the double-booking constraint': async () => {
    const found = await sql(
      "select count(*) from pg_available_extensions where name = 'btree_gist'",
    );
    expect(found === '1', 'the extension is missing');
  },
  'the postgres role is not a superuser': async () => {
    const superuser = await sql("select rolsuper from pg_roles where rolname = 'postgres'");
    expect(superuser === 'f', 'it is a superuser');
  },
  'Auth publishes an ES256 key and nothing secret': async () => {
    const { body } = await request(`${supabase}/auth/v1/.well-known/jwks.json`);
    const { keys } = body as { keys: Record<string, string>[] };
    expect(keys.length === 1 && keys[0]?.alg === 'ES256', 'expected exactly one ES256 key');
    expect(!('d' in keys[0]) && !('k' in keys[0]), 'a private key is public');
  },
  'sign-up sends an email and login works': signUpAndLogIn,
  'Storage accepts the secret key and refuses no key': async () => {
    const url = `${supabase}/storage/v1/bucket`;
    const allowed = await request(url, secretKey);
    const refused = await request(url);
    expect(allowed.status === 200, `with the key it returned ${allowed.status}`);
    expect(refused.status >= 400, `without a key it returned ${refused.status}`);
  },
  'Realtime accepts a channel': joinRealtimeChannel,
  'Redis keeps jobs (append-only file, noeviction)': async () => {
    const config = await inContainer(
      'redis',
      ...['redis-cli', 'config', 'get', 'appendonly', 'maxmemory-policy'],
    );
    expect(/appendonly\s+yes/.test(config), 'appendonly is off');
    expect(/maxmemory-policy\s+noeviction/.test(config), 'eviction is on');
  },
  'the Data API is not reachable': async () => {
    const { status } = await request(`${supabase}/rest/v1/`, secretKey);
    expect(status >= 400, `it returned ${status}`);
  },
};

const results = await Promise.all(
  Object.entries(checks).map(async ([name, check]) => {
    try {
      await check();
      console.log(`ok    ${name}`);
      return true;
    } catch (error) {
      console.log(`FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }),
);
if (results.includes(false)) process.exitCode = 1;
