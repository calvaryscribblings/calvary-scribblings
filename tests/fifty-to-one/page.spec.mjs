// FTO-1 — the Fifty to One page over the static export, at 390 px (the phone view) and 1440 px.
//
//   npx next build && npx playwright test -c tests/fifty-to-one/playwright.config.mjs
//
// · every section renders, in the mock's order; no horizontal scroll;
// · the five judges, in order, by name, with their portraits loaded;
// · the hero button's wording by the clock (Playwright's fake clock, London instants);
// · the copy rules the brief names, the share image in the metadata, the rules and privacy links (FTO-2.7);
// · FTO-2.7: the rules page and the privacy note, held to the mock's text character for character.
//
// NO REQUEST TO PRODUCTION. Every request that is not to this harness or to Google Fonts is
// aborted before it leaves the browser (the Navbar and the auth provider try Firebase signed out;
// they get a refusal). Aborted requests are counted, never printed: hosts and paths only.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { RULES_UPDATED, CLAUSES, clauseId, longDate } from '../../app/lib/fiftyToOneRules.js';
import { PRIVACY_UPDATED } from '../../app/lib/fiftyToOnePrivacy.js';
import { RULES_VERSION } from '../../app/lib/fiftyToOneEntry.js';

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

test('the hero button follows the clock (FTO-2.7: the rules published, as shipped, so open from 00:00)', async ({ page }) => {
  const btn = page.locator('.fto-hero [data-state]');

  await open(page, ANNOUNCEMENT);
  await expect(btn).toHaveText('Entries open Tuesday 5 January');
  await expect(btn).toHaveAttribute('href', '#enter');

  await open(page, BEFORE_OPEN);
  await expect(btn).toHaveAttribute('data-state', 'soon');

  await open(page, OPEN_AT);
  await expect(btn).toHaveText('Enter your novel');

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

test('when the status cannot be read, the clock alone decides, with the rules as the build has them (FTO-2.7: published)', async ({ page }) => {
  await withStatus(page, 503);
  await open(page, BEFORE_OPEN);
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Entries open Tuesday 5 January');
  await open(page, OPEN_AT);
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Enter your novel');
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

test('the copy rules, the metadata, and (FTO-2.7) the links to the rules and the privacy note', async ({ page }) => {
  await open(page);
  const text = await page.locator('main').innerText();
  expect(text).toContain('The entry form opens here on Tuesday 5 January.');
  expect(text).toContain('Some Angels Don’t See God');
  expect(text).toContain('Your novel’s title and its word count');
  expect(text).not.toMatch(/'/);
  expect(text).not.toMatch(/ \+ /);
  // Questions ends with both links (FTO-1 left the rules out until the page existed)
  const more = page.locator('[data-section="questions"] .fto-more a');
  await expect(more).toHaveText(['Read the full rules', 'Privacy note']);
  expect(await more.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(['/fifty-to-one/rules', '/fifty-to-one/privacy']);
  // the privacy box: part 3's revised text and its link
  const box = page.locator('[data-section="privacy"]');
  await expect(box.locator('.fto-body')).toHaveText('Your manuscript and synopsis are never made public. They’re stored where no reader can reach them, and only the competition team and the judges can open them. Judges see only your entry number, title, synopsis and manuscript. They learn your name only if your novel is a finalist. We delete every manuscript 30 days after the winner is announced, except the winner’s.');
  await expect(box.getByRole('link', { name: 'Read the privacy note' })).toHaveAttribute('href', '/fifty-to-one/privacy');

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

// ── FTO-2.7: the rules page and the privacy note ────────────────────────────────────────────
// Held to part 6 and part 2 of the mock CHARACTER FOR CHARACTER, from the page itself: the text is
// rebuilt from the DOM in the fixture's own layout and compared whole.
const PART6 = readFileSync(new URL('./rules-part6.txt', import.meta.url), 'utf8');
const PART2 = readFileSync(new URL('./privacy-part2.txt', import.meta.url), 'utf8');

async function doc(page, path) {
  await page.goto(path);
  await page.waitForLoadState('domcontentloaded');
}
const noSidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('the rules page is part 6, character for character, from the page itself', async ({ page }) => {
  await doc(page, '/fifty-to-one/rules');
  const rebuilt = await page.evaluate(() => {
    const t = (el) => el.textContent;
    const out = [t(document.querySelector('h1')), t(document.querySelector('.ftd-sub')), t(document.querySelector('[data-updated]')), t(document.querySelector('[data-changed]'))];
    for (const sec of document.querySelectorAll('[data-rules-section]')) {
      out.push('', t(sec.querySelector('h2')));
      for (const c of sec.querySelectorAll('[data-clause]')) {
        out.push(`${t(c.querySelector('.ftr-n'))} ${t(c.querySelector('p'))}`);
        for (const li of c.querySelectorAll('li')) out.push(`• ${t(li)}`);
      }
    }
    return `${out.join('\n')}\n`;
  });
  const expected = PART6
    .replace('Last updated: 9 December 2026', `Last updated: ${RULES_UPDATED}`)
    .replace('[link to the privacy note]', 'calvaryscribblings.co.uk/fifty-to-one/privacy');
  expect(rebuilt).toBe(expected);
  await expect(page.locator('[data-updated]')).toHaveText(`Last updated: ${longDate(RULES_VERSION)}`);
});

test('FTO-5: “What changed” sits under the date in its type and colour, centred, 640 px at most, each number a link to its clause', async ({ page }) => {
  await doc(page, '/fifty-to-one/rules');
  const look = (sel) => page.locator(sel).evaluate((e) => { const s = getComputedStyle(e); return [s.fontFamily, s.fontSize, s.fontWeight, s.fontStyle, s.lineHeight, s.color, s.textAlign]; });
  expect(await look('[data-changed]')).toEqual(await look('[data-updated]'));
  await expect(page.locator('[data-changed]')).toHaveCSS('text-wrap', 'balance');
  await expect(page.locator('[data-updated] [data-changed]')).toHaveCount(0);
  const a = await page.locator('[data-updated]').boundingBox(), b = await page.locator('[data-changed]').boundingBox();
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  expect(b.width).toBeLessThanOrEqual(640);
  expect(Math.abs(b.x + b.width / 2 - (a.x + a.width / 2))).toBeLessThanOrEqual(1);
  expect(await page.locator('[data-changed] a').evaluateAll((as) => as.map((x) => [x.textContent, x.getAttribute('href')]))).toEqual([['4.1', '#c-4-1'], ['4.3', '#c-4-3'], ['7.2', '#c-7-2']]);
  await page.goto('/fifty-to-one/privacy');
  await expect(page.locator('[data-changed]')).toHaveCount(0);
});

test('every clause has its own anchor, unique on the page; the contents and the links go where they say', async ({ page }) => {
  await doc(page, '/fifty-to-one/rules');
  const ids = await page.locator('[id]').evaluateAll((els) => els.map((e) => e.id));
  expect(new Set(ids).size).toBe(ids.length);
  for (const n of CLAUSES) await expect(page.locator(`#${clauseId(n)}`)).toHaveCount(1);
  expect(await page.locator('[data-clause]').count()).toBe(54);
  const toc = await page.locator('nav[aria-label="Contents"] a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.textContent]));
  expect(toc.length).toBe(12);
  for (const [href] of toc) await expect(page.locator(href)).toHaveCount(1);
  expect(toc[7]).toEqual(['#s-8', '8How the judging works']);
  await expect(page.locator('#c-11-5 a')).toHaveAttribute('href', '/fifty-to-one/privacy');
  await expect(page.locator('#c-6-5 a')).toHaveAttribute('href', '#c-8-2');
  await expect(page.locator('#c-11-3 a')).toHaveAttribute('href', 'mailto:contact@calvaryscribblings.co.uk');
  await expect(page.locator('#c-8-3 strong')).toHaveText('Round one · 50 to 25.');
  await expect(page.locator('#c-9-1 li strong').first()).toHaveText('Tuesday 5 January 2027, 00:00');
  await expect(page.locator('.ftd-end a')).toHaveText(['Back to Fifty to One', 'Privacy note']);
  // a deep link lands on its clause
  await page.goto('/fifty-to-one/rules#c-4-1');
  await expect(page.locator('#c-4-1')).toBeInViewport();
});

test('the rules page’s layout: contents beside the text on a computer, above it on a phone; no sideways scroll; each number on its text’s first baseline', async ({ page }) => {
  await doc(page, '/fifty-to-one/rules');
  expect(await noSidewaysScroll(page)).toBe(true);
  const nav = await page.locator('nav[aria-label="Contents"]').boundingBox();
  const text = await page.locator('.ftr-text').boundingBox();
  if (page.viewportSize().width >= 1000) {
    expect(nav.x + nav.width).toBeLessThanOrEqual(text.x);
    expect(Math.abs(nav.y - text.y)).toBeLessThanOrEqual(1);
  } else {
    expect(nav.y + nav.height).toBeLessThanOrEqual(text.y);
  }
  // the baseline of the number and of the first line of its text, measured with a zero-height
  // inline-block set at the start of each (its bottom edge sits on the line's baseline)
  const offsets = await page.evaluate(() => {
    const base = (el) => {
      const m = document.createElement('span');
      m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      el.insertBefore(m, el.firstChild);
      const y = m.getBoundingClientRect().bottom;
      m.remove();
      return y;
    };
    return [...document.querySelectorAll('[data-clause]')].map((c) => [c.dataset.clause, Math.abs(base(c.querySelector('.ftr-n')) - base(c.querySelector('p')))]);
  });
  expect(offsets.length).toBe(54);
  expect(offsets.filter(([, d]) => d > 0.5)).toEqual([]);
  // the mock's sizes and colours
  const st = (sel, props) => page.locator(sel).first().evaluate((el, ps) => ps.map((p) => getComputedStyle(el)[p]), props);
  expect(await st('.ftd-head', ['backgroundColor'])).toEqual(['rgb(233, 224, 242)']);
  expect(await st('.ftr-n', ['color', 'fontWeight'])).toEqual(['rgb(91, 35, 160)', '700']);
  const [color, weight, lh, fs] = await st('.ftr-clause p', ['color', 'fontWeight', 'lineHeight', 'fontSize']);
  expect([color, weight]).toEqual(['rgb(45, 33, 64)', '500']);
  expect(Math.abs(parseFloat(lh) - parseFloat(fs) * 1.55)).toBeLessThan(0.01);   // line-height 1.55
  expect(parseFloat(fs)).toBeGreaterThanOrEqual(18);                               // clamp(18px, 1.32vw, 19px)
  expect(parseFloat(fs)).toBeLessThanOrEqual(19);
  expect(await st('.ftd-h1', ['color', 'fontWeight'])).toEqual(['rgb(42, 11, 79)', '700']);
});

test('the privacy note is part 2, word for word, from the page itself; its links; no sideways scroll', async ({ page }) => {
  await doc(page, '/fifty-to-one/privacy');
  expect(await noSidewaysScroll(page)).toBe(true);
  const rebuilt = await page.evaluate(() => {
    const t = (el) => el.textContent;
    const out = [t(document.querySelector('h1')), t(document.querySelector('.ftd-sub')), t(document.querySelector('[data-updated]')), '', t(document.querySelector('.ftp-intro p'))];
    for (const sec of document.querySelectorAll('[data-privacy-section]')) {
      out.push('', t(sec.querySelector('h2')));
      const p = sec.querySelector('p');
      if (p) out.push(t(p));
      for (const li of sec.querySelectorAll('li')) out.push(`• ${t(li)}`);
    }
    return `${out.join('\n')}\n`;
  });
  expect(rebuilt).toBe(PART2.replace('Last updated: [the day it goes live]', `Last updated: ${PRIVACY_UPDATED}`));
  await expect(page.locator('main').getByRole('link', { name: 'privacy policy', exact: true })).toHaveAttribute('href', '/privacy');
  await expect(page.locator('main').getByRole('link', { name: '11.3', exact: true })).toHaveAttribute('href', '/fifty-to-one/rules#c-11-3');
  await expect(page.locator('main').getByRole('link', { name: 'ico.org.uk', exact: true })).toHaveAttribute('href', 'https://ico.org.uk');
  await expect(page.locator('.ftd-end a')).toHaveText(['Back to Fifty to One', 'Read the full rules']);
  await expect(page.locator('.ftd-back a')).toHaveAttribute('href', '/fifty-to-one');
});

test('FTO-5.1: the lists show their purple bullets, and no line of text moves for them', async ({ page }) => {
  for (const [path, gap] of [['/fifty-to-one/rules', 4], ['/fifty-to-one/privacy', 8]]) {
    await doc(page, path);
    const looks = await page.locator('.ftd-list li').evaluateAll((lis) => [...new Set(lis.map((li) => { const s = getComputedStyle(li); return [s.display, s.listStyleType, s.listStylePosition, getComputedStyle(li, '::marker').color].join(' '); }))]);
    expect(looks, path).toEqual(['list-item disc outside rgb(91, 35, 160)']);
    const lines = () => page.evaluate(() => { const g = document.createRange(); return [...document.querySelectorAll('main p, main li, main h2')].flatMap((e) => { g.selectNodeContents(e); return [...g.getClientRects()].map((r) => [r.left, r.top + window.scrollY, r.width].map((n) => Math.round(n * 100) / 100).join()); }); });
    const now = await lines();
    // the layout as it was, the bullets switched off by the site's base styles
    await page.addStyleTag({ content: `.ftd-list{display:flex!important;flex-direction:column;gap:${gap}px;list-style:none!important}.ftd-list li+li{margin-top:0!important}` });
    expect(await lines(), path).toEqual(now);
  }
});

test('both pages: the same link card as /fifty-to-one, their own titles, and the sitemap lists them', async ({ page }) => {
  for (const [path, title] of [['/fifty-to-one/rules', 'Fifty to One — Rules'], ['/fifty-to-one/privacy', 'Fifty to One — Privacy note']]) {
    await doc(page, path);
    await expect(page).toHaveTitle(title);
    const meta = (sel) => page.locator(sel).first().getAttribute('content');
    expect(await meta('meta[property="og:image"]')).toBe('https://calvaryscribblings.co.uk/fifty-to-one-share.png');
    expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe(`https://calvaryscribblings.co.uk${path}`);
    await expect(page.locator('nav').first()).toBeVisible();   // the site's own header
    await expect(page.locator('footer')).toHaveCount(1);       // and footer
  }
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('<loc>https://calvaryscribblings.co.uk/fifty-to-one/rules</loc>');
  expect(sitemap).toContain('<loc>https://calvaryscribblings.co.uk/fifty-to-one/privacy</loc>');
});

// ── FTO-3.2: the judging room's built page ──────────────────────────────────────────────────
// Its pile and reading views need a signed-in judge and the Functions, so they are checked against
// parts 1, 2 and 4 in the browser suite (form.spec.mjs, at 390 px and at desktop width). Here: what
// the static export ships.
test('the judging room: never indexed, not in the sitemap, asks a signed-out visitor to sign in, no sideways scroll', async ({ page }) => {
  await page.goto('/fifty-to-one/judging');
  await page.waitForLoadState('domcontentloaded');
  await expect(page).toHaveTitle('Fifty to One — Judging room');
  expect(await page.locator('meta[name="robots"]').first().getAttribute('content')).toMatch(/noindex/);
  await expect(page.locator('[data-judging]')).toContainText('Sign in to open the judging room.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/fifty-to-one/judging');
});
