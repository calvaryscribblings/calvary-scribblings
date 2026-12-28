// MKT-1 — the round's pictures. Opt-in: MKT_SHOTS=<folder> (Google Fonts load too). Never runs in CI.
import { test, expect } from '@playwright/test';
import { db, FOUNDER_A, SLUG, cookies, fence, openSignUp, reader, reset, signIn } from './harness.mjs';

const OUT = process.env.MKT_SHOTS, SIZES = [[390, 844], [820, 1180]];
test.skip(!OUT, 'MKT_SHOTS not set');
test.beforeEach(async () => { test.setTimeout(240000); });
const settle = async (page) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700); };
async function each(page, name, { of = null, before = null } = {}) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    if (before) await before(width);
    await settle(page);
    await (of ? page.locator(of) : page).screenshot({ path: `${OUT}/${name}-${width}.png` });
  }
}

test('story', async ({ page }) => {
  await reset(); await reader(FOUNDER_A, { email: 'ada@example.test', handle: 'ada', username: 'ada' }); await fence(page);
  for (const node of ['cms_stories', 'cms_stories_index']) await db.ref(`${node}/${SLUG}`).update({ category: 'flash', categoryName: 'Flash Fiction', subcategory: 'Slice of Life', hasQuiz: true, quizMeta: { mcqCount: 10 } });
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } }); });
  await page.goto(`/stories/${SLUG}`); await cookies(page); await signIn(page, FOUNDER_A);
  await expect(page.locator('[data-gift-pill]')).toBeVisible();
  const top = () => page.locator('.back-link-row').evaluate((e) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 160); });
  await each(page, 'story-top', { before: top });
  await each(page, 'story-top-copied', { before: async () => { await top(); await settle(page); await page.waitForTimeout(1200); await page.locator('[data-share="icon"] button').click(); await expect(page.locator('[data-share-note]')).toBeVisible(); } }).catch((e) => { throw e; });
  await each(page, 'quiz-card', { before: () => page.locator('.qz-head').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 300)) });
  await each(page, 'story-end', { before: async () => {
    await page.locator('.last-page').scrollIntoViewIfNeeded(); await expect(page.locator('main.story-closed')).toHaveCount(1); await page.waitForTimeout(3500);
    await page.locator('.story-share-end').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 90));
  } });
  await each(page, 'story-footer', { before: () => page.locator('.story-footer').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 400)) });
});
test('a Book Reader story’s row', async ({ page }) => {   // its page forwards to /reader, so the button is added here
  await reset(); await reader(FOUNDER_A, { email: 'ada@example.test', handle: 'ada', username: 'ada' }); await fence(page);
  await page.goto(`/stories/${SLUG}`); await cookies(page); await signIn(page, FOUNDER_A);
  await expect(page.locator('[data-gift-pill]')).toBeVisible();
  await page.evaluate(() => { const a = document.createElement('a'); a.className = 'sp-pill'; a.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 6C9 4 5 4 3 5v14c2-1 6-1 9 1 3-2 7-2 9-1V5c-2-1-6-1-9 1zm0 0v14"/></svg>Read in Book Reader'; document.querySelector('.story-pills').prepend(a); });
  await each(page, 'story-top-book-reader', { before: () => page.locator('.back-link-row').evaluate((e) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 160); }) });
});
test('cookie notice', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/about'); await expect(page.locator('[data-cookie-notice]')).toBeVisible();
  await each(page, 'cookie-notice');
});
test('sign-up', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/about'); await cookies(page);
  const modal = await openSignUp(page);
  const show = () => modal.getByRole('button', { name: 'Create account' }).scrollIntoViewIfNeeded();
  await each(page, 'sign-up', { before: show });
  await page.locator('#auth-news').check();
  await each(page, 'sign-up-ticked', { before: show });
});
test('completion', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/about'); await cookies(page);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_IDP__);
  await page.evaluate((c) => window.__FB_EMULATOR_IDP__('google.com', c), { sub: 'g-1', email: 'g@example.test', email_verified: true, name: 'Ada Fixture' });
  const go = page.getByRole('button', { name: /^Continue$/ });
  await expect(go).toBeVisible({ timeout: 20000 });
  await each(page, 'completion', { before: () => go.scrollIntoViewIfNeeded() });
});
test('library card', async ({ page }) => {
  await reset(); await reader('card1', { days: 31 }); await fence(page);
  await page.goto('/public-library'); await cookies(page); await signIn(page, 'card1');
  const card = page.locator('[data-newsletter-card]');
  await expect(card).toBeVisible();
  await each(page, 'library-card', { before: () => card.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 240)) });
});
test('privacy', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/privacy'); await cookies(page);
  await each(page, 'privacy-top');
  await each(page, 'privacy', { before: () => page.getByText('Analytics.', { exact: true }).evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 200)) });
});
