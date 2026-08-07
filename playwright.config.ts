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
  // Game tests wait on real animation: an arrow arcs for over a second, the bot
  // takes a beat to reply, and the engine chunk has to download first. The 30s
  // default expires mid-test and reports as a failure that looks like a bug.
  timeout: 90_000,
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
