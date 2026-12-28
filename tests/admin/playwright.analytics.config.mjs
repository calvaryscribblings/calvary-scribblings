import { defineConfig, devices } from '@playwright/test';

// MKT-1 — /admin/analytics on the emulators, signed in as a founder. The same fence as
// tests/gifts/playwright.config.mjs: localhost only, invented records, nothing touches production.
//
//   npm run test:analytics:ui
const PORT = process.env.ANALYTICS_UI_PORT || 4391;

export default defineConfig({
  testDir: '.',
  testMatch: 'analytics.spec.mjs',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 300000,
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
    launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] },
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    cwd: new URL('../../', import.meta.url).pathname,
    url: `http://localhost:${PORT}/about`,
    reuseExistingServer: false,
    timeout: 240000,
    env: {
      NEXT_PUBLIC_FB_EMULATOR: '1',
      FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      GOOGLE_APPLICATION_CREDENTIALS: '',
    },
  },
});
