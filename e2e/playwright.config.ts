import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @repo/api dev',
      port: 3000,
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
      cwd: ROOT,
      env: {
        EMAIL_DRIVER: 'file',
        NODE_ENV: 'test',
      },
    },
    {
      command: 'pnpm --filter @repo/web dev',
      port: 5173,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      cwd: ROOT,
    },
  ],
  globalSetup: './helpers/global-setup.ts',
});
