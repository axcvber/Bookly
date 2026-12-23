import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

// Next.js only loads .env files from its own folder, and ours is shared at the
// root. Variables that are already set win, so deployments are not affected.
const rootEnv = `${import.meta.dirname}/../../.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // The browser tests use their own folder, so they can run next to `pnpm dev`.
  ...(process.env.E2E && {
    distDir: '.next-e2e',
    typescript: { tsconfigPath: 'tsconfig.e2e.json' },
  }),
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
};

export default nextConfig;
