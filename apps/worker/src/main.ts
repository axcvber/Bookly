import { REDACTED_FIELDS } from '@bookly/shared';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // The same format as the API. The jobs get their own ID when they exist.
  const json = process.env['NODE_ENV'] === 'production';
  const logger = new ConsoleLogger({
    json,
    colors: !json,
    flattenParams: true,
    redact: REDACTED_FIELDS,
  });
  const app = await NestFactory.createApplicationContext(AppModule, { logger });
  app.enableShutdownHooks();
}
await bootstrap();
