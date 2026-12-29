// QUIZ-3 — WHEN A PAGE BREAKS, THE READER GETS OUR PAGE, NOT NEXT'S. On the built export, because `next dev`
// draws its own overlay over both. The fault is put into the built JavaScript on its way to the browser: one
// phrase the page draws is replaced by an expression that throws. The database is cut off throughout.
//
//   npx next build && npx playwright test -c tests/states/playwright.config.mjs -g "QUIZ-3"
import { test, expect } from '@playwright/test';
import { BROKEN_PAGE_COPY as copy } from '../../app/lib/unavailableCopy.js';

const FAULT = 'quiz3 fixture fault';
// Drawn by /quizzes itself; and by the cookie notice, which the root layout draws round every page.
const FAULTS = {
  page: 'children:"Test your comprehension. Earn Scribbles."',
  root: 'children:"Decline"',
};

async function breakIt(page, phrase) {
  const state = { on: true, hits: 0 };
  await page.route(/firebasedatabase\.app|firebaseio\.com/, (r) => r.abort());
  await page.routeWebSocket(/firebasedatabase\.app|firebaseio\.com/, () => {});
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    let res, js;
    try { res = await route.fetch(); js = await res.text(); } catch { return route.abort().catch(() => {}); }   // the page moved on
    if (!state.on || !js.includes(phrase)) return route.fulfill({ response: res, body: js });
    state.hits++;
    return route.fulfill({ response: res, body: js.replaceAll(phrase, `children:(()=>{throw Error("${FAULT}")})()`) });
  });
  return state;
}

test.use({ serviceWorkers: 'block' });

for (const [where, phrase] of Object.entries(FAULTS)) {
  for (const width of [390, 1024]) {
    test(`QUIZ-3: a fault in the ${where === 'root' ? 'root layout' : 'page'} at ${width} is our page, and Try again reloads it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const said = [];
      page.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
      page.on('pageerror', (e) => said.push(String(e)));
      // The cookie notice is the root's fault; for the page's own it is answered already.
      if (where === 'page') await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch {} });
      const fault = await breakIt(page, phrase);
      await page.goto('/quizzes');
      const ours = page.locator(`[data-broken="${where}"]`);
      await expect(ours.getByRole('heading', { name: copy.title })).toBeVisible();
      expect(fault.hits, 'the fault was in the JavaScript served').toBeGreaterThan(0);
      for (const words of [copy.eyebrow, copy.body]) await expect(ours.getByText(words)).toBeVisible();
      await expect(ours.getByRole('link', { name: copy.home })).toHaveAttribute('href', '/public-library');
      await expect(page.getByText('This page couldn’t load')).toHaveCount(0);
      await expect(page.getByText(/application error|couldn.t load/i)).toHaveCount(0);
      await expect(page.locator('nav.cs-tabbar')).toHaveCount(where === 'root' ? 0 : 1);
      expect(said.some((s) => s.includes(FAULT)), 'the error reaches the console').toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      for (const b of [ours.getByRole('button', { name: copy.retry }), ours.getByRole('link', { name: copy.home })]) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
      if (process.env.QUIZ3_SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${process.env.QUIZ3_SHOTS}/${where}-${width}.png` }); }

      // A new document, not a re-render: only that names a newer build's files.
      fault.on = false;
      await page.evaluate(() => { window.__old = true; });
      await ours.getByRole('button', { name: copy.retry }).click();
      await expect(page.getByText('Test your comprehension. Earn Scribbles.')).toBeVisible();
      expect(await page.evaluate(() => window.__old)).toBeUndefined();
      // A script still on its way when the test ends is not a failure.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  }
}
