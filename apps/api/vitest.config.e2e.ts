import { defineConfig } from 'vitest/config';

// Uses the real local services: run pnpm services:up and pnpm db:migrate first.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    setupFiles: ['test/load-env.ts'],
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
