// WIN-3, ruling 89 — /quizzes: Home's banner at the top whenever Home shows it, and, for a reader who isn't a
// member, the quizzes they can take before the archive's.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { db, R, DAY, WIDTHS, LONG_AGO, seed, record, state, open, openSignedIn, signIn } from './win3-harness.mjs';
import { WINTER_2026, londonMidnight } from '../../app/lib/leaderboards.js';

test.beforeEach(() => { state.editions = []; });

const LIST = {
  'q-new': [Date.now() - 1000, 3], 'q-newer': [Date.now(), 1],
  'q-poem': [LONG_AGO, 9, { category: 'poetry' }], 'q-spot': [LONG_AGO - DAY, 8, { category: 'news', subcategory: 'Spotlight' }],
  'q-old': [LONG_AGO + DAY, 2], 'q-popular': [LONG_AGO - 2 * DAY, 40], 'q-taken': [LONG_AGO - 9 * DAY, 5],
};
async function seedList(more = {}) {
  const up = {};
  for (const [slug, [at, n, extra]] of Object.entries(LIST)) {
    up[`cms_stories/${slug}`] = record(slug, at, { ...extra, quizMeta: { hasQuiz: true, attemptCount: n } });
    up[`cms_stories_index/${slug}`] = { ...record(slug, at, extra), quiz: { hasQuiz: true, scribblesReward: 50 } };
  }
  await seed({ more: { ...up, 'cms_stories_index/quiz1-card-fixture': null, ...more } });
}
const rows = (page) => page.locator('a[href^="/stories/q-"]');
/** Every row order the page has ever drawn, and every place its title has been. */
const watch = (page) => page.addInitScript(() => {
  window.__orders = []; window.__tops = [];
  const look = () => {
    const now = [...document.querySelectorAll('a[href^="/stories/q-"], [data-quizzes-archive]')].map((a) => a.getAttribute('href')?.slice(9) || '—').join(' ');
    if (now && window.__orders.at(-1) !== now) window.__orders.push(now);
    const h = [...document.querySelectorAll('h1')].find((x) => x.textContent === 'Quizzes');
    if (h && getComputedStyle(h).visibility === 'visible') { const t = Math.round(h.getBoundingClientRect().top + scrollY); if (window.__tops.at(-1) !== t) window.__tops.push(t); }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const drawn = (page) => page.evaluate(() => window.__orders);
const FREE = 'q-newer q-new q-poem q-spot — q-popular q-taken q-old';
const MEMBER = 'q-popular q-poem q-spot q-taken q-new q-old q-newer';

test('signed out: what they can take, newest first; then the label, the line and the rest', async ({ page, context }) => {
  await seedList();
  await watch(page);
  await open(page, context, { path: '/quizzes' });
  await expect(rows(page)).toHaveCount(7, { timeout: 180000 });
  const head = page.locator('[data-quizzes-archive]');
  await expect(head.locator('h2')).toHaveText('From the archive');
  await expect(head.locator('p')).toHaveText('Earlier stories are open to members.');
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await expect(head).toBeVisible();
    expect(await page.evaluate(() => document.scrollingElement.scrollWidth > innerWidth), `at ${width}`).toBe(false);
  }
  expect(await drawn(page)).toEqual([FREE]);
});
test('a free reader: one they have taken is among those they can take', async ({ page, context }) => {
  await seedList({ [`quiz_submissions/${R}/q-taken`]: { hardballPassed: true, tier: 'gold', totalPercent: 90, submittedAt: 1 } });
  await watch(page);
  await openSignedIn(page, context, { to: '/quizzes' });
  await expect(rows(page)).toHaveCount(7, { timeout: 180000 });
  await page.waitForTimeout(1500);
  expect(await drawn(page)).toEqual(['q-newer q-new q-poem q-spot q-taken — q-popular q-old']);
  await page.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('[data-quizzes-archive]')).toHaveCount(0);
});
test('a member: one list, as it was; a pass is a membership; and no other order is ever drawn', async ({ page, context }) => {
  for (const m of [{ tier: 'gold' }, { pass: { tier: 'gold', kind: 'day', expiresAt: Date.now() + DAY } }]) {
    await seedList({ [`memberships/${R}`]: m });
    await watch(page);
    await openSignedIn(page, context, { to: '/quizzes' });
    await expect(rows(page)).toHaveCount(7, { timeout: 180000 });
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-quizzes-archive]')).toHaveCount(0);
    expect(await drawn(page)).toEqual([MEMBER]);
  }
});

