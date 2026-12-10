// FTO-1 — the Fifty to One page over the static export, at 390 px (the phone view) and 1440 px.
//
//   npx next build && npx playwright test -c tests/fifty-to-one/playwright.config.mjs
//
// · every section renders, in the mock's order; no horizontal scroll;
// · the five judges, in order, by name, with their portraits loaded;
// · the hero button's wording by the clock (Playwright's fake clock, London instants);
// · the copy rules the brief names, the share image in the metadata, no rules link (ruling 68).
//
// NO REQUEST TO PRODUCTION. Every request that is not to this harness or to Google Fonts is
// aborted before it leaves the browser (the Navbar and the auth provider try Firebase signed out;
// they get a refusal). Aborted requests are counted, never printed: hosts and paths only.

import { test, expect } from '@playwright/test';

const SECTIONS = ['hero', 'prize', 'who', 'judges', 'judging', 'dates', 'enter', 'privacy', 'questions'];
const JUDGES = ['Ezioma Kalu', 'Ever Obi', 'Rosemary Okafor', 'Ikenna Okeh', 'Ikenna Okpara'];
const ALLOWED = new Set(['127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com']);

// London instants (January is GMT, so these are also UTC).
const BEFORE_OPEN = new Date('2027-01-04T23:59:00Z');
const OPEN_AT = new Date('2027-01-05T00:00:00Z');
const LAST_MINUTE = new Date('2027-01-11T23:59:00Z');
const CLOSED_AT = new Date('2027-01-12T00:00:00Z');
const ANNOUNCEMENT = new Date('2026-12-10T12:00:00Z');

let finished;
test.beforeEach(async ({ page }) => {
  finished = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || ALLOWED.has(url.hostname)) return route.continue();
    return route.abort();
  });
  page.on('requestfinished', (req) => {
    const url = new URL(req.url());
    if (url.protocol !== 'data:') finished.push(url.hostname);
  });
});

test.afterEach(async () => {
  // Every request that completed went to the harness or to Google Fonts; nothing else got out.
  expect(finished.filter((h) => !ALLOWED.has(h))).toEqual([]);
});

async function open(page, when = ANNOUNCEMENT) {
  await page.clock.setFixedTime(when);
  await page.goto('/fifty-to-one');
  await page.waitForLoadState('domcontentloaded');
}

test('every section renders, in order', async ({ page }) => {
  await open(page);
  const order = await page.locator('[data-section]').evaluateAll((els) => els.map((e) => e.dataset.section));
  expect(order).toEqual(SECTIONS);
  for (const id of SECTIONS) {
    const s = page.locator(`[data-section="${id}"]`);
    await s.scrollIntoViewIfNeeded();
    await expect(s).toBeVisible();
    const box = await s.boundingBox();
    expect(box.height).toBeGreaterThan(40);
  }
  await expect(page.locator('h1')).toHaveText(/FIFTY\s*TO ONE/);
  // the site's own chrome, around the page
  await expect(page.locator('nav.cs-nav')).toHaveCount(1);
  await expect(page.locator('footer')).toHaveCount(1);
});

test('no horizontal scroll', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
  // and nothing inside the page is wider than the viewport, clipped or not, except the laurels
  const wide = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    return [...document.querySelectorAll('.fto main *')]
      .filter((el) => !el.closest('.fto-laurel') && !el.closest('.fto-watermark'))
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); })
      .map((el) => el.className || el.tagName).slice(0, 5);
  });
  expect(wide).toEqual([]);
});

test('the five judges, in order, with their portraits', async ({ page }) => {
  await open(page);
  const cards = page.locator('[data-judge]');
  await expect(cards).toHaveCount(5);
  expect(await cards.evaluateAll((els) => els.map((e) => e.dataset.judge))).toEqual(JUDGES);
  for (const [i, name] of JUDGES.entries()) {
    const img = cards.nth(i).locator('img');
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('alt', name);
    await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
    // never upscaled: the srcset stops at the source's width
    const widths = (await img.getAttribute('srcset')).split(',').map((s) => Number(s.trim().split(' ')[1].replace('w', '')));
    expect(Math.max(...widths)).toBeLessThanOrEqual(522);
    await expect(cards.nth(i).locator('h3')).toHaveText(name.toUpperCase());
  }
  const width = await cards.first().evaluate((el) => el.getBoundingClientRect().width);
  const vw = page.viewportSize().width;
  expect(Math.round(width)).toBe(vw >= 460 ? 196 : Math.round((vw - 68) / 2));
});

// FTO-2.3: while the full rules are unpublished (RULES_VERSION null, as shipped), the public page
// never reads "open", whatever the clock or the switch says. Where a case needs the open state,
// the status (played in the browser below) says the rules are published, as it will once they are.
async function withStatus(page, answer) {
  await page.route('**/api/fifty-to-one/status', (route) => (answer === 503
    ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' })
    : route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify(answer) })));
}
const RULES_OUT = { control: 'auto', full: false, rules: true };

test('the hero button follows the clock (as shipped: the rules unpublished, so never "open")', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');

  await open(page, ANNOUNCEMENT);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');
  await expect(btn).toHaveAttribute('href', '#enter');

  await open(page, BEFORE_OPEN);
  await expect(btn).toHaveAttribute('data-state', 'soon');

  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');

  await open(page, CLOSED_AT);
  await expect(btn).toHaveText('Entries are closed');
  expect(await btn.evaluate((el) => el.tagName)).toBe('P');
});

test('once the rules are published, the clock opens it at 00:00 and it stays open until the last minute', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');
  await withStatus(page, RULES_OUT);
  await open(page, BEFORE_OPEN);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');
  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Enter your novel');
  await expect(btn).toHaveAttribute('href', '#enter');
  await open(page, LAST_MINUTE);
  await expect(btn).toHaveAttribute('data-state', 'open');
});

