// ISLAND-1 — the island in Chromium, drawing with WebGL in software, over a build from invented stories.
//   npm run test:island:browser
import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.ISLAND_PORT || 4399;
export default defineConfig({
  testDir: '.', testMatch: /island\.spec\.mjs/, outputDir: '../../test-results/island-1',
  workers: 1, retries: 0, timeout: 300000, expect: { timeout: 30000 }, reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`, ...devices['Desktop Chrome'], serviceWorkers: 'block',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--no-sandbox'] },
  },
  webServer: { command: 'node tests/island/serve.mjs', cwd: new URL('../../', import.meta.url).pathname, url: `http://127.0.0.1:${PORT}/about`, reuseExistingServer: false, timeout: 600000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10000 }, stdout: 'pipe' },
});
