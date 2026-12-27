import type { LivePassResponse } from '@bookly/shared';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import type { Env } from '../env.js';

/** How long someone who left the team can still hear that something changed. */
const LIFETIME_SEC = 10 * 60;

/**
 * Makes passes for Supabase Realtime. It has its own secret, so a login does not work
 * there, and a pass does not work anywhere else. infra/database/realtime.sql reads
 * `tenant_id`.
 */
@Injectable()
export class LivePassService {
  private readonly secret: Uint8Array;

  constructor(config: ConfigService<Env, true>) {
    this.secret = new TextEncoder().encode(config.get('REALTIME_JWT_SECRET', { infer: true }));
  }

  /** Only after checking that the person belongs to this business. */
  async issue(tenantId: string): Promise<LivePassResponse> {
    const token = await new SignJWT({ role: 'authenticated', tenant_id: tenantId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime(`${LIFETIME_SEC}s`)
      .sign(this.secret);
    return { token, channel: `calendar:${tenantId}`, expiresInSec: LIFETIME_SEC };
  }
}
