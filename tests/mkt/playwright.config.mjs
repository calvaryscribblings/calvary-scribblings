import { defineConfig, devices } from '@playwright/test';

// MKT-1 stage two — the newsletter, sharing and sources in real pages, on the emulators (auth,
// database). The fence is tests/mkt/harness.mjs's: localhost, and the newsletter Worker answered by
// the test. Invented stories, readers and addresses; nothing touches production.
//
//   npm run test:mkt:ui
const PORT = process.env.MKT_UI_PORT || 4392;

export default defineConfig({
  testDir: '.',
  testMatch: process.env.MKT_SPEC || '*.spec.mjs',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90000,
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
