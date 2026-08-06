import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/**
 * Smoke coverage only: every page loads, renders, and logs no errors.
 *
 * Deliberately not trying to Playwright-test gameplay — driving a game loop
 * from an automation harness is slow, flaky, and tells you far less than the
 * pure-logic Vitest suites do. This catches broken builds, and that is its job.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Mobile matters more than desktop here, so it is a first-class run.
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npm run build && NODE_ENV=production PORT=${PORT} node dist-server/index.js`,
    port: PORT,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
