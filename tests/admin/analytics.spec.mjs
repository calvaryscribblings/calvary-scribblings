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
    source_labels: { lynda: { at: ago(61) } },
    arrivals: { lynda: { [today]: 4, '2026-12-01': 3 }, share: { [today]: 2 } },
    signup_sources: { readerone: { label: 'lynda', at: ago(60) }, [FOUNDER_A]: { label: 'lynda', at: ago(60) } },
    story_clients: { [today]: { hit: { web__noversion: 5, ios__2: 3, android__2: 2 } } },
  });
}

async function open(page, uid) {
  const refused = [];
  await page.context().route('**/*', (route) => {
    const h = new URL(route.request().url()).hostname;
    if (h === 'localhost' || h === '127.0.0.1') return route.continue();
    if (process.env.MKT_SHOTS && /^fonts\.(googleapis|gstatic)\.com$/.test(h)) return route.continue();
    refused.push(h);
    return route.abort();
  });
  await page.goto('/admin/analytics');
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(uid));
}
// a card is the box around its title
const card = (page, title) => page.locator(`div:text-is("${title}")`).locator('..');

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

test('the Sources card, and a label made, tidied, kept and copied', async ({ page }) => {
  await seed();
  await page.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t); } } }); });
  await open(page, FOUNDER_A);
  const row = (id) => page.locator(`[data-source="${id}"] td`);
  await expect(row('label:lynda')).toHaveText(['lynda', '7', '1', '1', '0 of 1', '1']);          // without the founder
  await expect(row('label:share')).toHaveText(['share (the Share button)', '2', '0', '0', '—', '0']);
  await expect(row('label:newsletter')).toHaveText(['Friday newsletter', '0', '0', '0', '—', '0']);     // SHARE-1: the Worker's own label
  await expect(row('none:')).toHaveText(['No record, such as accounts made in the app', '—', '1', '0', '0 of 1', '0']);
  await expect(row('before:')).toHaveText(['Joined before counting began', '—', '1', '0', '—', '0']);
  const make = page.getByRole('button', { name: 'Make the link' }), say = page.locator('.src-say');
  await page.getByLabel('Page address').fill('https://example.com/membership');
  await page.getByLabel('Label', { exact: true }).fill('  Ada’s Book Club! ');
  await make.click();
  await expect(say).toHaveText('Paste the address of a page on calvaryscribblings.co.uk.');
  expect((await db.ref('source_labels/adas-book-club').get()).exists()).toBe(false);
  await page.getByLabel('Page address').fill('calvaryscribblings.co.uk/membership?tier=gold#plans');
  await make.click();
  await expect(page.getByLabel('The finished link')).toHaveValue('https://calvaryscribblings.co.uk/membership?tier=gold&via=adas-book-club#plans');
  expect((await db.ref('source_labels/adas-book-club/at').get()).val()).toBeGreaterThan(0);
  await expect(row('label:adas-book-club').first()).toHaveText('adas-book-club');
  await page.getByRole('button', { name: 'Copy the link' }).click();
  await expect(say).toHaveText('Link copied.');
  expect(await page.evaluate(() => window.__copied)).toEqual(['https://calvaryscribblings.co.uk/membership?tier=gold&via=adas-book-club#plans']);
  await page.getByLabel('Label', { exact: true }).fill('share'); await make.click();
  await expect(say).toContainText('The site uses ‘share’ itself');
  await page.getByLabel('Label', { exact: true }).fill('adas-book-club'); await make.click();    // made before: the link again
  await expect(page.getByLabel('The finished link')).toBeVisible();
  const widths = await page.locator('form.src .src-btn').evaluateAll((e) => e.map((b) => b.getBoundingClientRect().width));
  expect(widths.length).toBe(2); expect(widths[0]).toBe(widths[1]);
  const decline = page.getByRole('button', { name: /^Decline$/i });
  if (process.env.MKT_SHOTS) { await decline.click(); await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }); }
  for (const width of [360, 390, 820, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    if (process.env.MKT_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.locator('form.src').locator('..').screenshot({ path: `${process.env.MKT_SHOTS}/label-maker-${width}.png` });
      await page.locator('.src-wrap').locator('../..').screenshot({ path: `${process.env.MKT_SHOTS}/sources-card-${width}.png` });
    }
    const box = await page.locator('form.src').evaluate((f) => [f.scrollWidth, f.clientWidth]);
    expect(box[0]).toBeLessThanOrEqual(box[1]);
  }
});

test('a reader who isn’t a founder is turned away', async ({ page }) => {
  await seed();
  await open(page, 'readerone');
  await expect(page.getByText('Access Denied')).toBeVisible();
});
