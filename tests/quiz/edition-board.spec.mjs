// QUIZ-2 — THE WINTER 2026 BOARD AND ITS TERMS, in a browser, against the emulators. Invented records
// only; nothing leaves the machine.
//   · the shipped config (WIN-1: dated and approved): everyone sees the board and the approved terms,
//     with the promoter's line; the founder preview is inert;
//   · with dates (window.__EDITION_OPENS_AT__, app/lib/editionSeam.js: emulator builds on localhost
//     only): eligible readers only, no shared ranks, the reader's own row, their own score beneath when
//     they aren't on it, a withheld name, both not-a-sponsor lines, no join button and no prices;
//   · measured at 390 and 1024.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp } from '../series/harness.mjs';
import { londonMidnight, WINTER_2026 } from '../../app/lib/leaderboards.js';
import { winterTerms, CONTACT_EMAIL } from '../../app/lib/editionTerms.js';
// The two lines word for word, as ruled: never read back from the module the page prints, or a line
// deleted there would vanish from the expectation too (QUIZ-2 mutation B4 survived exactly so).
const NOT_SPONSORS = [
  'Apple is not a sponsor of, or involved in, this competition.',
  'Google is not a sponsor of, or involved in, this competition.',
];
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

const app = adminApp('quiz-edition-board');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const ED = 'winter-2026';
const ON = 'quiz2boardreaderon';
const OFF = 'quiz2boardreaderoff';
const FOUNDER = FOUNDER_UIDS[0];
const DAY = 86400000;
const OUT = process.env.MEASURE_OUT;

/** An opening day two days ago, London midnight: the edition is open now. */
function openedTwoDaysAgo() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(Date.now() - 2 * DAY)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return londonMidnight(p.year, p.month, p.day);
}

async function seed() {
  const now = Date.now();
  await db.ref().set({
    editions: { [ED]: {
      board: { as: 'live', at: now - 60000, updatedAt: now - 60000, eligible: 4, rows: [
        { rank: 1, name: 'Cy Invented', points: 120, reachedAt: now - 5 * 3600000 },
        { rank: 2, name: '', points: 90, reachedAt: now - 6 * 3600000 },
        { rank: 3, name: 'Ada Invented', points: 90, reachedAt: now - 4 * 3600000 },
        { rank: 4, name: 'A Reader With A Very Long Display Name Indeed', points: 60, reachedAt: now - 3 * 3600000 },
      ] },
      scores: {
        [ON]: { points: 90, reachedAt: now - 4 * 3600000, rankKey: 1, attemptKey: '-Oon' },
        [OFF]: { points: 30, reachedAt: now - 2 * 3600000, rankKey: 1, attemptKey: '-Ooff' },
        [FOUNDER]: { points: 999, reachedAt: now - 2 * 3600000, rankKey: 1, attemptKey: '-Ofounder' },
      },
    } },
    // Every signed-in account here has a profile, or the profile-completion step opens over the page.
    users: { [ON]: { displayName: 'Ada Invented', username: 'adainvented' }, [OFF]: { displayName: 'Off Board', username: 'offboard' }, [FOUNDER]: { displayName: 'Founder Invented', username: 'founderinvented' } },
  });
}

async function open(page, context, { opensAt = null, as = null, path = `/leaderboard/${ED}` } = {}) {
  const refused = [];
  await context.route('**/*', (r) => { const h = new URL(r.request().url()).hostname; if (h === 'localhost' || h === '127.0.0.1') return r.continue(); refused.push(h); return r.abort(); });
  await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch {} });
  if (opensAt) await page.addInitScript((t) => { window.__EDITION_OPENS_AT__ = t; }, opensAt);
  await page.goto(path);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  if (as) await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(as));
  return { refused };
}

const visibleText = (page) => page.evaluate(() => document.body.innerText);
const NO_SALE = [/\bjoin\b/i, /subscribe/i, /\/\s*(month|year)\b/i, /per (month|year)/i, /£\s?\d+(\.\d\d)?\s*(a|per)\s*(month|year)/i];

test.beforeEach(seed);

// WIN-1 (19 Dec 2026): Ikenna approved the terms, so the shipped config is dated AND approved. Everyone
// sees the board and the approved terms, with the promoter's line; the founder preview is inert. (The
// gate for an unapproved edition is proved in tests/quiz/edition-gate.test.mjs, on an unapproved copy.)
const PROMOTER_LINE = 'The promoter is Calvary Media UK Ltd, 1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ.';
async function approvedTerms(page) {
  await expect(page.locator(`[data-edition-terms="${ED}"]`)).toBeVisible({ timeout: 60000 });
  await expect(page.locator('[data-terms-dark]')).toHaveCount(0);
  await expect(page.locator('[data-terms-draft]')).toHaveCount(0);
  const text = await visibleText(page);
  expect(text).toContain(PROMOTER_LINE);
  expect(text).not.toContain('FOR IKENNA');
  expect(text).toContain('The Winter 2026 Edition runs 2 – 16 January 2027, London time.');
  for (const line of winterTerms(WINTER_2026)) expect(text).toContain(line);
  for (const line of NOT_SPONSORS) expect(text).toContain(line);
  expect(text).toContain(CONTACT_EMAIL);
  for (const re of NO_SALE) expect(text).not.toMatch(re);
}

