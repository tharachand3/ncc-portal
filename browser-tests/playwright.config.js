import { defineConfig, devices } from '@playwright/test';

// CHROMIUM_PATH is for a computer where Playwright may not download its own browser.
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {};
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

export default defineConfig({
  testDir: '.',
  outputDir: 'report/files',
  fullyParallel: Boolean(process.env.SPREAD), // the tests of one file share a portal; files run side by side
  workers: process.env.CI ? 2 : 4,
  retries: 0, // a test that passes only at the second try hides a fault
  forbidOnly: Boolean(process.env.CI),
  timeout: 45000,
  expect: { timeout: 7000 },
  reporter: [['list'], ['html', { outputFolder: 'report/playwright', open: 'never' }], ['./phone-report.js']],
  use: { locale: 'en-IN', timezoneId: 'Asia/Kolkata', actionTimeout: 8000, navigationTimeout: 15000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'phone', testIgnore: /pages/, use: { ...phone, launchOptions } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, launchOptions } },
    // Safari's engine, only where Playwright can fetch it: on GitHub.
    ...(process.env.CI ? [{ name: 'iphone', testIgnore: /pages/, use: { ...devices['iPhone 15'] } }] : []),
  ],
});
