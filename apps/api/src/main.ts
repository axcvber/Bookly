import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Env } from './env.js';
import { AppLogger } from './logging/app-logger.js';
import { useRequestLog } from './logging/request-log.js';
import { serveOpenApiDocs } from './openapi/openapi.js';

async function bootstrap() {
  const logger = new AppLogger({ json: process.env['NODE_ENV'] === 'production' });
  const app = await NestFactory.create(AppModule, { logger, rawBody: true });
  useRequestLog(app);
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  if (config.get('API_DOCS', { infer: true })) serveOpenApiDocs(app);
  await app.listen(config.get('API_PORT', { infer: true }));
}
await bootstrap();
