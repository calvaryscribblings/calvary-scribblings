import { defineConfig, devices } from '@playwright/test';

// COOKIE-1 — the cookie notice, over the built export (out/), as Cloudflare serves it. Chromium at
// 320, 375, 390, 414 and 1280 wide and WebKit at 390.
//
// Nothing here may reach production. In Chromium the browser can resolve no host but the harness and the
// font hosts (--host-resolver-rules), which stops even the database WebSocket page.route can't see; in
// both engines every request off the harness but the fonts, and every non-GET, is refused by the spec.
//
//   npx playwright test -c tests/cookie/playwright.config.mjs      (after a build)
const PORT = process.env.COOKIE_PORT || 4351;
const BLOCK = '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE fonts.googleapis.com , EXCLUDE fonts.gstatic.com';

export default defineConfig({
  testDir: '.',
  testMatch: /notice\.spec\.mjs$/,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60000,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, serviceWorkers: 'block' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu', BLOCK] } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `node ${new URL('../reader/app-server.mjs', import.meta.url).pathname}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: true,
    timeout: 20000,
    env: { APP_PORT: String(PORT) },
  },
});
