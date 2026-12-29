// FTO-6 — the judge's name down the reading page, and the pages' own questions (ask.spec.mjs), in Chromium and WebKit, against the emulators
// (project demo-calvary-fto). `next dev` with the emulator switch, which only connects on
// localhost; the page's /api/fifty-to-one/* calls are handed to the real Functions in the test
// process (tests/fifty-to-one/watermark.spec.mjs). Nothing reaches production.
//
//   npm run test:fto:watermark
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.FTO_WM_PORT || 4362;

export default defineConfig({
  testDir: '.',
  testMatch: ['watermark.spec.mjs', 'ask.spec.mjs'],
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 480000,
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  },
  webServer: {
    command: `NEXT_PUBLIC_FB_EMULATOR=1 npx next dev -p ${PORT}`,
    cwd: new URL('../../', import.meta.url).pathname,
    url: `http://localhost:${PORT}/fifty-to-one`,
    reuseExistingServer: false,
    timeout: 240000,
    env: { NEXT_PUBLIC_FB_EMULATOR: '1' },
  },
});
