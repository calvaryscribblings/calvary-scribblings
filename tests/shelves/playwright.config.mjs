// SHELF-1 — the shelves' addresses, on the emulators (auth, database). Under `emulators:exec` the pages' server half
// reads the database emulator too, so nothing here reads or writes production.   npm run test:shelves
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.SHELF1_PORT || 4397;
if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) throw new Error('run inside firebase emulators:exec: without it the pages would read production');

export default defineConfig({
  testDir: '.',
  testMatch: /shelves\.spec\.mjs/,
  outputDir: '../../test-results/shelf-1',
  workers: 1, retries: 0, timeout: 240000,
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, serviceWorkers: 'block', launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] } },
  webServer: { command: `npx next dev -p ${PORT}`, cwd: new URL('../../', import.meta.url).pathname, url: `http://localhost:${PORT}/short`, reuseExistingServer: false, timeout: 180000, env: { NEXT_PUBLIC_FB_EMULATOR: '1' } },
});
