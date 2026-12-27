import { defineConfig, devices } from '@playwright/test';

// PLAYWRIGHT_WEBKIT_PATH is only needed where WebKit wasn't installed by "npx playwright install webkit".
const executablePath = process.env.PLAYWRIGHT_WEBKIT_PATH || undefined;
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  use: { baseURL: 'http://localhost:4173/daily-planner/', timezoneId: 'America/New_York', contextOptions: { reducedMotion: 'reduce' }, launchOptions: { executablePath } },
  projects: [
    { name: 'iPhone', use: { ...devices['iPhone 15'] }, testIgnore: /wide/ },
    { name: 'iPad landscape', use: { ...devices['iPad (gen 7) landscape'] }, testMatch: /wide/ },
    { name: 'iPhone landscape', use: { ...devices['iPhone 15 landscape'] }, testMatch: /wide/ },
  ],
  webServer: { command: 'node scripts/serve.mjs', url: 'http://localhost:4173/daily-planner/', reuseExistingServer: false },
});