const WHEN = {
  'a week and a day before': [WINTER_2026.startsAt - 8 * DAY, null], before: [WINTER_2026.startsAt - 2 * DAY, 'Opening soon'],
  during: [WINTER_2026.startsAt + 2 * DAY, 'Now on'], after: [WINTER_2026.endsAt + 2 * DAY, 'Closed'], 'once it has gone': [WINTER_2026.endsAt + 15 * DAY, null],
};
for (const [when, [at, says]] of Object.entries(WHEN)) {
  test(`the banner, ${when}: ${says || 'none'}, on /quizzes as on Home; the title never moves`, async ({ page, context }) => {
    await seedList();
    await page.clock.setFixedTime(new Date(at));
    await watch(page);
    await open(page, context, { path: '/quizzes' });
    await expect(rows(page)).toHaveCount(7, { timeout: 180000 });
    const banner = page.locator('[data-program-banner]');
    await expect(banner).toHaveCount(says ? 1 : 0);
    if (says) {
      await expect(banner.locator('[data-program-status]')).toHaveText(says);
      await expect(banner.locator('a[data-edition-button]')).toHaveAttribute('href', '/leaderboard/winter-2026');
      expect((await banner.boundingBox()).y).toBeLessThan((await page.locator('h1', { hasText: 'Quizzes' }).boundingBox()).y);
      for (const width of WIDTHS) { await page.setViewportSize({ width, height: 844 }); await expect(banner).toBeVisible(); expect(await page.evaluate(() => document.scrollingElement.scrollWidth > innerWidth), `at ${width}`).toBe(false); }
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    expect(new Set(await page.evaluate(() => window.__tops)).size <= (says ? WIDTHS.length + 1 : 1), 'the title moved').toBe(true);
    const words = says ? await banner.textContent() : null;
    await page.goto('/public-library');
    if (says) await expect.poll(() => page.locator('[data-program-banner]').textContent(), { timeout: 60000 }).toBe(words);
    else { await expect(page.getByText('Just Added').first()).toBeAttached({ timeout: 60000 }); await expect(page.locator('[data-program-banner]')).toHaveCount(0); }
  });
}

// Ruling 91 — the edition's page: a way into a quiz, straight under the prizes, while it is open.
const londonDay = (ago) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(Date.now() - ago * DAY)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)])); return londonMidnight(p.year, p.month, p.day); };
for (const [when, ago, there] of [['before it opens', -3, false], ['while it is open', 2, true], ['after it closes', 20, false]]) {
  test(`the edition’s page, ${when}: ${there ? 'Take a quiz, under the prizes, signed out and in' : 'no way into a quiz'}`, async ({ page, context }) => {
    await seed();
    await page.addInitScript((t) => { window.__EDITION_OPENS_AT__ = t; }, londonDay(ago));
    const look = async () => {
      const prizes = page.locator('[data-edition-prizes]');
      await expect(prizes).toBeVisible({ timeout: 180000 });
      const go = page.getByRole('link', { name: 'Take a quiz', exact: true });
      await expect(go).toHaveCount(there ? 1 : 0);
      if (!there) return;
      await expect(go).toHaveAttribute('href', '/quizzes');
      expect(await prizes.evaluate((p) => !!p.nextElementSibling.matches('[data-edition-take]')), 'straight under the prizes').toBe(true);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const b = await go.boundingBox();
        expect(b.height, `at ${width}`).toBeGreaterThanOrEqual(44);
        expect(b.x >= 0 && b.x + b.width <= width, `at ${width}`).toBe(true);
      }
    };
    await open(page, context, { path: '/leaderboard/winter-2026' });
    await look();
    await signIn(page);
    await page.waitForTimeout(800);
    await look();
  });
}
