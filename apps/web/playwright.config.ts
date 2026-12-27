import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3100';
const apiURL = 'http://localhost:3101';

// The API reads the shared settings. CI sets the variables itself.
const rootEnv = `${import.meta.dirname}/../../.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// `pnpm e2e:build`: the same tests against a production build.
const isBuild = Boolean(process.env.E2E_BUILD);

const customerPages = ['**/booking.spec.ts', '**/manage.spec.ts'];
// /dev/components does not exist in production.
const onlyInDevelopment = isBuild ? ['**/components.spec.ts'] : [];

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: { baseURL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  // The two widths of the mocks. Each test runs once: what customers open as on a
  // phone, the rest as on a computer.
  projects: [
    {
      name: 'mobile',
      testMatch: customerPages,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: 'desktop',
      testIgnore: [...customerPages, ...onlyInDevelopment],
      use: { viewport: { width: 1440, height: 900 } },
    },
  ],
  // Their own ports, so that the tests can run next to `pnpm dev`.
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      env: { API_PORT: '3101', WEB_URL: baseURL },
      url: `${apiURL}/health`,
    },
    {
      command: `pnpm exec next ${isBuild ? 'start' : 'dev'} --port 3100`,
      env: {
        E2E: '1',
        WEB_URL: baseURL,
        API_URL: apiURL,
        // Another address than SUPABASE_URL, as in production.
        SUPABASE_PUBLIC_URL: 'http://supabase.test',
      },
      url: `${baseURL}/health`,
    },
  ],
});
