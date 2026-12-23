import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { testEnv } from '@bookly/db/testing';
import { importJWK, SignJWT, UnsecuredJWT, type CryptoKey, type JWK } from 'jose';
import { startApi, type TestApi } from './api.js';

let api: TestApi;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());

const refused = { code: 'NOT_SIGNED_IN', message: 'Sign in to continue.' };
const issuer = () => `${testEnv('SUPABASE_URL')}/auth/v1`;

/** The key that Supabase Auth signs with, so each check is tested on its own. */
async function realKey() {
  const [jwk] = JSON.parse(testEnv('JWT_KEYS').replace(/^'|'$/g, '')) as (JWK & { kid: string })[];
  if (!jwk) throw new Error('JWT_KEYS is empty');
  // Only 'sign': jose refuses a key that may both sign and verify.
  const key = await importJWK({ ...jwk, key_ops: ['sign'] }, 'ES256');
  return { key: key as CryptoKey, kid: jwk.kid };
}

const validClaims = () => ({
  iss: issuer(),
  aud: 'authenticated',
  sub: randomUUID(),
  exp: Math.floor(Date.now() / 1000) + 60,
  email: 'someone@bookly.test',
  role: 'authenticated',
});

async function sign(change: Record<string, unknown> = {}) {
  const { key, kid } = await realKey();
  return new SignJWT({ ...validClaims(), ...change })
    .setProtectedHeader({ alg: 'ES256', kid })
    .sign(key);
}

describe('signing in', () => {
  it('accepts a token from Supabase Auth', async () => {
    const { id, email, token } = await api.signUp();
    const response = await api.call('get', '/me', token);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id, email, businesses: [] });
  });

  // Proves that the refusals below come from the one thing they change.
  it('accepts a token signed by this test', async () => {
    expect((await api.call('get', '/me', await sign())).status).toBe(200);
  });

  it.each([
    ['expired', { exp: 1 }],
    ['without an expiry', { exp: undefined }],
    ['from another issuer', { iss: 'https://evil.example/auth/v1' }],
    ['for another audience', { aud: 'other' }],
    ['with the anon role', { role: 'anon' }],
    ['with the service role', { role: 'service_role' }],
    ['without an email', { email: undefined }],
    ['with an ID that is not a UUID', { sub: 'admin' }],
  ])('refuses a token %s', async (_name, change) => {
    const response = await api.call('get', '/me', await sign(change));
    expect(response.status).toBe(401);
    expect(response.body).toEqual(refused);
  });

  it('refuses a token signed with another key', async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { kid } = await realKey();
    const token = await new SignJWT(validClaims())
      .setProtectedHeader({ alg: 'ES256', kid })
      .sign(privateKey);
    expect((await api.call('get', '/me', token)).status).toBe(401);
  });

  it('refuses an unsigned token', async () => {
    const token = new UnsecuredJWT(validClaims()).encode();
    expect((await api.call('get', '/me', token)).status).toBe(401);
  });

  it.each([
    'ANON_KEY_ASYMMETRIC',
    'SERVICE_ROLE_KEY_ASYMMETRIC',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_SECRET_KEY',
  ])('refuses the Supabase API key %s', async (name) => {
    expect((await api.call('get', '/me', testEnv(name))).status).toBe(401);
  });

  it.each(['', 'Bearer', 'Bearer ', 'Basic abc', 'Bearer nonsense'])(
    'refuses the header "%s"',
    async (header) => {
      const response = await api.call('get', '/me').set('authorization', header);
      expect(response.status).toBe(401);
      expect(response.body).toEqual(refused);
    },
  );
});
