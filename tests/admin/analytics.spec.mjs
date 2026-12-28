// MKT-1 — /admin/analytics in a real browser on the emulators, under the repo's own rules.
import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, FOUNDER_A } from '../series/harness.mjs';

const app = adminApp('mkt-1');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const DAY = 86400000;
const ago = (d) => Date.now() - d * DAY;
const today = new Date().toISOString().slice(0, 10);
const DEVICE = '0b9d6c3e-1111-4222-8333-944455556666';

async function seed() {
  await db.ref().set({
    users: {
      [FOUNDER_A]: { displayName: 'Founder Fixture', handle: 'founderfixture', membership: 'platinum', joinDate: ago(200) },
      readerone: { displayName: 'Ada Fixture', handle: 'ada', joinDate: ago(60), membership: 'gold' },
      readertwo: { displayName: 'Ben Fixture', handle: 'ben', createdAt: ago(60) },
      readerthree: { displayName: 'Cy Fixture', handle: 'cy' },
    },
    users_private: { [FOUNDER_A]: { dob: '1990-01-01' } },
    cms_stories: { 'mkt1-tale': { title: 'An Invented Tale', published: true } },
    storyReads: { 'mkt1-tale': { [FOUNDER_A]: ago(1), readerone: ago(2), [DEVICE]: ago(3) } },
    story_clients: { [today]: { hit: { web__noversion: 5, ios__2: 3, android__2: 2 } } },
  });
}

async function open(page, uid) {
  const refused = [];
  await page.context().route('**/*', (route) => {
    const h = new URL(route.request().url()).hostname;
    if (h === 'localhost' || h === '127.0.0.1') return route.continue();
    refused.push(h);
    return route.abort();
  });
  await page.goto('/admin/analytics');
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(uid));
}
// a card is the box around its title
const card = (page, title) => page.getByText(title, { exact: true }).locator('..');

test('a founder sees every active-reader card, without themselves in it', async ({ page }) => {
  await seed();
  await open(page, FOUNDER_A);
  const active = card(page, 'Weekly / Monthly active');
  await expect(active).toContainText('1 signed in · 1 signed out');
  await expect(page.getByText(/Failed to read/)).toHaveCount(0);
  await expect(card(page, 'Registered readers')).toContainText('1 account has neither date');
  await expect(card(page, 'Activation · signup → first read')).toContainText('1/2 activated');
  await expect(card(page, 'Members now')).toContainText(/1Members.*1Gold.*0Platinum/);
  await expect(card(page, 'Platform split · web / iOS / Android')).toContainText(/Website5.*iPhone and iPad3.*Android2/);
  await expect(card(page, 'Verified unique reads · per story')).toContainText(/An Invented Tale2/);
  if (process.env.MKT_SHOTS) await page.screenshot({ path: `${process.env.MKT_SHOTS}/analytics.png`, fullPage: true });
});

test('a reader who isn’t a founder is turned away', async ({ page }) => {
  await seed();
  await open(page, 'readerone');
  await expect(page.getByText('Access Denied')).toBeVisible();
});
