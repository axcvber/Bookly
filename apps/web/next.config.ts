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
  // Only for the image: `next start`, which the browser tests use, cannot run it.
  ...(process.env.STANDALONE && {
    output: 'standalone',
    outputFileTracingRoot: `${import.meta.dirname}/../..`,
  }),
  poweredByHeader: false,
  // The rest of the browser protection. The policy for scripts is in proxy.ts.
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        // Browsers ignore it without HTTPS, so it does not affect development.
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
};

export default nextConfig;
