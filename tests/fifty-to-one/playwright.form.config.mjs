// FTO-2.3 — the entry form in a real browser against the Auth, database and Storage emulators
// (project demo-calvary-fto). `next dev` with the emulator switch, which only connects on
// localhost; the page's /api/fifty-to-one/* calls are handed to the real Functions in the test
// process (tests/fifty-to-one/form.spec.mjs). Nothing reaches production.
//
//   npm run test:fto:form
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.FTO_FORM_PORT || 4361;

export default defineConfig({
  testDir: '.',
  testMatch: 'form.spec.mjs',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 240000,
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
    launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] },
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