test('the switch and the cap, from the status', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');
  await withStatus(page, { ...RULES_OUT, control: 'closed' });
  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Entries are closed');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.route('**/*', (route) => (ALLOWED.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await withStatus(page, { ...RULES_OUT, full: true });
  await open(page, OPEN_AT);
  await expect(btn).toHaveText('All 50 places are taken');
  expect(await btn.evaluate((el) => el.tagName)).toBe('P');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.route('**/*', (route) => (ALLOWED.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  // FTO-2.6 (rule 5.3): the switch's 'open' is gone; an old answer's 'open' reads as 'auto', so it
  // no longer lifts the clock
  await withStatus(page, { ...RULES_OUT, control: 'open' });
  await open(page, ANNOUNCEMENT);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');

  // the switch open, but the rules unpublished: still not open
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.route('**/*', (route) => (ALLOWED.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await withStatus(page, { control: 'open', full: false, rules: false });
  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');
});

test('FTO-2.6 (rule 5.3): from 00:00 on 12 January the page reads closed, whatever the count', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');
  await withStatus(page, { ...RULES_OUT, full: true });
  await open(page, LAST_MINUTE);
  await expect(btn).toHaveText('All 50 places are taken');
  await open(page, CLOSED_AT);
  await expect(btn).toHaveText('Entries are closed');
  await expect(page.locator('[data-section="enter"]')).not.toContainText('reopen');
});

test('FTO-2.6: the reopen line sits under the button, in the hero’s small text, centred on it — only while open after a reopen', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');
  const line = page.locator('.fto-hero [data-reopened]');
  await withStatus(page, { ...RULES_OUT, reopened: true });
  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Enter your novel');
  await expect(line).toHaveText('Entries have reopened to fill places that freed up.');
  // the hero's existing small text (the "Free to enter" line), and centred on the button
  const style = (loc) => loc.evaluate((el) => { const c = getComputedStyle(el); return [c.fontSize, c.fontStyle, c.fontWeight, c.color, c.fontFamily, c.lineHeight]; });
  expect(await style(line)).toEqual(await style(page.locator('.fto-free')));
  expect(await line.evaluate((el) => getComputedStyle(el).textAlign)).toBe('center');
  const b = await btn.boundingBox(), l = await line.boundingBox();
  expect(Math.abs((b.x + b.width / 2) - (l.x + l.width / 2))).toBeLessThanOrEqual(1);
  expect(l.y).toBeGreaterThanOrEqual(b.y + b.height);
  // inside the page at every width: no sideways scroll
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(l.x).toBeGreaterThanOrEqual(0);
  expect(l.x + l.width).toBeLessThanOrEqual(page.viewportSize().width);

  // never when the status says no, nor when the page isn't open
  for (const [answer, when, state] of [
    [{ ...RULES_OUT, reopened: false }, OPEN_AT, 'open'],
    [{ ...RULES_OUT, reopened: true, full: true }, OPEN_AT, 'full'],
    [{ ...RULES_OUT, reopened: true }, CLOSED_AT, 'closed'],
    [{ control: 'auto', full: false, rules: false, reopened: true }, OPEN_AT, 'soon'],
  ]) {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.route('**/*', (route) => (ALLOWED.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    await withStatus(page, answer);
    await open(page, when);
    await expect(btn).toHaveAttribute('data-state', state);
    await expect(line).toHaveCount(0);
  }
});

test('when the status cannot be read, the clock alone decides, and the rules count as unpublished', async ({ page }) => {
  await withStatus(page, 503);
  await open(page, OPEN_AT);
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Entries open Tuesday 5 January');
  await open(page, CLOSED_AT);
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Entries are closed');
});

test('the button turns at midnight without a reload', async ({ page }) => {
  await withStatus(page, RULES_OUT);
  await page.clock.install({ time: new Date(OPEN_AT.getTime() - 30_000) });
  await page.goto('/fifty-to-one');
  const btn = page.locator('.fto-hero [data-state]');
  await expect(btn).toHaveAttribute('data-state', 'soon');
  await page.clock.runFor(61_000);
  await expect(btn).toHaveAttribute('data-state', 'open');
});

test('the copy rules, the metadata, and no rules link', async ({ page }) => {
  await open(page);
  const text = await page.locator('main').innerText();
  expect(text).toContain('The entry form opens here on Tuesday 5 January.');
  expect(text).toContain('Some Angels Don’t See God');
  expect(text).toContain('Your novel’s title and its word count');
  expect(text).not.toMatch(/'/);
  expect(text).not.toMatch(/ \+ /);
  await expect(page.getByRole('link', { name: 'Read the full rules' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Privacy note' })).toHaveAttribute('href', '#privacy');

  const meta = (sel) => page.locator(sel).first().getAttribute('content');
  // ruling 71: the tab and the link card carry the same title
  const TITLE = 'Fifty to One — a debut novel competition';
  await expect(page).toHaveTitle(TITLE);
  expect(await meta('meta[property="og:title"]')).toBe(TITLE);
  expect(await meta('meta[name="twitter:title"]')).toBe(TITLE);
  expect(await meta('meta[property="og:image"]')).toBe('https://calvaryscribblings.co.uk/fifty-to-one-share.png');
  expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
  expect(await meta('meta[name="description"]')).toBe('The first 50 eligible debut novels, read down to one winner over three rounds and a final.');
  // Archivo Black is this page's alone, and only for the wordmark's letters
  await expect(page.locator('link[href*="family=Archivo+Black"]')).toHaveCount(1);
  const share = await page.request.get('/fifty-to-one-share.png');
  expect(share.status()).toBe(200);
});
