import { SignJWT } from 'jose';
import type { DemoEnv } from './env.js';

export interface NewAccount {
  id: string;
  email: string;
  password: string;
}

/** Creates and deletes logins in Supabase Auth, as its administrator. */
export class Accounts {
  constructor(
    private readonly env: Pick<DemoEnv, 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'JWT_SECRET'>,
  ) {}

  /** Confirmed, so that no email is sent. */
  async create({ id, email, password }: NewAccount): Promise<void> {
    await this.send('POST', '', { id, email, password, email_confirm: true });
  }

  /** Safe to repeat. */
  async remove(id: string): Promise<void> {
    await this.send('DELETE', `/${id}`, {}, [404]);
  }

  private async send(method: string, path: string, body: object, alsoFine: number[] = []) {
    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, JWT_SECRET } = this.env;
    const token = await new SignJWT({ role: 'service_role' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1m')
      .sign(new TextEncoder().encode(JWT_SECRET));
    const url = `${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...(SUPABASE_PUBLISHABLE_KEY && { apikey: SUPABASE_PUBLISHABLE_KEY }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && !alsoFine.includes(response.status)) {
      throw new Error(`Supabase Auth answered ${response.status} to ${method}`);
    }
  }
}
