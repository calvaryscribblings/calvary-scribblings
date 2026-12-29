// FTO-2.3 — the Fifty to One entry form, end to end in a browser, against the emulators.
//
//   npm run test:fto:form   (firebase emulators:exec --only auth,database,storage --project demo-calvary-fto …)
//
// The page runs under `next dev` with the emulator switch; its /api/fifty-to-one/* requests are
// answered by the real Functions here, whose own calls go to the emulators (harness.mjs). The
// browser may reach localhost (the page, the emulators) and Google Fonts and nothing else, and
// every completed request is checked. Writers are invented emulator accounts.

import { test, expect } from '@playwright/test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { handleStatus } from '../../functions/api/fifty-to-one/status.js';
import { handleMe } from '../../functions/api/fifty-to-one/me.js';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleList } from '../../functions/api/fifty-to-one/list.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { handleDownload } from '../../functions/api/fifty-to-one/download.js';
import { handleTick } from '../../functions/api/fifty-to-one/tick.js';
import { handleWithdraw } from '../../functions/api/fifty-to-one/withdraw.js';
import { handleIneligibleMail } from '../../functions/api/fifty-to-one/ineligible-mail.js';
import { handleNamesCheck } from '../../functions/api/fifty-to-one/names-check.js';
import { handleJudging } from '../../functions/api/fifty-to-one/judging.js';
import { handleRounds } from '../../functions/api/fifty-to-one/rounds.js';
import { ROUND_PATHS, ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS, ROUND_TWO_OPENS_MS, ROUND_TWO_CLOSE_FROM_MS } from '../../app/lib/fiftyToOneRounds.js';
import { COPY_PATHS } from '../../app/lib/fiftyToOneJudging.js';
import { cutsFor } from '../../scripts/fifty-to-one/names-check.mjs';
import { runReadingCopies, downloadObject } from '../../scripts/fifty-to-one/housekeeping.mjs';
import { chmodSync, readFileSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { HOUSE_PATHS, PLAN_AT_MS, DELETE_AT_MS, TEST_MODE_ENDS_MS, BUCKET_PERMISSIONS } from '../../app/lib/fiftyToOneHousekeeping.js';
import { openGuard } from '../../scripts/safety/guard.mjs';
import { runHousekeeping, listBucket, NAME as HOUSE_NAME } from '../../scripts/fifty-to-one/housekeeping.mjs';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS, CLOSES_MS } from '../../app/lib/fiftyToOne.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, PROJECT, NS, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, listObjects, wipeObjects, sent } from './harness.mjs';
import { docx, REFUSED, DOCX, goodFields, linesPdf, oversize } from './fixtures.mjs';
import { entryBlob } from './entry-request.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const BEFORE = OPENS_MS - 5 * 86_400_000;
const LOCAL = /^(localhost|127\.0\.0\.1)$/;
const FONTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

let admin;
test.beforeAll(async () => {
  install();
  admin = initializeApp({ projectId: PROJECT }, 'fto-form');
});
test.afterAll(async () => { await deleteApp(admin); await clearAccounts(); });
test.beforeEach(async () => { await wipe(); await wipeObjects(); await clearAccounts(); });

/** Wire the page: block everything outside, hand /api/fifty-to-one/* to the real Functions. */
async function wire(page, { now, rulesVersion = null, statusOverride = null } = {}) {
  const finished = [];
  page.on('requestfinished', (r) => finished.push(new URL(r.url()).hostname));
  if (process.env.FTO_DEBUG) {
    page.on('console', (m) => console.log('[page]', m.type(), m.text().slice(0, 300)));
    page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
    page.on('requestfailed', (r) => console.log('[failed]', r.url().slice(0, 120), r.failure()?.errorText));
  }
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    return LOCAL.test(host) || FONTS.has(host) ? route.continue() : route.abort();
  });
  const hand = (handler, opts = {}) => async (route) => {
    const req = route.request();
    const res = await handler({ request: new Request(req.url(), { method: req.method(), headers: new Headers(req.headers()), body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() }), env: ENV }, opts);
    let body = await res.text();
    if (statusOverride && handler === handleStatus && res.status === 200) body = JSON.stringify({ ...JSON.parse(body), ...statusOverride });
    return route.fulfill({ status: res.status, contentType: 'application/json', body });
  };
  await page.route('**/api/fifty-to-one/status', hand(handleStatus));
  await page.route('**/api/fifty-to-one/me', hand(handleMe));
  await page.route('**/api/fifty-to-one/enter', hand(handleEnter, { now, rulesVersion }));
  await page.route('**/api/fifty-to-one/admin', hand(handleAdmin, { now }));
  await page.route('**/api/fifty-to-one/list', hand(handleList, { now }));
  await page.route('**/api/fifty-to-one/eligibility', hand(handleEligibility, { now }));
  await page.route('**/api/fifty-to-one/download', hand(handleDownload, { now }));
  await page.route('**/api/fifty-to-one/withdraw', hand(handleWithdraw, { now }));
  await page.route('**/api/fifty-to-one/ineligible-mail', hand(handleIneligibleMail, { now }));
  await page.route('**/api/fifty-to-one/names-check', hand(handleNamesCheck, { now }));
  await page.route('**/api/fifty-to-one/judging', hand(handleJudging, { now }));
  await page.route('**/api/fifty-to-one/rounds', hand(handleRounds, { now }));
  const mail = [];
  await page.route('**/api/auth/send-verification', (route) => { mail.push(1); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.clock.setFixedTime(new Date(now));
  return { finished, mail };
}

// The site asks a new account for a name and a date of birth before anything else (the completion
// step and the age check, Providers). An invented reader who has done both, in the namespace the
// page's own database client uses on the emulator.
const CLIENT_DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'}`;
async function seedReader(uid) {
  const put = (path, value) => fetch(`${CLIENT_DB}/${path}.json?ns=calvary-scribblings-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(value) });
  await put(`users/${uid}/displayName`, 'A Test Writer');
  await put(`users/${uid}/handle`, `writer${uid.slice(0, 6).toLowerCase()}`);
  await put(`users_private/${uid}/dob`, '1990-01-01');
}

async function signIn(page, uid) {
  await seedReader(uid);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(admin).createCustomToken(uid));
}

async function open(page, wiring, uid) {
  await page.goto('/fifty-to-one#enter');
  if (uid) await signIn(page, uid);
  return wiring;
}

const enter = (page) => page.locator('[data-section="enter"]');
const expectLocalOnly = (finished) => expect(finished.filter((h) => !LOCAL.test(h) && !FONTS.has(h))).toEqual([]);

async function fill(page, { file = docx(), name = 'the-long-road.docx', type = DOCX } = {}) {
  await page.fill('#f-fullName', 'A. Test Writer');
  await page.selectOption('#f-country', 'GB');
  await page.fill('#f-title', 'The Long Road');
  await page.fill('#f-wordCount', '72,000');
  await page.fill('#f-synopsis', 'A woman walks home and finds the house gone.');
  await page.setInputFiles('#f-manuscript', { name, mimeType: type, buffer: Buffer.from(file) });
  for (const box of await page.locator('.fto-tick input').all()) await box.check();
}

// ── FTO-2.7: the rules published (RULES_VERSION set), through the real status endpoint ───────
test('with the rules published, no form before 5 January (a stored "open" changes nothing)', async ({ page }) => {
  await put(FTO_PATHS.control, { mode: 'open' });
  const w = await open(page, await wire(page, { now: BEFORE }));
  await expect(enter(page)).toContainText('The entry form opens here on Tuesday 5 January.');
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Entries open Tuesday 5 January');
  await expect(page.locator('.fto-form')).toHaveCount(0);
  expectLocalOnly(w.finished);
});

test('with the rules published, the form opens by the clock at 00:00 on 5 January, through the real status', async ({ page }) => {
  const u = await tokenFor();
  const w = await open(page, await wire(page, { now: OPENS_MS + 1000 }), u.uid);
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Enter your novel');
  await expect(page.locator('.fto-form')).toBeVisible();
  expectLocalOnly(w.finished);
});

test('FTO-2.7: “the rules” in “I agree to the rules” opens the rules page in a new tab, so the form isn’t lost', async ({ page, context }) => {
  const u = await tokenFor();
  await open(page, await wire(page, { now: OPENS_MS + 1000 }), u.uid);
  await page.fill('#f-title', 'Half-filled');
  const link = page.locator('[data-rules-link]');
  await expect(link).toHaveText('the rules');
  await expect(link).toHaveAttribute('href', '/fifty-to-one/rules');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  const [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await tab.waitForLoadState();
  expect(new URL(tab.url()).pathname).toBe('/fifty-to-one/rules');
  await expect(tab.locator('h1')).toHaveText('Fifty to One — Rules');
  await expect(page.locator('#f-title')).toHaveValue('Half-filled');
  await tab.close();
});

// ── a founder's test mode ────────────────────────────────────────────────────────────────────
test('a founder in test mode sees the form before the window, sends a real file, and gets a T- number', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${f.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'testMode', on: true }) }) });
  const w = await open(page, await wire(page, { now: BEFORE }), f.uid);
  await expect(page.locator('.fto-test-note')).toBeVisible();
  await expect(page.locator('.fto-form-head h2')).toHaveText('Enter your novel.');
  await expect(page.locator('#f-email')).toHaveValue(/@example\.test$/);
  await fill(page);
  await expect(page.locator('.fto-count')).toHaveText('9 of 500 words');
  await page.click('.fto-send');
  await expect(page.locator('[data-entry="sent"]')).toBeVisible();
  await expect(page.locator('[data-entry-no]')).toHaveText('T-001');
  await expect(page.locator('[data-entry="sent"]')).toContainText('The Long Road');
  await expect(page.locator('[data-entry="sent"]')).toContainText('London time');
  // FTO-2.4a: the confirmation went (to the Resend stub), so the page says so, to the account's address
  await expect(page.locator('[data-entry="sent"]')).toContainText(/We’ve emailed a confirmation to fto\d+@example\.test\./);
  expect(sent.at(-1).subject).toBe('[Test] Your Fifty to One entry: T-001');
  expect(await listObjects('')).toEqual(['test/T-001/manuscript.docx', 'test/T-001/synopsis.txt']);
  expect(await get(FTO_PATHS.tally)).toBe(null);
  // and the page now says this account has entered
  await page.reload(); await signIn(page, f.uid);
  await expect(page.locator('[data-entry="entered"]')).toContainText('T-001');
  expectLocalOnly(w.finished);
});

// ── the public form, with the rules published (as it will be) ───────────────────────────────
const OPEN = { now: IN_WINDOW, rulesVersion: '2026-12-20', statusOverride: { rules: true } };

test('signed out: the card asks the writer to sign in', async ({ page }) => {
  const w = await open(page, await wire(page, OPEN));
  await expect(page.locator('[data-entry="signed-out"]')).toContainText('Sign in with your Calvary account to enter.');
  await expect(page.getByRole('button', { name: 'Sign in to enter' })).toBeVisible();
  await expect(page.locator('.fto-hero [data-state]')).toHaveText('Enter your novel');
  expectLocalOnly(w.finished);
});

test('an unconfirmed email: the card, and the link sent again', async ({ page }) => {
  const u = await tokenFor({ verified: false });
  const w = await open(page, await wire(page, OPEN), u.uid);
  await expect(page.locator('[data-entry="unverified"]')).toContainText('Confirm your email first.');
  await page.getByRole('button', { name: 'Send the link again' }).click();
  await expect(page.getByRole('button', { name: 'Link sent' })).toBeVisible();
  expect(w.mail.length).toBe(1);
});

test('every field is checked as the writer sends, with the mock’s words', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  await page.click('.fto-send');
  await expect(page.locator('#e-fullName')).toHaveText('Enter your full name.');
  await expect(page.locator('#e-country')).toHaveText('Choose the country you live in.');
  await expect(page.locator('#e-title')).toHaveText('Enter your novel’s title.');
  await expect(page.locator('#e-synopsis')).toHaveText('Add a synopsis of up to 500 words.');
  await expect(page.locator('#e-manuscript')).toHaveText('Choose your manuscript.');
  await expect(page.locator('#e-consents')).toHaveText('Tick every box. Each one is a condition of entry.');
  await page.fill('#f-wordCount', '38,500');
  await page.click('.fto-send');
  await expect(page.locator('#e-wordCount')).toHaveText('Your novel must be between 40,000 and 100,000 words.');
  await page.fill('#f-synopsis', Array.from({ length: 512 }, (_, i) => `w${i}`).join(' '));
  await expect(page.locator('.fto-count')).toHaveText('512 of 500 words');
  await page.click('.fto-send');
  await expect(page.locator('#e-synopsis')).toHaveText('Your synopsis is 512 words. Bring it down to 500 or fewer.');
  expect(await listObjects('')).toEqual([]);
});

test('a file is turned away as soon as it is chosen, with its own message', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  const cases = {
    macros: 'This Word file contains macros, which we can’t accept. Save it as a plain Word document (.docx) or a PDF.',
    embedded_object: 'This Word file contains an embedded object we can’t accept. Save it as a PDF and send that instead.',
    remote_link: 'This Word file links to a template on another computer or website. Save it as a PDF and send that instead.',
    old_word_format: 'This is an older Word file (.doc). Save it as a .docx or a PDF and choose it again.',
    pdf_active_content: 'This PDF contains scripts, attached files or a form, which we can’t accept. Export a plain PDF from your writing app and choose that.',
  };
  for (const [reason, words] of Object.entries(cases)) {
    const [bytes, name, type] = REFUSED[reason];
    await page.setInputFiles('#f-manuscript', { name, mimeType: type, buffer: Buffer.from(bytes) });
    await expect(page.locator('#e-manuscript')).toHaveText(words);
  }
});

test('a writer enters: the number on screen, and then "you’ve entered" for good', async ({ page }) => {
  const u = await tokenFor();
  const w = await open(page, await wire(page, OPEN), u.uid);
  await fill(page);
  await page.click('.fto-send');
  await expect(page.locator('[data-entry-no]')).toHaveText('F2O-001');
  await expect(page.locator('[data-entry="sent"]')).toContainText('The longlist of 25 is announced on Thursday 28 January.');
  await expect(page.locator('[data-entry="sent"]')).toContainText('We’ve emailed a confirmation to');
  expect(sent.at(-1).subject).toBe('Your Fifty to One entry: F2O-001');
  expect(await get(FTO_PATHS.tally)).toEqual({ issued: 1, standing: 1 });
  await page.reload(); await signIn(page, u.uid);
  await expect(page.locator('[data-entry="entered"]')).toContainText('Your entry number is F2O-001, for The Long Road. It’s one entry per account.');
  expectLocalOnly(w.finished);
});

test('the window closes while the form is open: the writer is told, and the file is not kept', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, { ...OPEN, now: IN_WINDOW }), u.uid);
  await fill(page);
  await page.unroute('**/api/fifty-to-one/enter');
  await page.route('**/api/fifty-to-one/enter', async (route) => {
    const req = route.request();
    const res = await handleEnter({ request: new Request(req.url(), { method: 'POST', headers: new Headers(req.headers()), body: req.postDataBuffer() }), env: ENV }, { now: CLOSES_MS + 1, rulesVersion: '2026-12-20' });
    return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toHaveText('Entries closed before your entry arrived. We’re sorry — it hasn’t been entered, and your file won’t be kept.');
  expect(await listObjects('')).toEqual([]);
});

// ── FTO-3.4: the page's messages (Ikenna's rulings, 10 Dec 2026) ───────────────────────────
const enterFromPage = (route, opts = { now: IN_WINDOW, rulesVersion: '2026-12-20' }) => {
  const req = route.request();
  return handleEnter({ request: new Request(req.url(), { method: 'POST', headers: new Headers(req.headers()), body: req.postDataBuffer() }), env: ENV }, opts);
};
test('FTO-3.4: the connection drops after the entry is saved: the page says it may have arrived — and it did, with its email', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  await fill(page);
  await page.unroute('**/api/fifty-to-one/enter');
  await page.route('**/api/fifty-to-one/enter', async (route) => { await (await enterFromPage(route)).text(); return route.abort('connectionreset'); });
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toHaveText('The connection dropped before we could confirm your entry. It may still have arrived — if it did, an email with your entry number is on its way, so check your inbox before you send it again.');
  expect(await get(FTO_PATHS.tally)).toEqual({ issued: 1, standing: 1 });
  expect(sent.at(-1).subject).toBe('Your Fifty to One entry: F2O-001');
});

test('FTO-3.4: an entry from the same account still being saved: the page says so; a failed reservation keeps “failed”', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  await fill(page);
  await put(FTO_PATHS.claim(u.uid), { state: 'pending', at: IN_WINDOW - 60_000 });   // the first send, a minute ago, still going
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toHaveText('Your entry from a moment ago is still being saved. If no email with your entry number arrives within 15 minutes, send it again.');
  expect(await get(FTO_PATHS.tally)).toBeNull();
  await page.unroute('**/api/fifty-to-one/enter');
  await page.route('**/api/fifty-to-one/enter', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'busy' }) }));
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toHaveText('Your entry didn’t arrive. Check your connection and send it again.');
});

test('FTO-3.4: already entered: the page says the number is in the email', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  await fill(page);
  // the account's state as the page first read it, kept, so the form stays to show the message
  const notYet = await (await handleMe({ request: new Request('https://x.test/api/fifty-to-one/me', { method: 'POST', headers: { authorization: `Bearer ${u.idToken}` } }), env: ENV })).text();
  await page.unroute('**/api/fifty-to-one/me');
  await page.route('**/api/fifty-to-one/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: notYet }));
  await put(FTO_PATHS.claim(u.uid), { state: 'entered', at: IN_WINDOW - 60_000, entryNo: 'F2O-007' });
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toHaveText('This account has already entered Fifty to One — your entry number is in the email we sent you. It’s one entry per account.');
});

test('closed: the card, once the window has closed', async ({ page }) => {
  await open(page, await wire(page, { ...OPEN, now: CLOSES_MS + 60_000 }));
  await expect(page.locator('[data-entry="closed"]')).toContainText('Fifty to One closed at 23:59 on Monday 11 January.');
});

test('full: the card, at 50 standing', async ({ page }) => {
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  await open(page, await wire(page, OPEN));
  await expect(page.locator('[data-entry="full"]')).toContainText('All 50 places are taken.');
});

// ── MKT-1: the newsletter in the full and closed cards ──────────────────────────────────────
const NEWS = 'https://calvary-newsletter.calvarymediauk.workers.dev/subscribe';
/** The newsletter Worker, stood in for: `answer(body)` → a status, 'abort', or a promise of one. */
async function newsletter(page, answer) {
  const asked = [];
  await page.route(NEWS, async (route) => {
    asked.push(JSON.parse(route.request().postData()));
    const r = await answer(asked.at(-1));
    return r === 'abort' ? route.abort('failed') : route.fulfill({ status: r, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
  });
  return asked;
}
const news = (page) => page.locator('[data-newsletter]');
/** Opt-in: MKT_SHOTS=<folder>. The card at the round's four widths. */
async function newsShots(page, card, name) {
  if (!process.env.MKT_SHOTS) return;
  const was = page.viewportSize();
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  for (const width of [360, 390, 820, 1280]) { await page.setViewportSize({ width, height: 900 }); await page.evaluate(() => document.fonts.ready); await card.evaluate((e) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 200); }); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.MKT_SHOTS}/${name}-${width}.png` }); }
  await page.setViewportSize(was);
}

