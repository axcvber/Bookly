import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Only the Prisma CLI uses this file, and it connects as bookly_migrator. The
// apps connect as bookly_app and never see these URLs.
const localEnv = `${import.meta.dirname}/../../infra/local/.env`;
if (existsSync(localEnv)) process.loadEnvFile(localEnv);

const shadowDatabaseUrl = process.env['SHADOW_DATABASE_URL'];

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env['MIGRATION_DATABASE_URL'] ?? '',
    // Production has none: only drafting a migration needs it.
    ...(shadowDatabaseUrl && { shadowDatabaseUrl }),
  },
  // Supabase Auth owns auth.users. Prisma may reference it but never change it.
  experimental: { externalTables: true },
  tables: { external: ['auth.users'] },
  migrations: {
    path: 'prisma/migrations',
    // The shadow database has no Supabase, so it gets a stand-in.
    initShadowDb: `
      create schema if not exists auth;
      create table if not exists auth.users (id uuid primary key);
    `,
  },
});
