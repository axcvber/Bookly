import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // Next.js provides it. Outside of Next.js there is no browser to protect.
    alias: { 'server-only': 'next/dist/compiled/server-only/empty.js' },
  },
  test: { include: ['src/**/*.test.ts'] },
});
