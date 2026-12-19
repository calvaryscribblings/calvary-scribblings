// ACCOUNT-1 — /account in a real browser, against the auth and database emulators.
//
//   npm run test:account-page
//
// The address Story Island's reader link opens. Every state is watched for navigation: every
// main-frame navigation must be to /account itself, with no query, signed out, signed in, on a
// failed read, and for a new account. Then the page is measured at 390 and 1024, signed out and signed in: equal side
// insets, nothing wrapping that should not, every tap target at least 44px. Invented readers only,
// never a founder; every request off this machine except the page's fonts is refused.

import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp } from '../series/harness.mjs';
import { ACCOUNT_COPY, ACCOUNT_LINKS } from '../../app/lib/accountPage.js';
import { GIFTS_LAUNCHED } from '../../app/lib/giftsLaunch.js';
import { COMPLETION_COPY } from '../../app/lib/profileCompletion.js';

const app = adminApp('account-1');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));
test.describe.configure({ mode: 'serial' });

const READER = 'account1reader', NEWBIE = 'account1newbie';   // house-shaped uids (app/lib/ids.js)
const NAME = 'Account Reader';

async function reset() {
  await db.ref().set({
    users: { [READER]: { displayName: NAME, username: 'accountreader', handle: 'accountreader', createdAt: Date.UTC(2026, 0, 2) } },
    users_private: { [READER]: { dob: '1990-01-01' } },
    usernames: { accountreader: READER },
  });
}

/** Open /account, counting every main-frame navigation. Signs in as `uid` once the page is up. */
async function open(page, { uid = null, dbDown = false } = {}) {
  const navs = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
  await page.addInitScript(() => localStorage.setItem('cs_cookie_consent', 'accepted'));
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1|fonts\.googleapis\.com|fonts\.gstatic\.com)/, (r) => r.abort());
  if (dbDown) {
    // The database unreachable: its socket is pointed at a closed port and long-polling is refused,
    // so the read meets its deadline. Auth (its own emulator, over HTTP) still answers. (A page-side
    // shim, not routeWebSocket: tests/ci/w17-live-safety.test.mjs keeps that to its own three files.)
    await page.addInitScript(() => {
      const Real = window.WebSocket;
      const Shim = function (url, protocols) {
        return String(url).includes(':9000/') ? new Real('ws://127.0.0.1:9/') : new Real(url, protocols);
      };
      Shim.prototype = Real.prototype;
      for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) Shim[k] = Real[k];
      window.WebSocket = Shim;
    });
    await page.route(/:9000\/\.lp/, (r) => r.abort());
  }
  await page.goto('/account');
  await expect(page.locator('[data-account-heading]')).toHaveText(ACCOUNT_COPY.heading, { timeout: 120000 });
  if (uid) {
    await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
    const tk = await getAuth(app).createCustomToken(uid);
    await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), tk);
  }
  return navs;
}

// Every main-frame navigation is to /account itself, with no query: the page never moves the reader.
// (Not "exactly one event": the dev server's own reload and the router's same-document history entry
// both land on /account again, and neither is the page going anywhere.)
const stayed = async (page, navs) => {
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).pathname).toBe('/account');
  expect(new URL(page.url()).search).toBe('');
  expect(navs.length).toBeGreaterThanOrEqual(1);
  const away = navs.filter((u) => { const x = new URL(u); return x.pathname !== '/account' || x.search !== '' || x.hash !== ''; });
  expect(away, `the main frame moved: ${navs.join(' → ')}`).toEqual([]);
};

test('signed out: "Your account", the site\'s own sign-in opened at once, and no navigation', async ({ page }) => {
  await reset();
  const navs = await open(page);
  await expect(page.locator('[data-account="signed-out"]')).toBeVisible();
  await expect(page.locator('.auth-backdrop')).toBeVisible();
  // Closed, it stays closed until asked for; the button opens it again.
  await page.locator('.auth-close').click();
  await expect(page.locator('.auth-backdrop')).toHaveCount(0);
  await expect(page.locator('[data-account-signin]')).toHaveText(ACCOUNT_COPY.signIn);
  await page.locator('[data-account-signin]').click();
  await expect(page.locator('.auth-backdrop')).toBeVisible();
  await expect(page.locator('[data-account-link]')).toHaveCount(0);
  await stayed(page, navs);
});

