// FTO-1 — /fifty-to-one, measured over out/ (tests/reader/app-server.mjs), signed out, at 390 px
// and 1440 px. The spec refuses every request that is not to this harness or to Google Fonts, so
// nothing reaches production (tests/fifty-to-one/page.spec.mjs).
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.APP_PORT || 4331;

export default defineConfig({
  testDir: '.',
  testMatch: 'page.spec.mjs',
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 0 : 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    serviceWorkers: 'block',
    launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu', '--disable-software-rasterizer', '--disable-background-networking', '--disable-features=IsolateOrigins,site-per-process,TranslateUI'] },
  },
  projects: [
    { name: 'phone-390', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `node ${new URL('../reader/app-server.mjs', import.meta.url).pathname}`,
    url: `http://127.0.0.1:${PORT}/fifty-to-one.html`,
    reuseExistingServer: true,
    timeout: 20000,
    env: { APP_PORT: String(PORT) },
  },
});
