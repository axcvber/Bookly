import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

// Next.js only loads .env files from its own folder, and ours is shared at the
// root. Variables that are already set win, so deployments are not affected.
const rootEnv = `${import.meta.dirname}/../../.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
