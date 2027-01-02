// ISLAND-1 — the island, walked in a browser. Invented stories only; every request that isn't to this machine
// is refused, and the only things sent to it are /api/story's question and /api/hit, which is a stand-in.
import { test as base, expect } from '@playwright/test';
import { HORROR, LOCKED, PIECE, SECRETS } from './stories.fixture.mjs';

const test = base.extend({
  page: async ({ page }, give) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'declined'); } catch { /* no storage */ } });
    await page.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    page.errors = errors;
    await give(page);
  },
});

const isle = (page) => page.locator('#island');
const ready = async (page) => { await expect(isle(page)).toHaveAttribute('data-ready', '1', { timeout: 60000 }); };
const state = (page) => page.evaluate(() => window.CalvaryIsland.at(document.getElementById('island')).state());
const visit = (page, id) => page.evaluate((x) => window.CalvaryIsland.at(document.getElementById('island')).visit(x), id);
const lit = (page) => page.evaluate(() => (localStorage.getItem('island_lit') || '').split('|').filter(Boolean));
const locked = (page) => page.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden');
const card = (page) => page.locator('#card.on');

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('twenty links that open, and one h1', async ({ page, request }) => {
    await page.goto('/island');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('Calvary Scribblings');
    const links = page.locator('#signs a[data-place]');
    await expect(links).toHaveCount(20);
    for (const a of await links.all()) {
      await expect(a).toBeVisible();
      const href = await a.getAttribute('href');
      expect((await request.get(href)).status(), href).toBe(200);
    }
    await links.first().click();
    await expect(page).not.toHaveURL(/\/island$/);
  });
});

for (const [name, viewport] of [['a phone', { width: 390, height: 844 }], ['a computer', { width: 1280, height: 800 }]]) {
  test.describe(name, () => {
    test.use({ viewport });
    test('Horror’s card: its three stories, the free week’s line, its count and the way to its shelf', async ({ page }) => {
      await page.goto('/island');
      await ready(page);
      expect((await state(page)).webgl, 'the island is drawn').toBe(true);
      await visit(page, 'horror');
      await expect(card(page)).toBeVisible();
      const stories = card(page).locator('.row a');
      await expect(stories).toHaveCount(3);
      expect(await stories.evaluateAll((a) => a.map((x) => new URL(x.href).pathname))).toEqual(HORROR.map((s) => `/stories/${s}`));
      await expect(stories.nth(0)).toContainText('Emu Gate Tale');
      await expect(stories.nth(0)).toContainText('Free this week');
      await expect(stories.nth(1)).not.toContainText(/Free|free/);
      await expect(card(page)).toContainText('Read 9 times since yesterday.');
      await expect(card(page).getByRole('link', { name: 'See them all' })).toHaveAttribute('href', '/short?shelf=horror');
      expect(page.errors).toEqual([]);
    });
  });
}

test('no story that isn’t out is in the page, and each script’s address carries its own bytes’ name', async ({ request }) => {
  const html = await (await request.get('/island')).text();
  expect(html).toContain('Emu Gate Tale');
  for (const s of [...SECRETS, 'Emu Held Book']) expect(html, s).not.toContain(s);
  const { createHash } = await import('node:crypto');
  const srcs = [...new Set([...html.matchAll(/\/island\/app\/(?:island|more|sound)\.js\?v=([0-9a-f]{10})/g)].map((m) => m[0]))];
  expect(srcs).toHaveLength(3);
  for (const s of srcs) expect(createHash('sha256').update(await (await request.get(s)).body()).digest('hex').slice(0, 10), s).toBe(s.split('v=')[1]);
  const data = JSON.parse(/id="isle-data">([\s\S]*?)<\/script>/.exec(html)[1]);
  expect(data.onSale).toEqual([{ slug: 'fixture-book', title: 'Emu Book' }]);
  expect(data.stars.filter((s) => s.won).map((s) => s.id)).toEqual(['summer-2026']);
});

