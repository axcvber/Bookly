import { randomUUID } from 'node:crypto';
import { openTestDatabase, testEnv } from '@bookly/db/testing';
import type { INestApplication, LoggerService, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { useRequestLog } from '../src/logging/request-log.js';
import { serveOpenApiDocs } from '../src/openapi/openapi.js';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

async function supabase<T>(path: string, key: string, body: unknown): Promise<T> {
  const response = await fetch(`${testEnv('SUPABASE_URL')}/auth/v1${path}`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Supabase Auth answered ${response.status} to ${path}`);
  return (await response.json()) as T;
}

/** The whole API, with real accounts from Supabase Auth. */
export async function startApi({
  docs = false,
  controllers = [],
  logger,
}: { docs?: boolean; controllers?: Type[]; logger?: LoggerService } = {}) {
  const module = await Test.createTestingModule({ imports: [AppModule], controllers }).compile();
  const app = module.createNestApplication<INestApplication<App>>({ rawBody: true });
  if (logger) app.useLogger(logger);
  useRequestLog(app);
  if (docs) serveOpenApiDocs(app);
  await app.init();

  const database = openTestDatabase();
  const userIds: string[] = [];

  return {
    app,
    db: database.db,

    async signUp(email = `${randomUUID()}@bookly.test`): Promise<TestUser> {
      const password = randomUUID();
      const { id } = await supabase<{ id: string }>(
        '/admin/users',
        testEnv('SUPABASE_SECRET_KEY'),
        { email, password, email_confirm: true },
      );
      userIds.push(id);
      const session = await supabase<{ access_token: string }>(
        '/token?grant_type=password',
        testEnv('SUPABASE_PUBLISHABLE_KEY'),
        { email, password },
      );
      return { id, email, token: session.access_token };
    },

    call(method: HttpMethod, path: string, token?: string) {
      const call = request(app.getHttpServer())[method](path);
      return token ? call.set('authorization', `Bearer ${token}`) : call;
    },

    async stop() {
      await app.close();
      await database.cleanUp(userIds);
    },
  };
}

export type TestApi = Awaited<ReturnType<typeof startApi>>;
