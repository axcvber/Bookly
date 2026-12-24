import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { Env } from '../env.js';
import { TokenVerifierService } from './token-verifier.service.js';

const publicUrl = 'https://bookly.test';
const id = '0b0f3c6e-6f6b-4f0e-9d5c-2f4b8a1c7d10';

describe('TokenVerifierService, with a private address for Supabase', () => {
  let supabase: Server;
  let privateUrl: string;
  let verifier: TokenVerifierService;
  let sign: (issuer: string) => Promise<string>;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'ES256', use: 'sig' };
    supabase = createServer((request, response) => {
      response.statusCode = request.url === '/auth/v1/.well-known/jwks.json' ? 200 : 404;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((done) => supabase.listen(0, '127.0.0.1', done));
    privateUrl = `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`;
    verifier = new TokenVerifierService(
      new ConfigService<Env, true>({ SUPABASE_URL: privateUrl, SUPABASE_PUBLIC_URL: publicUrl }),
    );
    sign = (issuer) =>
      new SignJWT({ email: 'someone@bookly.test', role: 'authenticated' })
        .setProtectedHeader({ alg: 'ES256', kid: 'k' })
        .setIssuer(issuer)
        .setAudience('authenticated')
        .setSubject(id)
        .setExpirationTime('1m')
        .sign(privateKey);
  });
  afterAll(() => supabase.close());

  it('gets the keys from the private address and expects the public one in tokens', async () => {
    const token = await sign(`${publicUrl}/auth/v1`);
    expect(await verifier.verify(token)).toEqual({ id, email: 'someone@bookly.test' });
  });

  it('refuses tokens that name the private address', async () => {
    const token = await sign(`${privateUrl}/auth/v1`);
    await expect(verifier.verify(token)).rejects.toThrow(UnauthorizedException);
  });
});
