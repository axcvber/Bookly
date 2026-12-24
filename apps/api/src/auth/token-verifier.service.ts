import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { Env } from '../env.js';
import type { AuthenticatedUser } from './current-user.js';

const claimsSchema = z.object({
  sub: z.uuid(),
  email: z.email(),
  // Supabase's API keys are signed with the same key, as anon or service_role.
  role: z.literal('authenticated'),
});

// The token is at fault. Anything else, such as Supabase being down, is not the
// user's mistake and must not look like a failed login.
const tokenErrors = [
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
  errors.JWKSNoMatchingKey,
];

@Injectable()
export class TokenVerifierService {
  private readonly issuer: string;
  private readonly keys: JWTVerifyGetKey;

  constructor(config: ConfigService<Env, true>) {
    this.issuer = `${config.get('SUPABASE_PUBLIC_URL', { infer: true })}/auth/v1`;
    // Fetches the public keys once and again when an unknown key shows up.
    const auth = `${config.get('SUPABASE_URL', { infer: true })}/auth/v1`;
    this.keys = createRemoteJWKSet(new URL(`${auth}/.well-known/jwks.json`));
  }

  async verify(token: string): Promise<AuthenticatedUser> {
    let payload: unknown;
    try {
      ({ payload } = await jwtVerify(token, this.keys, {
        algorithms: ['ES256'],
        issuer: this.issuer,
        audience: 'authenticated',
        requiredClaims: ['exp', 'sub'],
      }));
    } catch (error) {
      if (tokenErrors.some((type) => error instanceof type)) throw new UnauthorizedException();
      throw error;
    }
    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) throw new UnauthorizedException();
    return { id: claims.data.sub, email: claims.data.email };
  }
}