for (const [state, width] of [['closed', 390], ['full', 1280]]) {
  test(`MKT-1: ${state}, at ${width}: the newsletter is asked for once, and says so`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    if (process.env.MKT_SHOTS) await noCookieBar(page);
    if (state === 'full') await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
    let let_go; const held = new Promise((r) => { let_go = r; });
    await open(page, await wire(page, state === 'full' ? OPEN : { ...OPEN, now: CLOSES_MS + 60_000 }));
    const asked = await newsletter(page, () => held);
    const card = page.locator(`[data-entry="${state}"]`);
    await expect(card).toContainText('The longlist, the shortlist and the winner will all be in our Friday newsletter.');
    const field = page.getByLabel('Email address'), button = page.getByRole('button', { name: 'Send me the newsletter' });
    await expect(field).toHaveValue('');
    await newsShots(page, card, `fto-${state}-before`);
    await field.fill('not an address');
    await button.click();
    await expect(page.locator('#fto-news-err')).toHaveText('That doesn’t look like an email address.');
    expect(asked).toEqual([]);
    // both in one instant: the press scrolls the page smoothly, so two readings in turn can differ by the scroll
    const [a, b] = await page.evaluate((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, width: r.width, height: r.height }; }), [await field.elementHandle(), await button.elementHandle()]);
    expect(b.height).toBeGreaterThanOrEqual(44); expect(a.height).toBe(b.height);
    if (width > 640) expect(a.y).toBe(b.y); else expect(a.width).toBe(b.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await field.fill('  reader@example.test ');
    await button.click();
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await field.press('Enter');
    let_go(200);
    await expect(card).toContainText('You’re on the list. See you on Friday.');
    await expect(field).toHaveCount(0);
    expect(asked).toEqual([{ email: 'reader@example.test', place: 'fifty-to-one' }]);
    await newsShots(page, card, `fto-${state}-after`);
  });
}

test('MKT-1: signed in, the field is filled in; a failure keeps it; already on the list is said', async ({ page }) => {
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  const u = await tokenFor();
  const answers = [500, 'abort', 409];
  const asked = await (async () => { const w = await wire(page, OPEN); const a = await newsletter(page, () => answers.shift()); await open(page, w, u.uid); return a; })();
  const field = page.getByLabel('Email address'), button = page.getByRole('button', { name: 'Send me the newsletter' });
  await expect(field).not.toHaveValue('');
  const own = await field.inputValue();
  for (let i = 0; i < 2; i++) {
    await button.click();
    await expect(page.locator('#fto-news-err')).toHaveText('That didn’t go through. Try again in a moment.');
    await expect(field).toHaveValue(own);
    await expect(button).not.toHaveAttribute('aria-busy', 'true');
  }
  await button.click();
  await expect(news(page)).toContainText('You’re already on the list.');
  expect(asked.map((x) => [x.email, x.place])).toEqual(Array(3).fill([own, 'fifty-to-one']));
});

test('MKT-1: the newsletter isn’t asked for while entries are open or coming', async ({ page }) => {
  await open(page, await wire(page, OPEN));
  await expect(page.locator('[data-entry="signed-out"]')).toBeVisible();
  await expect(news(page)).toHaveCount(0);
});

test('the form at 390 px: no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  await expect(page.locator('.fto-form')).toBeVisible();
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
});

// ── FTO-2.4b: /admin/fifty-to-one, for a founder and for the names keeper ───────────────────
test('the admin list: a founder sees entries without names; the names keeper, granted, sees them with names', async ({ page, browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  const adminCall = (token, body) => handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  await adminCall(f.idToken, { action: 'testMode', on: true });
  // a test entry, made through the real form
  await open(page, await wire(page, { now: BEFORE }), f.uid);
  await fill(page);
  await page.click('.fto-send');
  await expect(page.locator('[data-entry-no]')).toHaveText('T-001');

  // the founder's admin: the test entry, no name, downloads
  const w = await wire(page, { now: BEFORE });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-role="founder"]')).toBeVisible();
  const row = page.locator('[data-entry-row="T-001"]');
  await expect(row).toContainText('The Long Road');
  await expect(row).toContainText('Test entry');
  await expect(row).not.toContainText('A. Test Writer');
  await expect(row.locator('[data-names]')).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Download manuscript' })).toBeVisible();

  // grant the names keeper by her account's email
  const k = await tokenFor();
  await page.getByPlaceholder('Her account’s email address').fill(k.email);
  await page.getByRole('button', { name: 'Grant access' }).click();
  await expect(page.locator('[data-keeper="granted"]')).toContainText(`account ending ${k.uid.slice(-6)}`);
  await expect(page.locator('[data-keeper="granted"]')).not.toContainText(k.email);

  // the keeper's own view: names, eligibility, downloads (FTO-2.6), no switch
  const ctx = await browser.newContext();
  const kp = await ctx.newPage();
  await wire(kp, { now: BEFORE });
  await kp.goto('/admin/fifty-to-one'); await signIn(kp, k.uid);
  await expect(kp.locator('[data-role="keeper"]')).toBeVisible();
  const krow = kp.locator('[data-entry-row="T-001"]');
  await expect(krow.locator('[data-names]')).toContainText('A. Test Writer');
  await expect(krow.locator('[data-names]')).toContainText(/@example\.test/);
  await expect(krow.getByRole('button', { name: 'Download manuscript' })).toBeVisible();
  await expect(kp.getByRole('button', { name: 'Follow the clock' })).toHaveCount(0);
  await krow.getByLabel('Eligibility of T-001').selectOption('ineligible');
  await krow.getByLabel('Reason for T-001').selectOption('other');
  await krow.getByLabel('Note for T-001').fill('trial');
  await krow.getByRole('button', { name: 'Save' }).click();
  await expect(krow).toContainText('Ineligible — Other, with a note: trial');
  await ctx.close();

  // and the founder's access log shows the grant and the view, without her email
  await page.getByRole('button', { name: /access log/ }).click();
  await expect(page.locator('[data-access-log]')).toContainText('gave names access to the account ending');
  await expect(page.locator('[data-access-log]')).toContainText('viewed the list with names');
  await expect(page.locator('[data-access-log]')).not.toContainText('@');
  expectLocalOnly(w.finished);
});

test('a reader who opens the admin page sees only that it is for the competition team', async ({ page }) => {
  const u = await tokenFor();
  await wire(page, { now: BEFORE });
  await page.goto('/admin/fifty-to-one'); await signIn(page, u.uid);
  await expect(page.locator('[data-role="none"]')).toHaveText('This page is for the competition team.');
});

// ── FTO-2.5: the winner, the 8 May deletion, the bucket check, clearing the tests ───────────
const asFounder = async (f, body, now) => handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${f.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
async function enterDirect(w, now, rulesVersion = '2026-12-20') {
  const form = entryBlob(goodFields(), docx(), 'novel.docx', DOCX);
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now, rulesVersion });
  return (await res.json()).entryNo;
}
async function houseTick(now) {
  const guard = await openGuard(HOUSE_NAME, { apply: true, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: () => {} });
  return runHousekeeping({ guard, now, log: () => {}, list: (p) => listBucket(STORAGE, 'owner', p), permissions: async () => ({ permissions: BUCKET_PERMISSIONS.filter((x) => x !== 'storage.objects.create') }) });
}
const acceptDialogs = (page) => page.on('dialog', (d) => d.accept());

