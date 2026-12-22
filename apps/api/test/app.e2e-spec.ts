import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';

describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    // Fixed values, so the test does not depend on a local .env file.
    vi.stubEnv('API_PORT', '3001');
    vi.stubEnv('DATABASE_URL', 'postgresql://bookly_app:pw@localhost:5432/postgres');
    vi.stubEnv('REDIS_URL', 'redis://localhost:6379');
    vi.stubEnv('SUPABASE_URL', 'http://localhost:8000');
    const { AppModule } = await import('./../src/app.module.js');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer()).get('/health').expect(200).expect({ status: 'ok' });
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
});
