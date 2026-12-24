import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3100';
const apiURL = 'http://localhost:3101';

// The API reads the shared settings. CI sets the variables itself.
const rootEnv = `${import.meta.dirname}/../../.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: { baseURL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  // The two widths of the mocks.
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  // Their own ports, so that the tests can run next to `pnpm dev`.
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      env: { API_PORT: '3101', WEB_URL: baseURL },
      url: `${apiURL}/health`,
    },
    {
      command: 'pnpm exec next dev --port 3100',
      env: { E2E: '1', WEB_URL: baseURL, API_URL: apiURL },
      url: `${baseURL}/health`,
    },
  ],
});