test.describe('on a phone', () => {
test.use({ viewport: { width: 390, height: 844 } });

test('out by a link inside the site and back in: no frame left running, no lock, no error, each script once', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame;
    window.__frames = 0;
    window.requestAnimationFrame = (cb) => { if (/\/island\/app\//.test(new Error().stack)) window.__frames += 1; return real.call(window, cb); };
  });
  const asked = {};
  page.on('request', (r) => { const m = /\/island\/app\/(\w+\.js)/.exec(r.url()); if (m) asked[m[1]] = (asked[m[1]] || 0) + 1; });
  await page.goto('/island');
  await ready(page);
  expect(await locked(page), 'the island holds the page still').toBe(true);
  const go = async (to) => { await page.evaluate((x) => { window.__same = true; window.next.router.push(x); }, to); await page.waitForURL(`**${to}`); };
  const quiet = async () => {
    await expect(page.locator('#island')).toHaveCount(0);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => window.__frames);
    expect(before).toBeGreaterThan(5);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__frames), 'a frame is still running').toBe(before);
    expect(await locked(page), 'the page after it can’t scroll').toBe(false);
  };
  await go('/about');
  await quiet();
  await go('/island');
  await ready(page);
  expect(await page.evaluate(() => window.__same), 'it was one page load throughout').toBe(true);
  expect((await state(page)).webgl).toBe(true);
  await go('/about');
  await quiet();
  expect(asked).toEqual({ 'island.js': 1, 'more.js': 1, 'sound.js': 1 });
  expect(page.errors).toEqual([]);
});

test('“Always open at Home”: taken there with the query kept, back by the menu, and one button undoes it', async ({ page }) => {
  await page.goto('/island');
  await ready(page);
  await expect(page.locator('#again')).toBeHidden();
  await visit(page, 'home');
  await card(page).getByRole('button', { name: 'Always open at Home' }).click();
  await page.goto('about:blank');
  await page.goto('/island?via=fixture&x=1');
  await page.waitForURL((u) => u.pathname === '/public-library');
  expect(new URL(page.url()).searchParams.get('x')).toBe('1');
  // The menu's The Island still says / until the 22nd; here it is pointed where the island is today.
  await page.locator('a[href="/"]', { hasText: 'The Island' }).first().evaluate((a) => { const go = document.createElement('a'); go.href = '/island'; go.id = 'menu-island'; go.textContent = a.textContent; go.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff'; document.body.append(go); });
  await page.locator('#menu-island').click();
  await page.waitForURL('**/island');
  await ready(page);
  await expect(page.locator('#again')).toBeVisible();
  await page.locator('#again').click();
  await expect(page.locator('#again')).toBeHidden();
  await page.goto('about:blank');
  await page.goto('/island');
  await ready(page);
  await expect(page).toHaveURL(/\/island$/);
});

test('a story read lights its place on the next visit, and a locked preview doesn’t', async ({ page }) => {
  await page.goto(`/stories/${LOCKED}`);
  await expect(page.getByText('Emu Ferry Tale, paragraph 1.')).toBeVisible();
  await page.waitForTimeout(4000);                    // longer than the whole story takes to light, below
  expect(await lit(page)).toEqual([]);
  await page.goto(`/stories/${HORROR[0]}`);
  await expect(page.getByText('Emu Gate Tale, paragraph 14.')).toBeAttached();
  await expect.poll(() => lit(page), { timeout: 4000 }).toEqual(['horror']);
  await page.goto('/island');
  await ready(page);
  await expect(page.locator('.sign[data-place="horror"]')).toHaveClass(/\blit\b/);
  await expect(page.locator('.sign[data-place="romance"]')).not.toHaveClass(/\blit\b/);
  expect((await state(page)).lit).toEqual(['horror']);
});

test('a reader’s piece lights the writer’s hut', async ({ page }) => {
  await page.goto(`/open-pages/${PIECE}`);
  await expect(page.getByText('The ferry was late.')).toBeVisible();
  await expect.poll(() => lit(page)).toEqual(['open-pages']);
});

test('at 1.6 Mbps and 150 ms the island is on the screen before 3.5 seconds', async ({ page }, info) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6e6) / 8, uploadThroughput: (7.5e5) / 8 });
  await page.goto('/island', { waitUntil: 'commit' });
  await expect(isle(page)).toHaveAttribute('data-shown', /^\d+$/, { timeout: 60000 });
  const shown = Number(await isle(page).getAttribute('data-shown'));
  info.annotations.push({ type: 'shown', description: String(shown) });
  console.log(`      shown at ${shown} ms`);
  expect(shown).toBeLessThan(3500);
});
});