test('the admin: a founder records the winner, holds the deletion, and sees the bucket check — all logged', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  for (let i = 0; i < 2; i++) await enterDirect(await tokenFor(), IN_WINDOW);
  await handleTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/tick', { method: 'POST' }) }, { now: IN_WINDOW, authorise: async () => ({ ok: true }) });
  const w = await wire(page, { now: IN_WINDOW });
  acceptDialogs(page);
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-winner="none"]')).toContainText('No winner is recorded yet.');
  await expect(page.locator('[data-bucket="functions"]')).toContainText('Missing: nothing');
  await expect(page.locator('[data-bucket="workflow"]')).toContainText('Not checked yet');
  await page.getByLabel('The winning entry’s number').fill('f2o-002');
  await page.getByRole('button', { name: 'Record the winner' }).click();
  await expect(page.locator('[data-winner="F2O-002"]')).toContainText('The winner is F2O-002');
  await expect(page.locator('[data-deletion-state="none"]')).toContainText('No plan yet.');
  await page.getByRole('button', { name: 'Hold the deletion' }).click();
  await expect(page.locator('[data-hold="on"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Release the hold' })).toBeVisible();
  await page.getByRole('button', { name: /access log/ }).click();
  await expect(page.locator('[data-access-log]')).toContainText('recorded the winner: F2O-002');
  await expect(page.locator('[data-access-log]')).toContainText('held the 8 May deletion');
  expect((await get(HOUSE_PATHS.hold)).by).toBe(f.uid);
  expectLocalOnly(w.finished);
});

