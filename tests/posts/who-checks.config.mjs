// POSTS-1 — who checks a post, on the emulators (auth, database). Under `emulators:exec` the page's server half
// reads the database emulator too, so nothing here reads or writes production.   npm run test:posts:ui
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.POSTS1_PORT || 4393;
const env = { NEXT_PUBLIC_FB_EMULATOR: '1', NEXT_PUBLIC_SERIES_NOTES_PREVIEW: '1' };
if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) throw new Error('run inside firebase emulators:exec: without it the pages would read production');

export default defineConfig({
  testDir: '.',
  testMatch: /who-checks\.spec\.mjs/,
  outputDir: '../../test-results/posts-1',
  workers: 1, retries: 0, timeout: 240000,
  expect: { timeout: 20000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, ...devices['Desktop Chrome'], serviceWorkers: 'block', launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] } },
  webServer: { command: `npx next dev -p ${PORT}`, cwd: new URL('../../', import.meta.url).pathname, url: `http://localhost:${PORT}/privacy`, reuseExistingServer: false, timeout: 180000, env },
});
