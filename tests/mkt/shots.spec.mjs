// MKT-1 — the round's pictures. Opt-in: MKT_SHOTS=<folder> (Google Fonts load too). Never runs in CI.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { FOUNDER_A, SLUG, TITLE, QUOTE, cookies, fence, openSignUp, reader, reset, signIn } from './harness.mjs';
import { storyWords } from '../../app/lib/storyMeta.js';

const OUT = process.env.MKT_SHOTS, SIZES = [[360, 780], [390, 844], [820, 1180], [1280, 800]];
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
  await reset(); await reader(FOUNDER_A); await fence(page);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } }); });
  await page.goto(`/stories/${SLUG}`); await cookies(page); await signIn(page, FOUNDER_A);
  await expect(page.locator('[data-gift-pill]')).toBeVisible();
  const top = () => page.locator('.back-link-row').evaluate((e) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 160); });
  await each(page, 'story-top', { before: top });
  await each(page, 'story-top-copied', { before: async (w) => { await top(); await settle(page); await page.waitForTimeout(1200); await page.locator(`[data-share="${w < 600 ? 'icon' : 'pill'}"] button`).click(); await expect(page.locator('[data-share-note]')).toBeVisible(); } }).catch((e) => { throw e; });
  await each(page, 'story-end', { before: async () => {
    await page.locator('.last-page').scrollIntoViewIfNeeded(); await expect(page.locator('main.story-closed')).toHaveCount(1); await page.waitForTimeout(3500);
    await page.locator('.story-share-end').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 90));
  } });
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
  await reset(); await reader('card1'); await fence(page);
  await page.goto('/public-library'); await cookies(page); await signIn(page, 'card1');
  const card = page.locator('[data-newsletter-card]');
  await expect(card).toBeVisible();
  await each(page, 'library-card', { before: () => card.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 240)) });
});
test('privacy', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/privacy'); await cookies(page);
  await each(page, 'privacy', { before: () => page.getByText('Analytics.', { exact: true }).evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 200)) });
});
test('the link, as three apps would draw it', async ({ page }) => {
  await fence(page);
  const words = storyWords({ title: TITLE, author: 'Ada Fixture', categoryName: 'Short Stories', trailerQuote: QUOTE }).card;
  const pic = `data:image/png;base64,${readFileSync(`${OUT}/invented-cover.png`).toString('base64')}`;
  const crop = (h) => `<div style="height:${h}px;background:url(${pic}) center/cover"></div>`;
  await page.setContent(`<meta name=viewport content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;padding:24px;background:#e9e9ec;font-family:Roboto,Helvetica,Arial,sans-serif;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start;justify-content:center}section{width:min(360px,100%)}h2{font-size:14px;margin:0 0 8px;color:#333}.l{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}</style>
  <section><h2>WhatsApp</h2><div style="background:#d9fdd3;border-radius:10px;padding:4px"><div style="background:#cfeecb;border-radius:8px;overflow:hidden">${crop(180)}<div style="padding:8px 10px"><div style="font-weight:600;font-size:15px;color:#111">${TITLE}</div><div class="l" style="-webkit-line-clamp:2;font-size:13px;line-height:18px;color:#54656f">${words}</div><div style="font-size:12px;color:#54656f;margin-top:3px">calvaryscribblings.co.uk</div></div></div><div style="padding:6px 8px;font-size:14px;color:#027eb5;word-break:break-all">https://calvaryscribblings.co.uk/stories/${SLUG}?via=share</div></div></section>
  <section><h2>X</h2><div style="border:1px solid #cfd9de;border-radius:16px;overflow:hidden;position:relative;background:#fff">${crop(188)}<div style="position:absolute;left:12px;bottom:12px;background:rgba(0,0,0,.77);color:#fff;font-size:13px;padding:2px 6px;border-radius:4px">${TITLE}</div></div><div style="font-size:13px;color:#536471;margin-top:4px">From calvaryscribblings.co.uk</div></section>
  <section><h2>Facebook</h2><div style="background:#fff;border:1px solid #dadde1">${crop(188)}<div style="background:#f0f2f5;padding:10px 12px"><div style="font-size:12px;color:#65676b">CALVARYSCRIBBLINGS.CO.UK</div><div style="font-weight:600;font-size:17px;color:#050505;margin:3px 0">${TITLE}</div><div class="l" style="-webkit-line-clamp:1;font-size:14px;line-height:20px;color:#65676b">${words}</div></div></div></section>`);
  await each(page, 'link-preview');
});