test('the admin after the dry run: the plan shown, the winner fixed, and a refusal said in words', async ({ browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  for (let i = 0; i < 3; i++) await enterDirect(await tokenFor(), IN_WINDOW);
  await asFounder(f, { action: 'setWinner', entryNo: 'F2O-003' }, IN_WINDOW);
  await houseTick(PLAN_AT_MS);
  let ctx = await browser.newContext();
  let page = await ctx.newPage();
  await wire(page, { now: PLAN_AT_MS + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-plan]')).toContainText('around the winner F2O-003: 4 files go');
  await expect(page.locator('[data-plan]')).toContainText('and 2 stay');
  await expect(page.locator('[data-winner-fixed]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record the winner' })).toHaveCount(0);
  await expect(page.locator('[data-deletion-state="waiting"]')).toContainText('Nothing has been deleted.');
  await expect(page.locator('[data-bucket="workflow"]')).toContainText('Missing: nothing');
  await ctx.close();

  await asFounder(f, { action: 'hold', on: true }, DELETE_AT_MS - 60_000);
  await houseTick(DELETE_AT_MS);
  ctx = await browser.newContext();
  page = await ctx.newPage();
  await wire(page, { now: DELETE_AT_MS + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-deletion-state="refused"] [data-deletion-words]')).toHaveText('It won’t run: A founder has held the deletion.');
  expect((await listObjects('entries/')).length).toBe(6);
  await ctx.close();
});

test('the admin: ‘Delete test entries’ empties the test section; from 00:00 on 5 January test mode shows as closed', async ({ page, browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await asFounder(f, { action: 'testMode', on: true }, BEFORE);
  expect(await enterDirect(f, BEFORE, null)).toBe('T-001');
  const w = await wire(page, { now: BEFORE });
  acceptDialogs(page);
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-entry-row="T-001"]')).toBeVisible();
  await page.getByRole('button', { name: 'Delete test entries' }).click();
  await expect(page.getByText('No test entries yet.')).toBeVisible();
  expect(await listObjects('test/')).toEqual([]);
  expect(await get(FTO_PATHS.tally)).toBe(null);
  expectLocalOnly(w.finished);

  const ctx = await browser.newContext();
  const later = await ctx.newPage();
  await wire(later, { now: TEST_MODE_ENDS_MS });
  await later.goto('/admin/fifty-to-one'); await signIn(later, f.uid);
  await expect(later.locator('[data-test-mode="closed"]')).toContainText('Closed at 00:00 on Tuesday 5 January');
  await expect(later.getByRole('button', { name: 'Turn test mode on' })).toHaveCount(0);
  await ctx.close();
});

// Opt-in: FTO_SHOTS=<folder> saves the form, a refused file and the sent screen, for comparing
// with the mock by eye. Never runs in CI.
// ── FTO-2.6: the keeper's downloads, and Withdraw ───────────────────────────────────────────
async function keeperFor(f) {
  const k = await tokenFor();
  const r = await asFounder(f, { action: 'grantKeeper', email: k.email }, IN_WINDOW);
  expect(r.status).toBe(200);
  return k;
}

test('FTO-2.6: a real entry downloads for the names keeper only; the founder sees no download on it', async ({ page, browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  const writer = await tokenFor();
  const no = await enterDirect(writer, IN_WINDOW);
  expect(no).toBe('F2O-001');
  const k = await keeperFor(f);

  await wire(page, { now: IN_WINDOW + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  const frow = page.locator('[data-entry-row="F2O-001"]');
  await expect(frow).toContainText('The Long Road');
  await expect(frow.getByRole('button', { name: 'Download manuscript' })).toHaveCount(0);
  await expect(frow.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  await expect(page.locator('[data-role="founder"]')).toContainText('rule 8.2');

  const ctx = await browser.newContext();
  const kp = await ctx.newPage();
  await wire(kp, { now: IN_WINDOW + 60_000 });
  await kp.goto('/admin/fifty-to-one'); await signIn(kp, k.uid);
  const krow = kp.locator('[data-entry-row="F2O-001"]');
  await expect(krow.locator('[data-names]')).toContainText(writer.email);
  // the page goes straight to the signed link (the harness stops it there): catch that request
  const answer = kp.waitForResponse((r) => r.url().includes('/api/fifty-to-one/download'));
  const signed = kp.waitForRequest((r) => new URL(r.url()).hostname === 'storage.googleapis.com');
  await krow.getByRole('button', { name: 'Download manuscript' }).click();
  expect((await answer).status()).toBe(200);
  const url = new URL((await signed).url());
  expect(url.pathname).toBe('/calvary-scribblings-fifty-to-one-entries/entries/F2O-001/manuscript.docx');
  expect(url.searchParams.get('response-content-disposition')).toBe('attachment; filename="F2O-001-manuscript.docx"');
  expect(url.searchParams.get('X-Goog-Expires')).toBe('60');
  await ctx.close();
  const log = Object.values((await get('fifty_to_one/access_log')) || {});
  expect(log.filter((l) => l.action === 'download:manuscript').map((l) => [l.by, l.target])).toEqual([[k.uid, 'F2O-001']]);
});

test('FTO-2.6: Withdraw asks for the address, says a mismatch in words, confirms, then withdraws the entry', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  const writer = await tokenFor();
  const other = await tokenFor();
  expect(await enterDirect(writer, IN_WINDOW)).toBe('F2O-001');
  const k = await keeperFor(f);

  const w = await wire(page, { now: IN_WINDOW + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
  const row = page.locator('[data-entry-row="F2O-001"]');
  await row.getByRole('button', { name: 'Withdraw' }).click();
  const dialog = page.locator('[data-withdraw="F2O-001"]');
  await expect(dialog).toHaveAttribute('data-step', 'address');
  await dialog.getByLabel('The address the request for F2O-001 came from').fill(other.email);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog).toHaveAttribute('data-step', 'confirm');
  await expect(dialog).toContainText('Withdraw F2O-001?');
  await dialog.getByRole('button', { name: 'Withdraw F2O-001' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That isn’t the address this entry came from.');
  await expect(dialog).toHaveAttribute('data-step', 'address');
  expect((await get(FTO_PATHS.entry('F2O-001'))).state).toBe('standing');
  expect((await listObjects('entries/F2O-001/')).length).toBe(2);

  await dialog.getByLabel('The address the request for F2O-001 came from').fill(writer.email.toUpperCase());
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Withdraw F2O-001' }).click();
  await expect(row).toHaveAttribute('data-state', 'void');
  await expect(row.locator('[data-void="withdrawn"]')).toContainText('Withdrawn');
  await expect(page.locator('[data-withdraw="F2O-001"]')).toHaveCount(0);
  expect(await listObjects('entries/F2O-001/')).toEqual([]);
  expect(await get(FTO_PATHS.identity('F2O-001'))).toBe(null);
  expect((await get(FTO_PATHS.tally)).standing).toBe(0);
  const flat = JSON.stringify(await get('fifty_to_one/access_log'));
  expect(flat).toContain('withdraw:mismatch');
  expect(flat).toContain('withdrawn');
  expect(flat.includes('@')).toBe(false);
  expectLocalOnly(w.finished);
});

test('FTO-2.6: from 8 April there is no Withdraw', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  expect(await enterDirect(await tokenFor(), IN_WINDOW)).toBe('F2O-001');
  await wire(page, { now: Date.UTC(2027, 3, 8, 12) });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  await expect(page.locator('[data-entry-row="F2O-001"]')).toContainText('The Long Road');
  await expect(page.getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
});

// ── FTO-2.7: the ineligibility email, from the admin list ───────────────────────────────────
test('FTO-2.7: “Email the writer” shows the reason as the writer will read it, asks Other for its rule, and sends once', async ({ page }) => {
  sent.length = 0;
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  const writer = await tokenFor();
  expect(await enterDirect(writer, IN_WINDOW)).toBe('F2O-001');
  const k = await keeperFor(f);
  const mark = (body) => handleEligibility({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/eligibility', { method: 'POST', headers: { authorization: `Bearer ${k.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entryNo: 'F2O-001', ...body }) }) }, { now: IN_WINDOW + 1000 });
  expect((await mark({ status: 'ineligible', reason: 'other', note: 'Your synopsis runs to 900 words' })).status).toBe(200);

  await wire(page, { now: IN_WINDOW + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
  const row = page.locator('[data-entry-row="F2O-001"]');
  await row.getByRole('button', { name: 'Email the writer' }).click();
  const dialog = page.locator('[data-ineligible-dialog="F2O-001"]');
  await expect(dialog).toContainText('Your note goes to the writer word for word, then the rule it breaks.');
  await expect(dialog.getByRole('button', { name: 'Send the email' })).toBeDisabled();
  await dialog.getByLabel('The rule F2O-001 breaks').fill('6.3');
  await expect(dialog.locator('[data-reason-preview]')).toHaveText('Your synopsis runs to 900 words (rule 6.3).');
  await dialog.getByRole('button', { name: 'Send the email' }).click();
  await expect(row.locator('[data-ineligible-mail="sent"]')).toContainText('Ineligibility email sent');
  const m = sent.filter((x) => x.subject === 'About your Fifty to One entry: F2O-001');
  expect(m.length).toBe(1);
  expect(m[0].text).toContain('THE REASON: Your synopsis runs to 900 words (rule 6.3).');
  await expect(row.getByRole('button', { name: 'Email the writer' })).toHaveCount(0);
  const log = JSON.stringify(await get('fifty_to_one/access_log'));
  expect(log).toContain('ineligible_mail');
  expect(log.includes('@')).toBe(false);
});

test('FTO-2.7: a standard reason, previewed in the writer’s words, for a founder too', async ({ page }) => {
  sent.length = 0;
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  expect(await enterDirect(await tokenFor(), IN_WINDOW)).toBe('F2O-001');
  const k = await keeperFor(f);
  await handleEligibility({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/eligibility', { method: 'POST', headers: { authorization: `Bearer ${k.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entryNo: 'F2O-001', status: 'ineligible', reason: 'not_complete' }) }) }, { now: IN_WINDOW + 1000 });
  await wire(page, { now: IN_WINDOW + 60_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  const row = page.locator('[data-entry-row="F2O-001"]');
  await row.getByRole('button', { name: 'Email the writer' }).click();
  await expect(page.locator('[data-ineligible-dialog="F2O-001"] [data-reason-preview]')).toHaveText('Your manuscript isn’t the complete novel (rules 4.1 and 6.4).');
  await expect(page.getByLabel('The rule F2O-001 breaks')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(row.getByRole('button', { name: 'Email the writer' })).toBeVisible();
  expect(sent.filter((x) => x.subject.startsWith('About your')).length).toBe(0);
});

// ── FTO-3.1: the names check, the word counts and the door check ───────────────────────────
const NOVEL = readFileSync(new URL('./files/salt-road.pandoc.docx', import.meta.url));
async function enterNovel(w, synopsis = 'A synopsis, by Ada Nwosu, of a road.') {
  const form = entryBlob(goodFields({ fullName: 'Ada Q. Nwosu', title: 'The Salt Road', synopsis }), NOVEL, 'salt-road.docx', DOCX);
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now: IN_WINDOW });
  return (await res.json()).entryNo;
}
async function copiesTick(now = IN_WINDOW + 120_000) {
  const guard = await openGuard(HOUSE_NAME, { apply: true, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: () => {} });
  return runReadingCopies({ guard, now, list: (p) => listBucket(STORAGE, 'owner', p), download: (n) => downloadObject(STORAGE, 'owner', n) });
}

test('FTO-3.1: the names keeper clears a reading copy, hit by hit, as part 5 of the mock; founders see its state and counts, no name', async ({ page, browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  expect(await enterNovel(await tokenFor())).toBe('F2O-001');
  const k = await keeperFor(f);
  expect((await copiesTick()).made).toBe(1);

  await wire(page, { now: IN_WINDOW + 180_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
  const check = page.locator('[data-names-check]');
  await expect(check.locator('h2')).toHaveText('Clear the reading copies');
  await expect(check.locator('[data-names-progress]')).toContainText('0 of 1 cleared');
  const card = check.locator('[data-names-entry="F2O-001"]');
  await expect(card).toContainText('Writer: Ada Q. Nwosu · no pen name');
  await expect(card).toContainText('4 to check');
  await expect(card.locator('[data-hit]')).toHaveCount(4);
  // FTO-3.6: grouped under the word each matched, in the names' order; reading order inside
  await expect(card.locator('[data-names-group] h3')).toHaveText(['Ada Q. Nwosu · 1', 'Ada Nwosu · 1', 'Ada · 1', 'Nwosu · 1']);
  await expect(card.locator('[data-hit]').nth(0)).toContainText('TITLE PAGE');
  await expect(card.locator('[data-hit]').nth(1)).toContainText('SYNOPSIS');
  await expect(card.locator('[data-hit]').nth(2)).toContainText(/PAGE \d+, IN THE TEXT/);
  await expect(card.getByRole('button', { name: 'Clear for the judges' })).toBeDisabled();
  await expect(card).toContainText('4 left to check.');
  // take out three, and keep the character's "Ada" as not the writer's name; undo once
  for (const i of [0, 1, 3]) await card.locator('[data-hit]').nth(i).getByRole('button', { name: 'Take it out' }).click();
  await expect(card.locator('[data-decision="out"]')).toHaveCount(3);
  await card.locator('[data-hit]').nth(2).getByRole('button', { name: 'Not the writer’s name' }).click();
  await expect(card.locator('[data-hit]').nth(2)).toContainText('Not the writer’s name');
  await card.locator('[data-hit]').nth(2).getByRole('button', { name: 'Undo' }).click();
  await expect(card).toContainText('One left to check.');
  await card.locator('[data-hit]').nth(2).getByRole('button', { name: 'Not the writer’s name' }).click();
  // ruling 3: read the whole copy, take a paragraph out
  await card.getByRole('button', { name: 'Read the whole copy' }).click();
  await expect(card.locator('[data-whole-copy]')).toContainText('2,432 WORDS');
  await card.locator('[data-para="5"]').getByRole('button', { name: 'Take this paragraph out' }).click();
  await expect(card.locator('[data-para="5"]').getByRole('button', { name: 'Put this paragraph back' })).toBeVisible();
  await card.getByRole('button', { name: 'Clear for the judges' }).click();
  await expect(check.locator('[data-names-entry="F2O-001"]')).toHaveAttribute('data-copy-state', 'cleared');
  await expect(check.locator('[data-names-progress]')).toContainText('1 of 1 cleared');
  expect((await copiesTick(IN_WINDOW + 240_000)).judges).toBe(1);

  // the founder's list: the copy's state and its count beside the writer's, flagged; no name anywhere
  const ctx = await browser.newContext();
  const fp = await ctx.newPage();
  await wire(fp, { now: IN_WINDOW + 300_000 });
  await fp.goto('/admin/fifty-to-one'); await signIn(fp, f.uid);
  const row = fp.locator('[data-entry-row="F2O-001"]');
  await expect(row.locator('[data-copy-state]')).toHaveText('Reading copy cleared for the judges');
  await expect(row.locator('[data-word-counts]')).toContainText('72,000 words, the writer’s count · 2,432 in the reading copy · outside 40,000–100,000');
  await expect(row.locator('[data-flag-copy="out"]')).toBeVisible();
  await expect(fp.locator('[data-names-check]')).toHaveCount(0);
  await expect(fp.locator('main')).not.toContainText('Nwosu');
  await ctx.close();
});

test('FTO-3.6: emails, links and handles in their own group, after the names; each with its own actions; clearing waits on them', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  expect(await enterNovel(await tokenFor(), 'A synopsis, by Ada Nwosu, of a road. Write to ada.nwosu@example.co.uk, read www.salt-road.ink, or follow @salt_road.')).toBe('F2O-001');
  const k = await keeperFor(f);
  expect((await copiesTick()).made).toBe(1);
  await wire(page, { now: IN_WINDOW + 180_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
  const card = page.locator('[data-names-check] [data-names-entry="F2O-001"]');
  await expect(card.locator('[data-names-group] h3')).toHaveText(['Ada Q. Nwosu · 1', 'Ada Nwosu · 1', 'Ada · 1', 'Nwosu · 1', 'Emails, links and handles · 3']);
  const contacts = card.locator('[data-names-group="contact"]');
  await expect(contacts.locator('[data-hit]')).toHaveCount(3);
  await expect(contacts.locator('[data-hit]').nth(0)).toHaveAttribute('data-kind', 'email');
  await expect(contacts.locator('[data-hit]').nth(1)).toHaveAttribute('data-kind', 'link');
  await expect(contacts.locator('[data-hit]').nth(2)).toHaveAttribute('data-kind', 'handle');
  await expect(contacts.locator('[data-hit]').nth(0)).toContainText('SYNOPSIS');
  await expect(contacts.locator('[data-hit]').nth(0).locator('mark')).toHaveText('ada.nwosu@example.co.uk');
  await expect(contacts.locator('[data-hit]').nth(0)).toContainText('Write to');
  await expect(card).toContainText('7 to check');
  // every name out; the contacts still open: Clear waits
  for (const g of await card.locator('[data-names-group]:not([data-names-group="contact"]) [data-hit]').all()) await g.getByRole('button', { name: 'Take it out' }).click();
  await expect(card).toContainText('3 left to check.');
  await expect(card.getByRole('button', { name: 'Clear for the judges' })).toBeDisabled();
  // one at a time, with Undo; nothing decided for the group
  await contacts.locator('[data-hit]').nth(0).getByRole('button', { name: 'Take it out' }).click();
  await expect(contacts.locator('[data-decision="out"]')).toHaveCount(1);
  await expect(contacts.locator('[data-decision="open"]')).toHaveCount(2);
  await contacts.locator('[data-hit]').nth(0).getByRole('button', { name: 'Undo' }).click();
  await expect(card).toContainText('3 left to check.');
  for (const i of [0, 1]) await contacts.locator('[data-hit]').nth(i).getByRole('button', { name: 'Take it out' }).click();
  await contacts.locator('[data-hit]').nth(2).getByRole('button', { name: 'Not the writer’s name' }).click();
  await card.getByRole('button', { name: 'Clear for the judges' }).click();
  await expect(page.locator('[data-names-check] [data-names-entry="F2O-001"]')).toHaveAttribute('data-copy-state', 'cleared');
});

test('FTO-3.1, ruling 5: a scanned PDF is turned away at the form with Ikenna’s words', async ({ page }) => {
  const u = await tokenFor();
  await open(page, await wire(page, { now: OPENS_MS + 1000 }), u.uid);
  await page.setInputFiles('#f-manuscript', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(linesPdf([[], []])) });
  await expect(enter(page)).toContainText('We can’t read any text in this file. Send it as a .docx, or as a PDF saved from your writing software rather than scanned.');
});

// ── FTO-5: a file over 10 MB ────────────────────────────────────────────────────────────────
const SIZE_MESSAGE = 'This file is over 10 MB. Save a smaller copy and choose it again.';
const SCAN_MESSAGE = 'We can’t read any text in this file. Send it as a .docx, or as a PDF saved from your writing software rather than scanned.';
test('FTO-5: over 10 MB, a scan is told it’s a scan and anything else its size; over 100 MB nothing is read; Send sends nothing; the first answer is dropped', async ({ page }, info) => {
  if (process.env.FTO_SHOTS) await noCookieBar(page);
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  let sentEntries = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/fifty-to-one/enter')) sentEntries += 1; });
  const at = (kind, mb, ext) => { const p = info.outputPath(`${kind}-${mb}.${ext}`); writeFileSync(p, oversize(kind, mb)); return p; };
  // every read is counted, and one whose file is named in __hold waits for __go
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    window.__reads = []; window.__hold = null; window.__fail = null;
    Blob.prototype.arrayBuffer = async function arrayBuffer() {
      if (this.name) window.__reads.push(this.name);
      if (this.name && this.name === window.__fail) throw new DOMException('gone', 'NotReadableError');
      const out = await read.call(this);
      if (this.name && this.name === window.__hold) await new Promise((r) => { window.__go = r; });
      return out;
    };
  });
  await fill(page);
  await expect(page.locator('.fto-filekind')).toContainText('Word document');
  const message = page.locator('#e-manuscript');
  const pick = (p) => page.setInputFiles('#f-manuscript', p);
  const scan = at('scan', 60, 'pdf');
  for (const [path, words] of [
    [scan, SCAN_MESSAGE], [at('pdf', 11, 'pdf'), SIZE_MESSAGE], [at('scan', 11, 'pdf'), SCAN_MESSAGE], [at('docx', 11, 'docx'), SIZE_MESSAGE], [at('junk', 11, 'pdf'), SIZE_MESSAGE],
  ]) {
    await pick(path);
    await expect(message, path).toHaveText(words);
    await page.click('.fto-send');
    await expect(message, path).toHaveText(words);
  }
  // over 100 MB: the size, and the file never read
  await pick(at('scan', 101, 'pdf'));
  await expect(message).toHaveText(SIZE_MESSAGE);
  expect(await page.evaluate(() => window.__reads.includes('scan-101.pdf'))).toBe(false);
  // a file that can't be read
  await page.evaluate(() => { window.__fail = 'scan-11.pdf'; });
  await pick(info.outputPath('scan-11.pdf'));
  await expect(message).toHaveText(SIZE_MESSAGE);
  // while a big file is read: no message yet, and Send sends neither it nor the good file chosen before it
  const good = { name: 'the-long-road.docx', mimeType: DOCX, buffer: Buffer.from(docx()) };
  await pick(good);
  await expect(message).toHaveCount(0);
  await page.evaluate(() => { window.__hold = 'scan-60.pdf'; });
  await pick(scan);
  await expect(page.locator('.fto-filename')).toHaveText('scan-60.pdf');
  await expect(message).toHaveCount(0);
  await page.click('.fto-send');
  await expect(message).toHaveText(SIZE_MESSAGE);
  await page.waitForFunction(() => !!window.__go);
  // another file is picked meanwhile: the first answer never lands
  await pick(good);
  await expect(page.locator('.fto-filename')).toHaveText('the-long-road.docx');
  await expect(message).toHaveCount(0);
  await page.evaluate(() => window.__go());
  await page.waitForTimeout(500);
  await expect(page.locator('.fto-filename')).toHaveText('the-long-road.docx');
  await expect(message).toHaveCount(0);
  expect(sentEntries).toBe(0);
  if (process.env.FTO_SHOTS) for (const width of [390, 820]) {
    await page.evaluate(() => { window.__hold = null; window.__fail = null; });
    await page.setViewportSize({ width, height: 900 });
    for (const [name, path] of [['scan', scan], ['size', info.outputPath('pdf-11.pdf')]]) {
      await pick(path);
      await expect(message).toBeVisible();
      await page.locator('fieldset', { has: page.locator('#f-manuscript') }).screenshot({ path: `${process.env.FTO_SHOTS}/file-${name}-${width}.png` });
    }
  }
});

// ── FTO-5.1: a file saved over, changed or moved on the writer's own disk ───────────────────
// Real files, chosen as a browser chooses them: a press on the button, then CDP's DOM.setFileInputFiles.
// Playwright's setInputFiles fires its own change event, so it can't show a choice that goes unnoticed.
const CHANGED_MESSAGE = 'This file has changed or moved since you chose it, so nothing was sent. Choose it again.';
test('FTO-5.1: the same file chosen again is a new choice; one changed or moved since is never sent, and the form says so; one that can’t be read says that', async ({ page }, info) => {
  if (process.env.FTO_SHOTS) await noCookieBar(page);
  const u = await tokenFor();
  await open(page, await wire(page, OPEN), u.uid);
  const cdp = await page.context().newCDPSession(page);
  const chooserOpens = async () => { const up = page.waitForEvent('filechooser'); await page.click('.fto-file-btn'); await up; };
  const choose = async (path) => {
    await chooserOpens();
    const { result } = await cdp.send('Runtime.evaluate', { expression: "document.getElementById('f-manuscript')" });
    await cdp.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId });
  };
  let sentEntries = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/fifty-to-one/enter')) sentEntries += 1; });
  const message = page.locator('#e-manuscript'), name = page.locator('.fto-filename'), size = page.locator('.fto-filekind');
  const novel = info.outputPath('the-long-road.docx'), moved = info.outputPath('elsewhere.docx');
  const save = (bytes, minutes) => { writeFileSync(novel, bytes); const t = new Date(Date.now() + minutes * 60_000); utimesSync(novel, t, t); };
  await fill(page);

  // a smaller copy saved over the original, and chosen again
  save(oversize('docx', 11), -30);
  await choose(novel);
  await expect(message).toHaveText(SIZE_MESSAGE);
  save(docx(), -25);
  await choose(novel);
  await expect(message).toHaveCount(0);
  await expect(size).toContainText('KB');
  // the chooser closed without choosing: the file stays
  await chooserOpens();
  await expect(name).toHaveText('the-long-road.docx');
  await expect(message).toHaveCount(0);

  // changed after it was chosen: nothing sent, said under the file, with the focus on it
  const refused = async () => {
    await page.click('.fto-send');
    await expect(message).toHaveText(CHANGED_MESSAGE);
    await expect(page.locator('#f-manuscript')).toBeFocused();
    await expect(page.locator('#e-send')).toHaveCount(0);
    await expect(page.locator('.fto-send')).toBeEnabled();
    expect(sentEntries).toBe(0);
  };
  save(docx([['word/footnotes.xml', '<w:footnotes/>']]), -20);
  await refused();
  await refused();                       // pressed again, the same answer
  if (process.env.FTO_SHOTS) for (const width of [390, 820]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('fieldset', { has: page.locator('#f-manuscript') }).screenshot({ path: `${process.env.FTO_SHOTS}/file-changed-${width}.png` });
  }
  await choose(novel);
  await expect(message).toHaveCount(0);
  // moved after it was chosen
  renameSync(novel, moved);
  await refused();

  // a file of 10 MB or less that can't be read when it's chosen
  const locked = info.outputPath('locked.docx');
  writeFileSync(locked, docx()); chmodSync(locked, 0o000);
  await choose(locked);
  await expect(name).toHaveText('locked.docx');
  await expect(message).toHaveText('We couldn’t open this file. It may be damaged. Save a fresh copy and choose that.');
  chmodSync(locked, 0o600);

  // chosen again where it is now, it goes; and a connection that really drops still says so
  await choose(moved);
  await expect(message).toHaveCount(0);
  await page.route('**/api/fifty-to-one/enter', (route) => route.abort('connectionreset'));
  await page.click('.fto-send');
  await expect(page.locator('#e-send')).toContainText('The connection dropped before we could confirm your entry.');
  await expect(message).toHaveCount(0);
  expect(sentEntries).toBe(1);
});

// ── FTO-5: the judges' tables on a phone ────────────────────────────────────────────────────
// Invented judges and titles. The page is drawn from these answers alone, so every state is here at once.
const J5 = [['judgeaaaaaaaaaa1', 'Adaeze Fixture-Montgomery', true], ['judgeaaaaaaaaaa2', 'Tomas Placeholder'], ['judgeaaaaaaaaaa3', 'Marguerite Invented'], ['judgeaaaaaaaaaa4', 'Kofi Sample'], ['judgeaaaaaaaaaa5', 'Ines Madeup']];
function tables(which, now) {
  const uids = J5.map(([u]) => u);
  const no = (i) => `F2O-${String(i).padStart(3, '0')}`;
  const TITLES = ['The Salt Road', 'A House of Seven Unfinished Letters to the Sea', 'Harbour', 'What the Rain Kept', 'The Cartographer’s Daughter'];
  const progress = uids.map((uid, i) => ({ uid, scored: [20, 7, 0, 12, 20][i], of: 20, thirdsWaiting: i === 1 ? 2 : 0, thirdsDone: i === 0 ? 1 : 0, lastIn: i === 2 ? null : now - [1, 30, 0, 100, 200][i] * 3_600_000 }));
  const reminders = uids.map((uid, i) => ({ uid, left: i > 0, wouldReach: i === 2, nextFrom: now + 3_600_000, lastAt: i === 1 || i === 3 ? now - 7_200_000 : null }));
  const result = (id) => {
    const cut = id === 'one' ? 25 : 10, n = id === 'one' ? 30 : 25;
    const rows = Array.from({ length: n }, (_, k) => {
      const i = k + 1, tie = i >= cut - 1 && i <= cut + 1;
      const js = id === 'one' ? [uids[i % 5], uids[(i + 2) % 5], ...(i % 6 === 0 ? [uids[(i + 1) % 5]] : [])] : uids;
      const scores = Object.fromEntries(js.map((u, x) => [u, x === 0 ? 10 : 6]));
      return { no: no(i), title: TITLES[k % 5], place: tie ? cut - 1 : i, scores, kinds: js.length === 3 ? { [js[2]]: 'third' } : {}, sum: Object.values(scores).reduce((a, b) => a + b, 0), count: js.length, result: tie ? 'panel' : i < cut ? (id === 'one' ? 'longlist' : 'shortlist') : 'out' };
    });
    const list = id === 'one' ? 'longlist' : 'shortlist', panel = [no(cut - 1), no(cut), no(cut + 1)];
    return { rows, size: cut, list, [list]: rows.filter((x) => x.result === list).map((x) => x.no), panel, pending: panel, panelChoice: null, final: false, names: Object.fromEntries(J5) };
  };
  const base = { me: uids[0], now, openBlockers: [], openTwoBlockers: [], round: null, roundTwo: null };
  const judges = (welcome) => J5.map(([uid, name, you]) => ({ uid, name, you: !!you, welcome, canSendWelcome: welcome.state === 'none' }));
  const open = { state: 'open', progress, reminders, canHandOver: true, canClose: false, unassigned: [], tieReading: [] };
  const sent = { state: 'sent', at: now - 86_400_000 };
  if (which === 'panel') return { ...base, judges: judges({ state: 'none', at: null }) };
  if (which === 'one-open') return { ...base, judges: judges(sent), round: open };
  if (which === 'one-closed') return { ...base, judges: judges(sent), round: { state: 'closed', result: result('one') } };
  if (which === 'two-open') return { ...base, judges: judges(sent), round: { state: 'closed', result: { ...result('one'), final: true } }, roundTwo: { ...open, allIn: false } };
  return { ...base, judges: judges(sent), round: { state: 'closed', result: { ...result('one'), final: true } }, roundTwo: { state: 'closed', result: result('two') } };
}
test('FTO-5: the judges’ tables fit a phone, each row a card, and stay tables', async ({ page }) => {
  if (process.env.FTO_SHOTS) await noCookieBar(page);
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await wire(page, { now: R1 });
  let which = 'panel';
  await page.route('**/api/fifty-to-one/rounds', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tables(which, R1)) }));
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  const admin = page.locator('[data-judging-admin]');
  const tab = (t) => admin.getByRole('button', { name: t, exact: true });
  await expect(admin.locator('[data-judge]')).toHaveCount(5);
  if (process.env.FTO_SHOTS) await page.addStyleTag({ content: 'nextjs-portal{display:none}' });
  // FTO-5.1: the days are London's: 30 hours before 01:00 on Friday is Wednesday evening
  for (which of ['panel', 'one-open', 'one-closed', 'two-open', 'two-closed']) {
    // the real round again, from the answer for this state
    await tab('Test round').click(); await expect(admin).toHaveAttribute('data-test-round', 'on');
    await tab('The real round').click(); await expect(admin).toHaveAttribute('data-test-round', 'off');
    await admin.locator(`[data-round-tab="${which.startsWith('two') ? 'two' : 'one'}"]`).click();
    await expect(admin.locator({ panel: '[data-round-one="not_open"]', 'one-open': '[data-round-one="open"]', 'one-closed': '[data-round-one="closed"]', 'two-open': '[data-round-two="open"]', 'two-closed': '[data-round-two="closed"]' }[which])).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [360, 390, 430, 640, 720, 743, 744, 768, 820, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await admin.evaluate((el) => {
        const over = [];
        for (const t of el.querySelectorAll('table')) {
          const b = t.getBoundingClientRect(), p = t.parentElement.getBoundingClientRect();
          if (b.right > p.right + 0.5) over.push(`table ${t.className} by ${b.right - p.right}`);
          for (const c of t.querySelectorAll('tbody th, tbody td, tbody button, .fa-one')) { const r = c.getBoundingClientRect(); if (r.width && (r.right > b.right + 0.5 || r.left < b.left - 0.5)) over.push(`${t.className}: ${c.textContent.slice(0, 30)}`); }
          // no two cells of a row on top of each other
          for (const tr of t.querySelectorAll('tbody tr')) { const cs = [...tr.children].map((c) => { const g = document.createRange(); g.selectNodeContents(c); return g.getBoundingClientRect(); }).filter((r) => r.width); cs.forEach((a, i) => cs.slice(i + 1).forEach((z) => { if (Math.min(a.right, z.right) - Math.max(a.left, z.left) > 1 && Math.min(a.bottom, z.bottom) - Math.max(a.top, z.top) > 8) over.push(`overlap: ${tr.textContent.slice(0, 60)}`); })); }
        }
        const split = [...el.querySelectorAll('.fa-one')].filter((s) => s.getClientRects().length > 1).length;
        // FTO-5.1: each heading above its column, an entry number on one line, the hand-over button on two at most, no line starting with a dot
        const astray = [];
        const left = (e) => { const g = document.createRange(); g.selectNodeContents(e); return Math.min(...[...g.getClientRects()].filter((r) => r.width).map((r) => r.left)); };
        const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size; };
        const heads = [...el.querySelectorAll('.fa-t-progress thead th')].slice(0, -1);
        if (getComputedStyle(el.querySelector('table tbody tr')).display === 'table-row') for (const tr of el.querySelectorAll('.fa-t-progress tbody tr')) heads.forEach((h, i) => { if (Math.abs(left(h) - left(tr.children[i])) > 0.5) astray.push(`${h.textContent}: ${left(h) - left(tr.children[i])}`); });
        for (const c of el.querySelectorAll('.fa-t-rows tbody td:nth-child(2)')) if (lines(c) !== 1) astray.push(`two lines: ${c.textContent}`);
        for (const c of el.querySelectorAll('.fa-t-progress .fa-row')) if (c.getBoundingClientRect().height > 50) astray.push(`button ${c.getBoundingClientRect().height}px tall`);
        for (const s of el.querySelectorAll('.fa-one')) if (/^\s*·/.test(s.textContent)) astray.push(`dot first: ${s.textContent}`);
        for (const c of el.querySelectorAll('.fa-t-own td')) if ([...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes('·'))) astray.push('a loose dot');
        return { astray, sideways: document.documentElement.scrollWidth - window.innerWidth, over, split, cards: getComputedStyle(el.querySelector('table tbody tr')).display };
      });
      expect(m, `${which} at ${width}`).toEqual({ sideways: 0, over: [], split: 0, astray: [], cards: width <= 743 ? 'grid' : 'table-row' });
      if (process.env.FTO_SHOTS && [390, 820, 1280].includes(width)) await admin.screenshot({ path: `${process.env.FTO_SHOTS}/judges-${which}-${width}.png` });
    }
    // still tables: every row a row of cells with a header, on a phone too
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(admin.getByRole('table').first()).toBeVisible();
    for (const t of await admin.getByRole('table').all()) {
      const rows = await t.locator('tbody tr').count();
      await expect(t.getByRole('rowheader')).toHaveCount(rows);
      expect(await t.getByRole('cell').count()).toBeGreaterThanOrEqual(rows);
    }
    if (which === 'one-open' || which === 'two-open') {
      const words = which === 'one-open' ? ['Scored', 'Third reads', 'Last in', 'Last reminded'] : ['Scored', 'Last in', 'Last reminded'];
      const row = admin.locator('[data-progress-row]').first();
      expect(await row.locator('td[data-label]').evaluateAll((tds) => tds.map((x) => getComputedStyle(x, '::before').content.replaceAll('"', '')))).toEqual(words);
      await expect(admin.getByRole('columnheader', { name: 'LAST REMINDED' })).toHaveCount(1);
      await expect(admin.locator('[data-progress-row]').nth(1).locator('[data-label="Last in"]')).toHaveText('2 days ago');
    }
    if (which === 'one-closed') await expect(admin.locator('[data-panel-tie]')).toContainText('F2O-024, F2O-025 and F2O-026 still tie for the last places');
    if (which.endsWith('closed')) {
      const tied = admin.locator('[data-result-kind="panel"]').first();
      await expect(tied).toHaveCSS('background-color', 'rgb(255, 246, 219)');
      for (const c of await tied.locator('th,td').all()) await expect(c).toHaveCSS('background-color', NO_FILL);
    }
  }
});

// ── FTO-3.2: the judging room and round one (parts 1, 2 and 4) ──────────────────────────────
const R1 = ROUND_ONE_OPENS_MS + 3_600_000;
async function seedJudging(n, paras = 70) {
  for (let i = 1; i <= n; i++) {
    const id = `F2O-${String(i).padStart(3, '0')}`;
    const paragraphs = [{ k: 'h', runs: [{ t: 'One' }] }, ...Array.from({ length: paras }, (_, k) => ({ k: 'p', runs: [{ t: `Line ${k} of ${id}, ` }, { t: 'in italics', i: true }, { t: ` ${'word '.repeat(95).trim()}.` }] }))];
    const object = `copies/${id}/judges-v1.json`;
    await fetch(`${STORAGE}/upload/storage/v1/b/calvary-scribblings-fifty-to-one-entries/o?uploadType=media&name=${encodeURIComponent(object)}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, words: 7002, synopsis: `A synopsis of ${id}.`, paragraphs, cuts: cutsFor(paragraphs) }) });
    await put(FTO_PATHS.entry(id), { state: 'standing', title: `An Invented Title ${i}`, wordCount: 72000, eligibility: { status: 'eligible', at: 1 } });
    await put(COPY_PATHS.copy(id), { state: 'made', words: 7002, judges: { version: 1, object, at: 1 } });
    await put(COPY_PATHS.check(id), { version: 1, cleared: { at: 1 } });
  }
}
const roundsCall = async (f, body, now = R1) => (await handleRounds({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/rounds', { method: 'POST', headers: { authorization: `Bearer ${f.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now })).json();
const JUDGE_NAMES = ['Ezioma Kalu', 'Ever Obi', 'Rosemary Okafor', 'Ikenna Okeh', 'Ikenna Okpara'];
async function openRound(f) {
  const js = [];
  for (let i = 0; i < 5; i++) { const j = await tokenFor(); js.push(j); await roundsCall(f, { action: 'grantJudge', email: j.email, name: JUDGE_NAMES[i] }); }
  const o = await roundsCall(f, { action: 'open' });
  expect(o.round?.state).toBe('open');
  return js;
}

for (const [label, size] of [['390 px', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
  test(`FTO-3.2 at ${label}: the pile, reading and scoring as parts 1 and 2; copying, printing and right-clicking blocked`, async ({ page }) => {
    await page.setViewportSize(size);
    const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
    await seedJudging(10);
    const js = await openRound(f);
    const judge = js[1];   // Ever Obi
    const w = await wire(page, { now: R1 + 60_000 });
    await page.goto('/fifty-to-one/judging'); await signIn(page, judge.uid);
    // part 1: the pile
    const band = page.locator('[data-pile]');
    await expect(band.locator('h1')).toHaveText('Round one');
    await expect(band).toContainText('FIFTY TO ONE · JUDGING ROOM');
    await expect(band).toContainText('the synopsis and the first 5,000 words of each. Scores are due by 23:59 London time on Sunday 24 January.');
    await expect(band.locator('[data-pile-progress]')).toContainText(/^0 of 4 scored4 to go$/);
    await expect(band).toContainText('Signed in as Ever Obi');
    await expect(page.locator('[data-sealed]')).toHaveText('Your scores are sealed. Nobody sees them, and you see no one else’s, until the round closes. Every entry here reaches you without its writer’s name.');
    await expect(page.locator('[data-pile-section="to_score"] h2')).toHaveText('STILL TO SCORE · 4');
    expect(await band.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(42, 11, 79)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const first = page.locator('[data-pile-item]').first();
    const no = await first.getAttribute('data-pile-item');
    await expect(first).toContainText('Not opened yet');
    await first.getByRole('button', { name: 'Read' }).click();
    // part 2: reading
    const art = page.locator(`[data-reading="${no}"]`);
    await expect(art.locator('h1')).toHaveText(/^An Invented Title \d+$/);
    await expect(art).toContainText(`${no} · ROUND ONE`);
    await expect(art.locator('[data-synopsis]')).toContainText(`A synopsis of ${no}.`);
    await expect(art.locator('[data-watermark]')).toContainText(`EVER OBI · ${no}`);
    await expect(art.locator('[data-cut]')).toHaveText('The first 5,000 words end here.');
    await expect(art).not.toContainText(`Line 60 of ${no}`);
    expect(await art.locator('[data-text] span').first().evaluate((el) => getComputedStyle(el).fontStyle)).toBe('italic');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // the three blocks (ruling of 10 Dec 2026)
    const prevented = await art.evaluate((el) => {
      const ev = (e) => { el.querySelector('[data-text] p').dispatchEvent(e); return e.defaultPrevented; };
      return {
        copy: ev(new ClipboardEvent('copy', { bubbles: true, cancelable: true })),
        cut: ev(new ClipboardEvent('cut', { bubbles: true, cancelable: true })),
        menu: ev(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
        select: getComputedStyle(el).userSelect,
      };
    });
    expect(prevented).toEqual({ copy: true, cut: true, menu: true, select: 'none' });
    await page.emulateMedia({ media: 'print' });
    expect(await page.evaluate(() => getComputedStyle(document.body).display)).toBe('none');
    await page.emulateMedia({ media: 'screen' });
    // scoring
    const aside = page.locator('[data-scoring]');
    await expect(aside.locator('h2')).toHaveText('How much do you want to read the rest of this book?');
    await expect(aside.getByRole('button', { name: 'Submit your score' })).toBeDisabled();
    await aside.getByRole('button', { name: '7, seven' }).click();
    await expect(aside.getByRole('button', { name: '7, seven' })).toHaveAttribute('aria-pressed', 'true');
    await expect(aside.locator('[data-saved]')).toContainText('Saved at');
    await aside.getByLabel('Private note').fill('A sure voice from the first page.');
    await expect.poll(async () => (await get(ROUND_PATHS.score(no, judge.uid)))?.note).toBe('A sure voice from the first page.');
    page.once('dialog', (d) => d.accept());
    await aside.getByRole('button', { name: 'Submit your score' }).click();
    await expect(aside.locator('[data-locked]')).toContainText('Your score of 7 is locked.');
    await expect(aside.getByRole('button', { name: '8, eight' })).toBeDisabled();
    expect((await get(ROUND_PATHS.score(no, judge.uid))).submittedAt).toBeTruthy();
    // back to the pile: scored
    await page.getByRole('button', { name: 'Back to your pile' }).click();
    await expect(page.locator('[data-pile-section="scored"]')).toContainText('Your score: 7');
    await expect(page.locator('[data-pile-progress]')).toContainText('1 of 4 scored');
    // not a judge; and not this judge's entry
    expectLocalOnly(w.finished);
  });
}

test('FTO-3.2: the room refuses a stranger, and an entry outside the judge’s pile', async ({ page, browser }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await seedJudging(10);
  const js = await openRound(f);
  const round = await get(ROUND_PATHS.round());
  const notMine = Object.keys(round.piles[js[0].uid]).length && ['F2O-001', 'F2O-002', 'F2O-003', 'F2O-004', 'F2O-005', 'F2O-006', 'F2O-007', 'F2O-008', 'F2O-009', 'F2O-010'].find((x) => !round.piles[js[0].uid][x]);
  await wire(page, { now: R1 + 60_000 });
  await page.goto(`/fifty-to-one/judging?read=${notMine}`); await signIn(page, js[0].uid);
  await expect(page.locator('[data-judging-refused="not_yours"]')).toHaveText('That entry isn’t in your pile.');
  const ctx = await browser.newContext(); const sp = await ctx.newPage();
  const stranger = await tokenFor();
  await wire(sp, { now: R1 + 60_000 });
  await sp.goto('/fifty-to-one/judging'); await signIn(sp, stranger.uid);
  await expect(sp.locator('[data-judging-refused="not_a_judge"]')).toHaveText('This page is for the judges.');
  await ctx.close();
});

test('FTO-6: what holds a round up, by number; the panel reads its state again after a ruling, a deletion and when the tab comes back, and nothing else moves', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  const now = OPENS_MS - 86_400_000;
  const seed = async (no, { ruled, cleared, ready } = {}) => {
    const T = no.startsWith('T-');
    await put(T ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no), { state: 'standing', title: `A Secret Title ${no}`, wordCount: 72000, ...(ruled ? { eligibility: { status: 'eligible', at: 1 } } : {}) });
    await put(COPY_PATHS.copy(no, T), { state: 'made', words: 60000, ...(ready ? { judges: { version: 1, object: 'x', at: 1 } } : {}) });
    await put(COPY_PATHS.check(no, T), { version: 1, ...(cleared ? { cleared: { at: 1 } } : {}) });
  };
  for (const no of ['T-001', 'T-002', 'T-005']) await seed(no, { cleared: true, ready: true });
  await seed('T-004', { ruled: true }); await seed('T-006', { ruled: true, cleared: true });
  for (let i = 1; i <= 24; i++) await seed(`F2O-${String(i).padStart(3, '0')}`, { cleared: true, ready: true });
  await asFounder(f, { action: 'testMode', on: true }, now);
  const w = await wire(page, { now });
  let states = 0;
  page.on('request', (r) => { if (r.url().endsWith('/rounds')) states++; });
  acceptDialogs(page);
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  const panel = page.locator('[data-judging-admin]'), held = (k) => panel.locator(`[data-held="${k}"]`);
  // ten numbers at most
  await expect(held('eligible')).toHaveText(`Still to be ruled eligible: ${Array.from({ length: 10 }, (_, i) => `F2O-${String(i + 1).padStart(3, '0')}`).join(', ')} and 14 more.`);
  await panel.getByRole('button', { name: 'Test round' }).click();
  await expect(held('eligible')).toHaveText('Still to be ruled eligible: T-001, T-002 and T-005.');
  await expect(held('keeper')).toHaveText('Still to be cleared by the names keeper: T-004.');
  await expect(held('ready')).toHaveText('Cleared, and ready for the judges within 15 minutes: T-006.');
  await expect(panel.getByRole('button', { name: 'Open round one' })).toBeDisabled();
  await expect(panel).not.toContainText('Secret Title');
  await panel.getByLabel('The judge’s name, as it appears on the panel').fill('An Invented Judge');
  // a ruling below: the panel says so by itself, still on the test round, the name being typed still there
  const row = page.locator('[data-eligibility="T-001"]');
  await row.getByLabel('Eligibility of T-001').selectOption('eligible');
  const before = states;
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(held('eligible')).toHaveText('Still to be ruled eligible: T-002 and T-005.');
  expect(states - before).toBe(1);
  await expect(panel).toHaveAttribute('data-test-round', 'on');
  await expect(panel.getByLabel('The judge’s name, as it appears on the panel')).toHaveValue('An Invented Judge');
  // the keeper clears one and the job writes another, elsewhere: seen when the tab comes back into view
  await seed('T-004', { ruled: true, cleared: true }); await seed('T-006', { ruled: true, cleared: true, ready: true });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(held('ready')).toHaveText('Cleared, and ready for the judges within 15 minutes: T-004.');
  await expect(held('keeper')).toHaveCount(0);
  // a read that fails leaves what's shown
  await page.route('**/api/fifty-to-one/rounds', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"no"}' }), { times: 1 });
  const failed = page.waitForResponse((r) => r.url().endsWith('/rounds') && r.status() === 502);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await failed;
  await expect(held('ready')).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  // one overtaken by a press is dropped: the panel stays on the round the press chose
  let letGo; const gate = new Promise((r) => { letGo = r; });
  await page.route('**/api/fifty-to-one/rounds', async (r) => { await gate; await r.fallback(); }, { times: 1 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await panel.getByRole('button', { name: 'The real round' }).click();
  await expect(panel).toHaveAttribute('data-test-round', 'off');
  const late = page.waitForResponse((r) => r.url().endsWith('/rounds'));
  letGo(); await late;
  await expect(held('eligible')).toContainText('F2O-001');
  await panel.getByRole('button', { name: 'Test round' }).click();
  await expect(held('eligible')).toContainText('T-002');
  // deleted below: nothing stands
  await page.getByRole('button', { name: 'Delete test entries' }).click();
  await expect(panel.locator('[data-blocker="no_entries"]')).toHaveText('There are no standing entries.');
  await expect(panel.locator('[data-held]')).toHaveCount(0);
  expectLocalOnly(w.finished);
});

test('FTO-6: a centred line is centred in “Read the whole copy”', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  expect(await enterNovel(await tokenFor())).toBe('F2O-001');
  const k = await keeperFor(f);
  expect((await copiesTick()).made).toBe(1);
  const rec = await get(COPY_PATHS.copy('F2O-001'));
  const copy = JSON.parse((await downloadObject(STORAGE, 'owner', rec.object)).toString('utf8'));
  expect(copy.paragraphs[5].k).toBe('p');
  copy.paragraphs[5].c = true;
  await fetch(`${STORAGE}/upload/storage/v1/b/calvary-scribblings-fifty-to-one-entries/o?uploadType=media&name=${encodeURIComponent(rec.object)}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(copy) });
  await wire(page, { now: IN_WINDOW + 180_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
  const card = page.locator('[data-names-entry="F2O-001"]');
  await card.getByRole('button', { name: 'Read the whole copy' }).click();
  const align = (n) => card.locator(`[data-para="${n}"]`).evaluate((el) => [el, ...el.querySelectorAll('*')].some((x) => getComputedStyle(x).textAlign === 'center' && x.tagName !== 'BUTTON'));
  await expect(card.locator('[data-para="5"]')).toBeVisible();
  expect(await align(5)).toBe(true);
  expect(await align(6)).toBe(false);
});

test('FTO-3.2: the founders’ view as part 4: sealed progress while open, then the result with every judge’s scores', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await seedJudging(4);
  const js = await openRound(f);
  // one judge scores a little; the round stays sealed
  const round = await get(ROUND_PATHS.round());
  const judgeCall = async (j, body, now) => (await handleJudging({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/judging', { method: 'POST', headers: { authorization: `Bearer ${j.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now })).json();
  const firstNo = Object.keys(round.piles[js[0].uid])[0];
  await judgeCall(js[0], { action: 'submit', entryNo: firstNo, score: 9 }, R1 + 1000);
  await wire(page, { now: R1 + 120_000 });
  await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
  const admin = page.locator('[data-judging-admin]');
  await expect(admin.locator('h2').first()).toHaveText('Judging');
  await expect(admin.locator('[data-sealed]')).toHaveText('Scores are sealed. Nobody sees them, you included, until you close the round.');
  await expect(admin.locator(`[data-progress-row="${js[0].uid}"]`)).toContainText(/Ezioma Kalu\d of \d/);
  await expect(admin.locator(`[data-progress-row="${js[0].uid}"]`)).toContainText('1 of');
  await expect(admin).not.toContainText(/Your score|AVERAGE/);
  await expect(admin.getByRole('button', { name: 'Close round one' })).toBeDisabled();
  await expect(admin).toContainText('Opens at 00:00 on Monday 25 January, once every score and third read is in.');
  // everyone scores; after the deadline it closes
  const r2 = await get(ROUND_PATHS.round());
  for (const j of js) for (const no of Object.keys(r2.piles[j.uid] || {})) if (!r2.scores?.[no]?.[j.uid]?.submittedAt) await judgeCall(j, { action: 'submit', entryNo: no, score: 6 }, R1 + 2000);
  await wire(page, { now: ROUND_ONE_DEADLINE_MS + 60_000 });
  page.on('dialog', (d) => d.accept());
  await page.reload(); await signIn(page, f.uid);
  await admin.getByRole('button', { name: 'Close round one' }).click();
  const result = admin.locator('[data-result]');
  await expect(result).toContainText('Closed.');
  await expect(result.locator('[data-result-row]')).toHaveCount(4);
  await expect(result.locator('[data-result-row]').first()).toContainText('Longlist');
  // FTO-3.6: every mark to two decimals
  for (const t of await result.locator('[data-mark]').allTextContents()) expect(t).toMatch(/^\d+\.\d{2}$/);
  await expect(result.locator('[data-by-judge]')).toContainText('Ezioma Kalu');
  await expect(result.locator('[data-by-judge]')).toContainText(`${firstNo} 9`);
  await expect(result.getByRole('button', { name: 'Copy the longlist, titles only' })).toBeEnabled();
});

// ── FTO-4.1: round two's room and admin ────────────────────────────────────────────────────
test('FTO-4.1: round two’s room — its words, the first 15,000 words, due Thursday 18 February, its step-aside line; the admin’s progress, close, the result around the cut and the panel’s record', async ({ page }) => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await seedJudging(12, 160);
  const js = await openRound(f);
  const judgeCall = async (j, body, now) => (await handleJudging({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/judging', { method: 'POST', headers: { authorization: `Bearer ${j.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now })).json();
  const scoreRound = async (id, scoreOf, now) => {
    const r = await get(ROUND_PATHS.roundIn(id));
    for (const j of js) for (const no of Object.keys(r.piles[j.uid] || {})) if (!r.piles[j.uid][no].steppedAside) await judgeCall(j, { action: 'submit', entryNo: no, score: scoreOf(no) }, now);
  };
  await scoreRound('one', () => 6, R1 + 1000);
  expect((await roundsCall(f, { action: 'close' }, ROUND_ONE_DEADLINE_MS + 60_000)).round.result.longlist).toHaveLength(12);
  const R2 = ROUND_TWO_OPENS_MS + 3_600_000;
  expect((await roundsCall(f, { action: 'open', round: 'two' }, R2)).roundTwo.state).toBe('open');
  // the room
  const judge = js[1];
  await wire(page, { now: R2 + 60_000 });
  await page.goto('/fifty-to-one/judging'); await signIn(page, judge.uid);
  const band = page.locator('[data-pile]');
  await expect(band.locator('h1')).toHaveText('Round two');
  await expect(band.locator('.ftj-lede')).toHaveText('Your 12 entries: the synopsis and the first 15,000 words of each. Scores are due by 23:59 London time on Thursday 18 February.');
  await expect(band.locator('[data-pile-progress]')).toContainText(/^0 of 12 scored12 to go$/);
  const first = page.locator('[data-pile-item]').first();
  const no = await first.getAttribute('data-pile-item');
  await first.getByRole('button', { name: 'Read' }).click();
  await expect(page.locator('.ftj-due')).toHaveText('ROUND TWO · DUE THURSDAY 18 FEBRUARY');
  const art = page.locator(`[data-reading="${no}"]`);
  await expect(art.locator('.ftj-eyebrow')).toHaveText(`${no} · ROUND TWO`);
  await expect(art.locator('[data-cut]')).toHaveText('The first 15,000 words end here.');
  await expect(art).toContainText(`Line 140 of ${no}`);
  await expect(art).not.toContainText(`Line 155 of ${no}`);
  await expect(page.locator('[data-step-aside-line]')).toHaveText('If you know who wrote it, or you’ve read it before, step aside, and its mark comes from the other judges alone.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // stepping aside: no replacement
  page.once('dialog', (d) => { expect(d.message()).toBe('Step aside on this entry? It leaves your pile, and its mark comes from the other judges alone.'); d.accept(); });
  await page.getByRole('button', { name: 'I recognise this entry' }).click();
  await expect(page.locator('[data-pile-progress]')).toContainText('0 of 11 scored');
  expect(Object.values((await get(ROUND_PATHS.roundIn('two'))).piles).filter((p) => p[no] && !p[no].steppedAside)).toHaveLength(4);
  // the admin, sealed while open
  await scoreRound('two', (n) => (Number(n.slice(4)) <= 8 ? 9 : Number(n.slice(4)) <= 11 ? 6 : 3), R2 + 2000);
  const fp = await page.context().newPage();
  await wire(fp, { now: R2 + 120_000 });
  await fp.goto('/admin/fifty-to-one'); await signIn(fp, f.uid);
  const admin = fp.locator('[data-judging-admin]');
  await expect(admin.locator('[data-round-two="open"] h3')).toHaveText('ROUND TWO · DUE THURSDAY 18 FEBRUARY');
  await expect(admin.locator('[data-round-tab="two"]')).toHaveAttribute('aria-current', 'page');
  await expect(admin.locator('[data-round-two] [data-sealed]')).toHaveText('Scores are sealed. Nobody sees them, you included, until you close the round.');
  await expect(admin.locator(`[data-progress-row="${judge.uid}"]`)).toContainText('11 of 11');
  await expect(admin).not.toContainText(/AVERAGE|Shortlist/);
  await expect(admin.getByRole('button', { name: 'Close round two' })).toBeDisabled();
  await expect(admin.locator('[data-close-rule]')).toHaveText('Opens at 00:00 on Friday 19 February, once every judge has scored every entry they haven’t stepped aside on; or, if a judge hasn’t finished, with the scores that are in, once every entry has three at least.');
  // closed after the deadline: the result around the cut, places 8 to 12, and the tie at 10th for the panel
  await wire(fp, { now: ROUND_TWO_CLOSE_FROM_MS + 60_000 });
  fp.on('dialog', (d) => d.accept());
  await fp.reload(); await signIn(fp, f.uid);
  await admin.getByRole('button', { name: 'Close round two' }).click();
  const result = admin.locator('[data-result]');
  await expect(result.locator('[data-around-cut]')).toHaveText('AROUND THE CUT · PLACES 8 TO 12');
  await expect(result.locator('[data-result-row]')).toHaveCount(5);
  await expect(result.locator('[data-result-row="F2O-009"]')).toContainText('Tie: panel votes');
  await expect(result.locator('[data-result-row="F2O-008"]')).toContainText('Shortlist');
  await expect(result.locator('[data-by-judge]')).toContainText('Ever Obi');
  const rec = result.locator('[data-panel-record]');
  await expect(rec).toContainText('F2O-009, F2O-010 and F2O-011 tie for the last two places on the shortlist, so the panel votes.');
  await expect(rec.getByRole('button', { name: 'Record the panel’s choice' })).toBeDisabled();
  await rec.locator('[data-panel-pick="F2O-011"]').check();
  await rec.locator('[data-panel-pick="F2O-009"]').check();
  await rec.getByRole('button', { name: 'Record the panel’s choice' }).click();
  await expect(result.locator('[data-panel-choice]')).toContainText('The panel’s choice: F2O-009 and F2O-011, recorded by you on');
  await expect(result.locator('[data-result-row="F2O-010"]')).toContainText('Not shortlisted (the panel)');
  await expect(result.locator('[data-result-row="F2O-011"]')).toContainText('Shortlist (the panel)');
  expect(await get(`${FTO_PATHS.entry('F2O-011')}/result`)).toEqual({ stage: 'shortlist', published: false });
  expect(await fp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// ── FTO-4.2: every button presses, and says what it's doing ─────────────────────────────────
const NO_FILL = 'rgba(0, 0, 0, 0)';
/** Every POST to an endpoint waits here until released; `n()` counts them. */
async function hold(page, path) {
  let count = 0, open;
  const gate = new Promise((r) => { open = r; });
  await page.route(`**/api/${path}`, async (route) => { count += 1; await gate; return route.fallback(); });
  return { n: () => count, release: () => open() };
}
/** Rest, hover, held down, and the keyboard's ring, all from computed styles. The press is never let go on the button. */
async function pressable(page, loc, { rest = NO_FILL, hover, press, ring = 'rgb(74, 26, 133)' }) {
  await loc.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect(loc).toHaveCSS('background-color', rest);
  await loc.hover();
  await expect(loc).toHaveCSS('background-color', hover);
  await expect(loc).toHaveCSS('transform', 'none');
  await page.mouse.down();
  await expect(loc).toHaveCSS('background-color', press);
  await expect(loc).toHaveCSS('transform', 'matrix(0.985, 0, 0, 0.985, 0, 0)');
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await page.keyboard.press('Shift');
  await loc.focus();
  await expect(loc).toHaveCSS('outline', `${ring} solid 2px`);
  await expect(loc).toHaveCSS('outline-offset', '3px');
}
/** Every button drawn is a 44px target, and each class keeps one height. */
async function targets(page, root) {
  const all = await page.locator(root).locator('button').evaluateAll((els) => els.filter((e) => e.offsetWidth).map((e) => {
    const s = getComputedStyle(e);
    return { t: e.textContent.trim(), c: e.className, w: e.offsetWidth, h: e.offsetHeight, inline: e.getAttribute('style'), cursor: s.cursor, off: e.disabled };
  }));
  expect(all.length).toBeGreaterThan(0);
  const heights = {};
  for (const b of all) {
    expect(b.h, `${b.t}: ${b.h}px high`).toBeGreaterThanOrEqual(44);
    expect(b.w, `${b.t}: ${b.w}px wide`).toBeGreaterThanOrEqual(44);
    expect(b.inline, b.t).toBe(null);
    if (b.off) expect(b.cursor, b.t).toBe('not-allowed');
    (heights[b.c] ||= new Set()).add(b.h);
  }
  for (const [c, hs] of Object.entries(heights)) expect([...hs], `${c} has one height`).toHaveLength(1);
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Opt-in, for the eye: FTO_SHOTS=<folder>. Never in CI. */
const shot = (page, name) => (process.env.FTO_SHOTS ? page.screenshot({ path: `${process.env.FTO_SHOTS}/${name}.png`, fullPage: true }) : null);
const noCookieBar = (page) => page.addInitScript(() => localStorage.setItem('cs_cookie_consent', 'declined'));

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`FTO-4.2 at ${width}: a founder’s buttons — hover, pressed, focus, disabled, selected, 44px; Reduce Motion presses by colour alone`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await noCookieBar(page);
    const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
    await asFounder(f, { action: 'testMode', on: true }, BEFORE);
    expect(await enterDirect(f, BEFORE, null)).toBe('T-001');
    const j = await tokenFor();
    await roundsCall(f, { action: 'grantJudge', email: j.email, name: JUDGE_NAMES[0] });
    await wire(page, { now: BEFORE });
    await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
    const btn = (name) => page.getByRole('button', { name, exact: true });
    await expect(page.locator('[data-entry-row="T-001"]')).toBeVisible();
    await expect(page.locator('[data-panel]')).toBeVisible();
    await targets(page, 'main');
    await shot(page, `founder-${width}`);
    // the dark page's button, and a selected toggle, which stays filled and still presses
    await pressable(page, btn('Let me enter again'), { hover: 'rgba(201, 168, 76, 0.08)', press: 'rgba(201, 168, 76, 0.14)', ring: 'rgb(245, 240, 232)' });
    await expect(btn('Follow the clock')).toHaveAttribute('aria-pressed', 'true');
    await expect(btn('Closed')).toHaveCSS('background-color', NO_FILL);
    await pressable(page, btn('Follow the clock'), { rest: 'rgb(107, 47, 173)', hover: 'rgb(118, 62, 178)', press: 'rgb(126, 74, 181)', ring: 'rgb(245, 240, 232)' });
    // disabled: dimmed, not-allowed, and it answers neither hover nor press
    const off = btn('Grant access');
    await expect(off).toBeDisabled();
    await expect(off).toHaveCSS('opacity', '0.45');
    await expect(off).toHaveCSS('cursor', 'not-allowed');
    await off.scrollIntoViewIfNeeded();
    const b = await off.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await expect(off).toHaveCSS('background-color', NO_FILL);
    await expect(off).toHaveCSS('transform', 'none');
    await page.mouse.up();
    // the cream panel's three kinds
    await pressable(page, btn('Test round'), { hover: 'rgba(74, 26, 133, 0.08)', press: 'rgba(74, 26, 133, 0.14)' });
    await pressable(page, btn('The real round'), { rest: 'rgb(42, 11, 79)', hover: 'rgb(58, 29, 91)', press: 'rgb(70, 43, 100)' });
    await pressable(page, page.locator('[data-panel] .fa-row').first(), { rest: 'rgb(255, 255, 255)', hover: 'rgb(241, 237, 245)', press: 'rgb(230, 223, 238)' });
    await page.getByLabel('The judge’s name, as it appears on the panel').fill('Invented');
    await page.getByLabel('The email address of their Calvary account').fill('invented@example.test');
    await pressable(page, btn('Make them a judge'), { rest: 'rgb(91, 35, 160)', hover: 'rgb(103, 51, 166)', press: 'rgb(113, 64, 170)' });
    // the warning colour, in every state
    await page.locator('[data-withdraw-open="T-001"]').click();
    const box = page.locator('[data-withdraw="T-001"]');
    await box.locator('input').fill('invented@example.test');
    await targets(page, '[data-withdraw="T-001"]');
    await box.getByRole('button', { name: 'Next' }).click();
    const warn = box.getByRole('button', { name: 'Withdraw T-001' });
    await expect(warn).toHaveCSS('color', 'rgb(242, 167, 167)');
    await pressable(page, warn, { hover: 'rgba(242, 167, 167, 0.08)', press: 'rgba(242, 167, 167, 0.14)', ring: 'rgb(245, 240, 232)' });
    await expect(warn).toHaveCSS('color', 'rgb(242, 167, 167)');
    // Reduce Motion: the wash, and no movement
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const again = btn('Let me enter again');
    await again.hover();
    await page.mouse.down();
    await expect(again).toHaveCSS('background-color', 'rgba(201, 168, 76, 0.14)');
    await expect(again).toHaveCSS('transform', 'none');
    await page.mouse.move(0, 0);
    await page.mouse.up();
  });

  test(`FTO-4.2 at ${width}: Save, Saving…, Saved, and Save again on the next change; one line, one height; a second press sends nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await noCookieBar(page);
    const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
    expect(await enterDirect(await tokenFor(), IN_WINDOW)).toBe('F2O-001');
    const k = await keeperFor(f);
    await wire(page, { now: IN_WINDOW + 60_000 });
    await page.goto('/admin/fifty-to-one'); await signIn(page, k.uid);
    const row = page.locator('[data-eligibility="F2O-001"]');
    const save = row.locator('button');
    // read in one go: the page above can still be settling
    const line = async () => {
      const [s, ...selects] = await row.evaluate((el) => [el.querySelector('button'), ...el.querySelectorAll('select')].map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.height]; }));
      expect(s[1]).toBe(44);
      expect(selects.length).toBeGreaterThan(0);
      for (const x of selects) expect(x).toEqual(s);
    };
    await expect(save).toHaveText('Save');
    await expect(save).toBeDisabled();
    await line();
    const held = await hold(page, 'fifty-to-one/eligibility');
    await row.getByLabel('Eligibility of F2O-001').selectOption('ineligible');
    await row.getByLabel('Reason for F2O-001').selectOption('other');
    await row.getByLabel('Note for F2O-001').fill('An invented note ');
    await line();
    expect(await fits(page)).toBe(true);
    // two presses in one frame, then a third while it waits
    await save.evaluate((el) => { el.click(); el.click(); });
    await expect(save).toHaveText('Saving…');
    await expect(save).toHaveAttribute('aria-busy', 'true');
    await line();
    await shot(page, `saving-${width}`);
    await save.click();
    await page.waitForTimeout(300);
    expect(held.n()).toBe(1);
    held.release();
    await expect(save).toHaveText('Saved');
    await expect(save).toBeDisabled();
    await expect(save).not.toHaveAttribute('aria-busy', 'true');
    await expect(save).toHaveCSS('opacity', '0.7');
    // still Saved once the list has re-read the row
    await expect(page.locator('[data-entry-row="F2O-001"]')).toContainText('Ineligible — Other, with a note: An invented note');
    await expect(save).toHaveText('Saved');
    expect(held.n()).toBe(1);
    await row.getByLabel('Note for F2O-001').fill('Another invented note');
    await expect(save).toHaveText('Save');
    await expect(save).toBeEnabled();
    // a failure is said beside the button, which can be pressed again
    await page.route('**/api/fifty-to-one/eligibility', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"An invented failure."}' }), { times: 1 });
    await save.click();
    await expect(row.getByRole('alert')).toHaveText('An invented failure.');
    await expect(save).toHaveText('Save');
    await save.click();
    await expect(save).toHaveText('Saved');
    await expect(row.getByRole('alert')).toHaveCount(0);
  });

  test(`FTO-4.2 at ${width}: a held call shows its busy word on each page’s buttons, and a second press sends nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await noCookieBar(page);
    page.on('dialog', (d) => d.accept());
    const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
    expect(await enterNovel(await tokenFor())).toBe('F2O-001');
    expect((await copiesTick()).made).toBe(1);
    // before 5 January, while test mode is still offered
    await wire(page, { now: BEFORE });
    await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
    // press twice in one frame, see the word, press again, let it through
    const press = async (loc, path, word) => {
      const h = await hold(page, path);
      const width0 = (await loc.boundingBox()).width;
      const el = await loc.elementHandle();
      await el.evaluate((e) => { e.click(); e.click(); });
      await expect.poll(() => el.textContent()).toBe(word);
      expect(await el.getAttribute('aria-busy')).toBe('true');
      expect((await el.boundingBox()).width).toBeGreaterThanOrEqual(width0 - 0.5);
      await el.evaluate((e) => e.click());
      await page.waitForTimeout(200);
      expect(h.n(), word).toBe(1);
      h.release();
      await expect.poll(() => el.evaluate((e) => !e.isConnected || !e.hasAttribute('aria-busy'))).toBe(true);
    };
    const btn = (name) => page.getByRole('button', { name, exact: true });
    await expect(page.locator('[data-entry-row="F2O-001"]')).toBeVisible();
    await expect(page.locator('[data-panel]')).toBeVisible();
    await press(btn('Turn test mode on'), 'fifty-to-one/admin', 'Saving…');
    await expect(btn('Turn test mode off')).toHaveAttribute('aria-pressed', 'true');
    await press(btn('Show the access log'), 'fifty-to-one/admin', 'Opening…');
    await press(btn('Hold the deletion'), 'fifty-to-one/admin', 'Holding…');
    await expect(btn('Release the hold')).toBeVisible();
    await press(btn('Test round'), 'fifty-to-one/rounds', 'Opening…');
    await expect(page.locator('[data-judging-admin]')).toHaveAttribute('data-test-round', 'on');
    const k = await tokenFor();
    await page.getByPlaceholder('Her account’s email address').fill(k.email);
    await press(btn('Grant access'), 'fifty-to-one/admin', 'Granting…');
    await expect(page.locator('[data-keeper="granted"]')).toBeVisible();

    // the names keeper
    const kp = await page.context().newPage();
    await kp.setViewportSize({ width, height });
    await wire(kp, { now: BEFORE + 60_000 });
    await kp.goto('/admin/fifty-to-one'); await signIn(kp, k.uid);
    const card = kp.locator('[data-names-check] [data-names-entry="F2O-001"]');
    await expect(card.locator('[data-hit]')).toHaveCount(4);
    await targets(kp, 'main');
    expect(await fits(kp)).toBe(true);
    await pressable(kp, card.getByRole('button', { name: 'Take it out' }).first(), { rest: 'rgb(91, 35, 160)', hover: 'rgb(103, 51, 166)', press: 'rgb(113, 64, 170)' });
    await pressable(kp, card.getByRole('button', { name: 'Read the whole copy' }), { hover: 'rgba(74, 26, 133, 0.08)', press: 'rgba(74, 26, 133, 0.14)' });
    const h = await hold(kp, 'fifty-to-one/names-check');
    const first = card.locator('[data-hit]').first();
    await first.getByRole('button', { name: 'Take it out' }).evaluate((e) => { e.click(); e.click(); });
    await expect(first.locator('button').first()).toHaveText('Taking out…');
    await expect(first.locator('button').first()).toHaveAttribute('aria-busy', 'true');
    await expect(first.getByRole('button', { name: 'Not the writer’s name' })).toBeDisabled();
    await kp.waitForTimeout(200);
    expect(h.n()).toBe(1);
    await shot(kp, `keeper-busy-${width}`);
    h.release();
    await expect(first).toHaveAttribute('data-decision', 'out');
    await targets(kp, '[data-names-check]');
    await card.getByRole('button', { name: 'Read the whole copy' }).click();
    await expect(card.locator('[data-whole-copy]')).toBeVisible();
    await targets(kp, '[data-names-check]');
  });

  test(`FTO-4.2 at ${width}: the entry form’s buttons and the judging room’s`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await noCookieBar(page);
    // the unconfirmed-email card: the link sent again
    const u = await tokenFor({ verified: false });
    await open(page, await wire(page, OPEN), u.uid);
    const link = page.locator('.fto-outline-btn');
    await expect(link).toHaveText('Send the link again');
    await pressable(page, link, { hover: 'rgba(245, 240, 232, 0.08)', press: 'rgba(245, 240, 232, 0.14)', ring: 'rgb(245, 240, 232)' });
    const h = await hold(page, 'auth/send-verification');
    await link.evaluate((e) => { e.click(); e.click(); });
    await expect(link).toHaveText('Sending…');
    await expect(link).toHaveAttribute('aria-busy', 'true');
    h.release();
    await expect(link).toHaveText('Link sent');
    await expect(link).toHaveCSS('opacity', '0.7');
    expect(h.n()).toBe(1);

    // the form
    const w = await tokenFor();
    const fp = await page.context().newPage();
    await fp.setViewportSize({ width, height });
    await open(fp, await wire(fp, OPEN), w.uid);
    await expect(fp.locator('.fto-form')).toBeVisible();
    await targets(fp, '.fto-form');
    await pressable(fp, fp.locator('.fto-link-btn'), { hover: 'rgba(74, 26, 133, 0.08)', press: 'rgba(74, 26, 133, 0.14)' });
    await pressable(fp, fp.locator('.fto-send'), { rest: 'rgb(91, 35, 160)', hover: 'rgb(103, 51, 166)', press: 'rgb(113, 64, 170)' });
    const choose = fp.locator('.fto-file-btn');
    await choose.hover();
    await expect(choose).toHaveCSS('background-color', 'rgba(74, 26, 133, 0.08)');
    await fp.keyboard.press('Shift');
    await fp.locator('#f-manuscript').focus();
    await expect(choose).toHaveCSS('outline', 'rgb(74, 26, 133) solid 2px');
    await fill(fp);
    const s = await hold(fp, 'fifty-to-one/enter');
    await fp.dblclick('.fto-send');
    await expect(fp.locator('.fto-send-busy')).toHaveText('Sending…');
    await expect(fp.locator('.fto-send-busy')).toHaveAttribute('aria-busy', 'true');
    s.release();
    await expect(fp.locator('[data-entry-no]')).toBeVisible();
    expect(s.n()).toBe(1);

    // the room
    await wipe();
    const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
    await seedJudging(10);
    const judge = (await openRound(f))[1];
    const jp = await page.context().newPage();
    await jp.setViewportSize({ width, height });
    jp.on('dialog', (d) => d.accept());
    await wire(jp, { now: R1 + 60_000 });
    await jp.goto('/fifty-to-one/judging'); await signIn(jp, judge.uid);
    const read = jp.locator('[data-pile-item] button').first();
    await expect(read).toBeVisible();
    await targets(jp, '[data-judging]');
    await pressable(jp, read, { rest: 'rgb(91, 35, 160)', hover: 'rgb(103, 51, 166)', press: 'rgb(113, 64, 170)' });
    await read.click();
    const aside = jp.locator('[data-scoring]');
    await expect(aside).toBeVisible();
    await targets(jp, '[data-judging]');
    await pressable(jp, jp.locator('.ftj-back'), { hover: 'rgba(74, 26, 133, 0.08)', press: 'rgba(74, 26, 133, 0.14)' });
    await pressable(jp, aside.locator('.ftj-recog'), { hover: 'rgba(74, 26, 133, 0.08)', press: 'rgba(74, 26, 133, 0.14)' });
    const submit = aside.locator('.ftj-submit');
    if (process.env.FTO_SHOTS) await aside.screenshot({ path: `${process.env.FTO_SHOTS}/room-${width}.png` });
    await expect(submit).toHaveCSS('opacity', '0.45');
    const seven = aside.getByRole('button', { name: '7, seven' });
    await pressable(jp, seven, { rest: 'rgb(255, 255, 255)', hover: 'rgb(241, 237, 245)', press: 'rgb(230, 223, 238)' });
    const save = await hold(jp, 'fifty-to-one/judging');
    await seven.evaluate((e) => { e.click(); });
    await expect(aside.locator('[data-saved]')).toHaveText('Saving…');
    await seven.evaluate((e) => { e.click(); });
    await jp.waitForTimeout(200);
    expect(save.n()).toBe(1);
    save.release();
    await expect(aside.locator('[data-saved]')).toContainText('Saved at');
    await pressable(jp, seven, { rest: 'rgb(91, 35, 160)', hover: 'rgb(103, 51, 166)', press: 'rgb(113, 64, 170)' });
    const send = await hold(jp, 'fifty-to-one/judging');
    await submit.evaluate((e) => { e.click(); e.click(); });
    await expect(submit).toHaveText('Submitting…');
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await jp.waitForTimeout(200);
    expect(send.n()).toBe(1);
    send.release();
    await expect(aside.locator('[data-locked]')).toContainText('Your score of 7 is locked.');
  });
}

test('screenshots for the eye (FTO_SHOTS only)', async ({ page }) => {
  test.skip(!process.env.FTO_SHOTS, 'FTO_SHOTS not set');
  const dir = process.env.FTO_SHOTS;
  for (const width of [1440, 390]) {
    await wipe(); await wipeObjects(); await clearAccounts();
    await page.setViewportSize({ width, height: 900 });
    const u = await tokenFor();
    await open(page, await wire(page, OPEN), u.uid);
    await fill(page);
    await page.locator('[data-section="enter"]').screenshot({ path: `${dir}/form-${width}.png` });
    const [bytes, name, type] = REFUSED.embedded_object;
    await page.setInputFiles('#f-manuscript', { name, mimeType: type, buffer: Buffer.from(bytes) });
    await page.locator('.fto-filebox').scrollIntoViewIfNeeded();
    await page.locator('[data-section="enter"]').screenshot({ path: `${dir}/refused-${width}.png` });
    await page.setInputFiles('#f-manuscript', { name: 'the-long-road.docx', mimeType: DOCX, buffer: Buffer.from(docx()) });
    await page.click('.fto-send');
    await expect(page.locator('[data-entry="sent"]')).toBeVisible();
    await page.locator('[data-section="enter"]').screenshot({ path: `${dir}/sent-${width}.png` });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});