test.describe('WIN-1: the shipped config, dated and approved', () => {
  for (const [who, as] of [['signed out', null], ['a reader', OFF]]) {
    test(`${who}: the board, and the approved terms with the promoter's line`, async ({ page, context }) => {
      await open(page, context, { as });
      await expect(page.locator(`[data-edition-board="${ED}"]`)).toBeVisible({ timeout: 180000 });
      await expect(page.locator('[data-edition-dark]')).toHaveCount(0);
      await expect(page.locator('[data-edition-preview]')).toHaveCount(0);
      await expect(page.getByRole('link', { name: /^the terms$/i })).toHaveCount(1);
      await expect(page.getByText(/draft, founders only/i)).toHaveCount(0);
      for (const re of NO_SALE) expect(await visibleText(page)).not.toMatch(re);
      await page.goto(`/leaderboard/${ED}/terms`);
      await approvedTerms(page);
    });
  }
  test('a founder with the preview flag on: no preview, the board and terms readers see', async ({ page, context }) => {
    await db.ref(`founder_preview/${FOUNDER}/edition`).set(true);
    await open(page, context, { as: FOUNDER });
    await expect(page.locator(`[data-edition-board="${ED}"]`)).toBeVisible({ timeout: 180000 });
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-edition-preview]')).toHaveCount(0);
    await expect(page.getByText(/draft, founders only/i)).toHaveCount(0);
    await page.goto(`/leaderboard/${ED}/terms`);
    await approvedTerms(page);
  });
});

for (const [w, h] of [[390, 844], [1024, 768]]) {
  test.describe(`with dates, at ${w}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('a reader on the board: their row, eligible readers only, ranks 1…n, the withheld name, both lines, nothing for sale', async ({ page, context }) => {
      await open(page, context, { as: ON, opensAt: openedTwoDaysAgo() });
      await expect(page.locator('[data-edition-row]')).toHaveCount(4, { timeout: 180000 });
      await expect(page.locator('[data-edition-status]')).toHaveText('Now on');
      expect(await page.locator('[data-edition-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-edition-row')))).toEqual(['1', '2', '3', '4']);
      await expect(page.locator('[data-edition-row="3"]')).toHaveAttribute('data-me', '');
      await expect(page.locator('[data-me]')).toHaveCount(1);
      await expect(page.locator('[data-edition-row="2"]')).toContainText('A member');   // QUIZ-2.2
      await expect(page.locator('[data-edition-mine]')).toHaveCount(0);
      await expect(page.locator('[data-edition-preview]')).toHaveCount(0);
      // QUIZ-2.2: an edition that is on has its terms approved (the seam approves what it dates), so
      // the board links them, plainly: never the founders' draft label.
      await expect(page.getByRole('link', { name: /^the terms$/i })).toHaveCount(1);
      await expect(page.getByText(/draft, founders only/i)).toHaveCount(0);
      await expect(page.locator('[data-not-sponsor]')).toHaveText(NOT_SPONSORS);
      const text = await visibleText(page);
      for (const re of NO_SALE) expect(text).not.toMatch(re);
      const g = await page.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), height: Math.round(r.height) }; };
        const rows = [...document.querySelectorAll('[data-edition-row]')].map(box);
        const prizes = box(document.querySelector('[data-edition-prizes]'));
        return { innerWidth, scrollWidth: document.scrollingElement.scrollWidth, prizes, rows };
      });
      expect(g.scrollWidth, `no sideways scroll at ${w}`).toBeLessThanOrEqual(g.innerWidth);
      for (const r of g.rows) { expect(r.left).toBeGreaterThanOrEqual(0); expect(r.right).toBeLessThanOrEqual(w); }
      if (OUT) writeFileSync(`${OUT}-board-${w}.json`, JSON.stringify(g, null, 2));
    });
    test('a reader not on the board: their own score beneath it', async ({ page, context }) => {
      await open(page, context, { as: OFF, opensAt: openedTwoDaysAgo() });
      await expect(page.locator('[data-edition-row]')).toHaveCount(4, { timeout: 180000 });
      await expect(page.locator('[data-edition-mine]')).toContainText('Your Winter 2026 score: 30 points.');
      await expect(page.locator('[data-me]')).toHaveCount(0);
    });
  });
}
