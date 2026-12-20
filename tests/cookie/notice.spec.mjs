// COOKIE-1 — AFTER THE COOKIE NOTICE GOES, THE PAGE ANSWERS.
//
// GIFT-5c's harness reported that Decline "froze" a story page at 390 wide. It didn't: under `next dev` the
// Next.js dev overlay (<nextjs-portal>, the badge in the bottom-left corner) sits over the Decline button
// at that width, and Playwright's click waited for ever on a button it could never reach, while the page
// answered every evaluate. The built export has no overlay, and nothing froze there (COOKIE-1's matrix:
// three pages × five widths × Decline and Accept in Chromium, and WebKit at 390).
//
// This suite holds the built page to it, so a real freeze can't arrive unseen. On a story page, the home
// page and /gifts, with Decline and with Accept, at each width, once the notice has gone:
//   · the reader's choice is stored exactly as the notice stores it ('declined' / 'accepted');
//   · a scroll and a tap each answer within 100ms (the page handles the input: see probes());
//   · no task runs longer than 200ms in the next 5 seconds (the largest gap in a 10ms heartbeat, in both
//     engines: a gap counts the timer's own pacing too, so it slightly overstates a task, never understates).
import { test, expect } from '@playwright/test';
import { readdirSync, existsSync } from 'node:fs';

// A story page from this build, whatever the catalogue holds (never a slug pinned to live data).
const STORIES = new URL('../../out/stories/', import.meta.url);
const storySlug = existsSync(STORIES) ? readdirSync(STORIES).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).sort()[0] : null;
const PAGES = { story: storySlug ? `/stories/${storySlug}` : null, home: '/', gifts: '/gifts' };
const WIDTHS = [320, 375, 390, 414, 1280];

/** In the page from its first script: input-to-next-frame times, and a heartbeat's gaps once armed. */
function probes() {
  // An answer is the page handling the input: from the input event's own timestamp to its handler running
  // (a tap's pointerdown, a scroll's wheel; a scroll event, timed from just before the wheel was sent, only
  // if no wheel event arrives). A frozen main thread can't run it; frame timing is left out, because a software-
  // rendered WebKit (this codespace, a GPU-less runner) paints a second or more behind, freeze or not.
  window.__inputs = [];
  window.__sent = null;
  const note = (kind, ms) => { if (!window.__inputs.some((i) => i.kind === kind)) window.__inputs.push({ kind, ms }); };
  addEventListener('wheel', (e) => { if (window.__sent !== null) note('scroll', performance.now() - e.timeStamp); }, { capture: true, passive: true });
  addEventListener('scroll', () => { if (window.__sent !== null) note('scroll', performance.now() - window.__sent); }, { capture: true, passive: true });
  addEventListener('pointerdown', (e) => note('tap', performance.now() - e.timeStamp), { capture: true, passive: true });
  // A heartbeat on 10ms timers: it yields to rendering (a MessageChannel loop starves frames in WebKit),
  // and any task that runs 200ms holds the next beat back by at least that much.
  window.__beat = (ms) => new Promise((done) => {
    let last = performance.now(), worst = 0;
    const end = last + ms;
    const tick = () => {
      const now = performance.now();
      worst = Math.max(worst, now - last);
      last = now;
      if (now < end) setTimeout(tick, 10); else done(Math.round(worst));
    };
    setTimeout(tick, 10);
  });
}

for (const [name, path] of Object.entries(PAGES)) {
  for (const width of WIDTHS) {
    for (const choice of ['Decline', 'Accept']) {
      test(`${name} at ${width}, ${choice}: the choice stored, a scroll and a tap within 100ms, no task over 200ms for 5s`, async ({ page, browserName }) => {
        test.skip(browserName === 'webkit' && width !== 390, 'WebKit at 390 only');
        test.skip(!path, 'this build has no story page');
        await page.route('**/*', (r) => {
          const u = new URL(r.request().url());
          const ok = r.request().method() === 'GET' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname));
          return ok ? r.continue() : r.abort();
        });
        await page.setViewportSize({ width, height: width >= 1000 ? 800 : 844 });
        await page.addInitScript(probes);
        await page.goto(path);
        const notice = page.locator('[data-cookie-notice]');
        await expect(notice).toBeVisible({ timeout: 20000 });
        await page.getByRole('button', { name: new RegExp(`^${choice}$`, 'i') }).click({ timeout: 10000 });
        await expect(notice).toHaveCount(0);
        expect(await page.evaluate(() => localStorage.getItem('cs_cookie_consent'))).toBe(choice === 'Decline' ? 'declined' : 'accepted');
        // Signed out, /gifts opens the site's sign-in over the page; close it, so the page itself is measured.
        // (Over that modal's full-screen backdrop-filter, a GPU-less browser handles a wheel 60–110ms late
        // against 27–29ms without the blur: the renderer, not the page. COOKIE-1's report.)
        if (name === 'gifts') {
          await page.locator('.auth-close').click({ timeout: 10000 });
          await expect(page.locator('.auth-modal')).toHaveCount(0);
        }

        // the next 5 seconds: no task over 200ms (the heartbeat runs while the scroll and the tap land)
        const beat = page.evaluate(() => window.__beat(5000));
        await page.waitForTimeout(300);
        await page.mouse.move(Math.round(width / 2), 300);
        await page.evaluate(() => { window.__sent = performance.now(); });
        await page.mouse.wheel(0, 240);
        await page.waitForTimeout(300);
        // a tap on the page's own edge: nothing there to follow, so the tap is the only thing measured
        await page.mouse.click(2, 420);
        const worst = await beat;
        await page.waitForTimeout(300);   // an answer still waiting on its frame lands
        const inputs = await page.evaluate(() => window.__inputs);
        const scroll = inputs.find((i) => i.kind === 'scroll');
        const tap = inputs.find((i) => i.kind === 'tap');
        expect(scroll, 'the scroll never answered').toBeTruthy();
        expect(tap, 'the tap never answered').toBeTruthy();
        expect(scroll.ms, `scroll answered in ${Math.round(scroll.ms)}ms`).toBeLessThan(100);
        expect(tap.ms, `tap answered in ${Math.round(tap.ms)}ms`).toBeLessThan(100);
        expect(worst, `a task ran ${worst}ms in the 5s after the notice went`).toBeLessThanOrEqual(200);
      });
    }
  }
}
