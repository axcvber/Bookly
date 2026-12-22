import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { appDatabaseUrlSchema, InvalidEnvError, parseEnv, portSchema } from './env.js';

const schema = z.object({ PORT: portSchema, DATABASE_URL: appDatabaseUrlSchema });
const valid = { PORT: '3001', DATABASE_URL: 'postgresql://bookly_app:pw@localhost:5432/postgres' };

function errorFor(source: Record<string, string>): string {
  try {
    parseEnv(schema, source);
  } catch (error) {
    if (error instanceof InvalidEnvError) return error.message;
    throw error;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('returns typed values', () => {
    expect(parseEnv(schema, valid).PORT).toBe(3001);
  });

  it('names every missing or empty variable', () => {
    const message = errorFor({ PORT: '' });
    expect(message).toContain('PORT: is missing');
    expect(message).toContain('DATABASE_URL: is missing');
  });

  it('never prints a value', () => {
    const message = errorFor({
      PORT: 'secret-port',
      DATABASE_URL: 'postgresql://postgres:s3cret@localhost:5432/postgres',
    });
    expect(message).toContain('PORT');
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toMatch(/secret-port|s3cret/);
  });
});

describe('appDatabaseUrlSchema', () => {
  it.each(['postgres', 'supabase_admin', 'bookly_migrator', 'BOOKLY_APP', ''])(
    'rejects the user "%s"',
    (user) => {
      const url = `postgresql://${user}:pw@localhost:5432/postgres`;
      expect(appDatabaseUrlSchema.safeParse(url).success).toBe(false);
    },
  );

  it('rejects other databases and text that is not a URL', () => {
    expect(appDatabaseUrlSchema.safeParse('mysql://bookly_app:pw@localhost/db').success).toBe(
      false,
    );
    expect(appDatabaseUrlSchema.safeParse('bookly_app').success).toBe(false);
  });
});
