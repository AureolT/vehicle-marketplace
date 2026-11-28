import { defineConfig, devices } from '@playwright/test';
import { API_URL, backendEnv, ROOT_DIR, SITE_PORT, SITE_URL } from './support/env.ts';

const ci = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  globalSetup: './support/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: ci ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: SITE_URL,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: `${ROOT_DIR}/backend`,
      url: `${API_URL}/api/v1/health`,
      env: backendEnv(),
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm exec next start -p ${SITE_PORT}`,
      cwd: `${ROOT_DIR}/frontend`,
      url: SITE_URL,
      env: { NEXT_DIST_DIR: '.next-e2e', API_URL, NEXT_TELEMETRY_DISABLED: '1' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
