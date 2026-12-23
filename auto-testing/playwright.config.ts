import { defineConfig, devices } from '@playwright/test';
import { adminBaseUrl, isPublicEnv } from './env-config.js';

export default defineConfig({
  testDir: './e2e',
  timeout: process.env.SLOWMO ? 120000 : 30000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }]
  ],
  use: {
    baseURL: adminBaseUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: isPublicEnv ? 20000 : 10000,
    navigationTimeout: isPublicEnv ? 30000 : 15000,
    launchOptions: {
      slowMo: process.env.SLOWMO ? Number(process.env.SLOWMO) : 0,
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