test('signed in: the name as /profile shows it, the four ways on, no prices, no navigation', async ({ page }) => {
  await reset();
  // Every name the page ever draws, from the first frame: a stale signed-out read must never flash
  // the fallback before the reader's own name.
  await page.addInitScript(() => {
    window.__names = [];
    new MutationObserver(() => {
      const el = document.querySelector('[data-account-name]');
      const t = el && el.textContent;
      if (t && window.__names.at(-1) !== t) window.__names.push(t);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const navs = await open(page, { uid: READER });
  await expect(page.locator('[data-account="signed-in"]')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => page.evaluate(() => window.__names)).toEqual([NAME]);
  await expect(page.locator('.auth-backdrop')).toHaveCount(0);   // signing in closes the sign-in
  await expect(page.locator('[data-account-heading]')).toHaveText(ACCOUNT_COPY.heading);
  await expect(page.locator('[data-account-name]')).toHaveText(NAME);
  // GIFT-3: the reader here is no founder, so the founders-only Gifts link isn't drawn before gifts launch
  const shown = ACCOUNT_LINKS.filter((l) => !l.founders || GIFTS_LAUNCHED);
  const links = page.locator('[data-account-link]');
  await expect(links).toHaveCount(shown.length);
  for (const [i, l] of shown.entries()) {
    await expect(links.nth(i)).toHaveText(l.label);
    await expect(links.nth(i)).toHaveAttribute('href', l.href);
  }
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/[£$₦€]\s?\d|\/\s?(month|year)|per month|per year/i);
  await stayed(page, navs);
});

test('a new account completes its handle and date of birth first, here as everywhere', async ({ page }) => {
  await reset();
  const navs = await open(page, { uid: NEWBIE });
  await expect(page.getByText(COMPLETION_COPY.title)).toBeVisible({ timeout: 60000 });
  await stayed(page, navs);
});

test('a failed read: the account frame\'s own unavailable state, headed, and no navigation', async ({ page }) => {
  await reset();
  const navs = await open(page, { uid: READER, dbDown: true });
  await expect(page.locator('[data-account="unavailable"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('[data-account-heading]')).toHaveText(ACCOUNT_COPY.heading);
  await expect(page.locator('[data-unavailable]')).toBeVisible();
  await expect(page.locator('[data-unavailable] button')).toBeVisible();   // its Retry
  await expect(page.locator('[data-account-link]')).toHaveCount(0);
  await stayed(page, navs);
});

// ── the measurements ───────────────────────────────────────────────────────────────────────────
async function measure(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const main = document.querySelector('main[data-account]');
    const r = main.getBoundingClientRect();
    const cs = getComputedStyle(main);
    const left = r.left + parseFloat(cs.paddingLeft);
    const right = vw - (r.right - parseFloat(cs.paddingRight));
    const lines = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size;
    };
    const texts = [...document.querySelectorAll('[data-account-heading], [data-account-name], [data-account-link] span, [data-account-signin]')]
      .map((el) => ({ what: el.getAttribute('data-account-link') || el.closest('[data-account-link]')?.getAttribute('data-account-link') || Object.keys(el.dataset)[0], lines: lines(el), clipped: el.scrollWidth > el.clientWidth + 1 }));
    const targets = [...document.querySelectorAll('a[href], button')]
      .filter((el) => { const q = el.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(el).visibility !== 'hidden'; })
      .map((el) => { const q = el.getBoundingClientRect(); return { what: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 28), w: Math.round(q.width * 10) / 10, h: Math.round(q.height * 10) / 10 }; });
    const nav = document.querySelector('nav a[href="/public-library"]').getBoundingClientRect();
    return { vw, left: Math.round(left * 10) / 10, right: Math.round(right * 10) / 10, wordmarkLeft: Math.round(nav.left * 10) / 10, sideways: document.documentElement.scrollWidth > vw, texts, targets };
  });
}

for (const width of [390, 1024]) {
  for (const state of ['signed-out', 'signed-in']) {
    test(`measured at ${width}, ${state}: equal insets, no wrap, every target 44px`, async ({ page }) => {
      await reset();
      await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
      await open(page, { uid: state === 'signed-in' ? READER : null });
      await expect(page.locator(`[data-account="${state}"]`)).toBeVisible({ timeout: 60000 });
      if (state === 'signed-in') await expect(page.locator('[data-account-name]')).toHaveText(NAME);
      if (state === 'signed-out') {
        // The sign-in is the site's own modal; the page beneath it is what is measured.
        await page.locator('.auth-close').click();
        await expect(page.locator('.auth-backdrop')).toHaveCount(0);
      }
      await page.evaluate(() => document.fonts.ready);
      const m = await measure(page);
      console.log(`[ACCOUNT-1 ${width} ${state}] ${JSON.stringify(m)}`);
      await page.screenshot({ path: `test-results/account-1-${width}-${state}.png`, fullPage: false });
      expect(m.sideways, 'the page scrolls sideways').toBe(false);
      expect(Math.abs(m.left - m.right), `insets ${m.left} / ${m.right}`).toBeLessThanOrEqual(1);
      for (const t of m.texts) {
        expect(t.lines, `${t.what} wraps`).toBe(1);
        expect(t.clipped, `${t.what} is clipped`).toBe(false);
      }
      // GIFT-3: the founders-only Gifts link isn't drawn for this reader before gifts launch
      expect(m.texts.length).toBe(state === 'signed-in' ? 2 + ACCOUNT_LINKS.filter((l) => !l.founders || GIFTS_LAUNCHED).length : 2);
      for (const t of m.targets) {
        expect(t.h, `${t.what}: ${t.w}×${t.h}`).toBeGreaterThanOrEqual(44);
        expect(t.w, `${t.what}: ${t.w}×${t.h}`).toBeGreaterThanOrEqual(44);
      }
    });
  }
}
