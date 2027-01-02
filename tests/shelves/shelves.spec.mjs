// SHELF-1 — a shelf has an address. /short?shelf=horror opens on Horror, never on All first; a button puts its
// address in the bar without adding a step to Back; a reload and Back from a story return to the same shelf; an
// address that is no shelf opens All and goes. Invented stories only, on the emulators.
//
//   npm run test:shelves
import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { adminApp, closeApp } from '../series/harness.mjs';

const app = adminApp('shelf-1');
const COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#2a3a5a"/></svg>')}`;
const STORIES = [
  ['fixture-h', 'short', 'Horror', 'A Fixture Fright'], ['fixture-h2', 'short', 'Horror', 'A Second Fixture Fright'],
  ['fixture-r', 'short', 'Romance', 'A Fixture Courtship'], ['fixture-l', 'short', 'Slice of Life', 'A Fixture Afternoon'],
  ['fixture-none', 'short', '', 'A Fixture With No Shelf'],
  ['fixture-o', 'news', 'Op-Ed', 'A Fixture Opinion'], ['fixture-m', 'news', 'Music', 'A Fixture Song'],
  ['fixture-f', 'inspiring', 'Loss & Recovery', 'A Fixture Mending'], ['fixture-e', 'inspiring', 'Essay', 'A Fixture Essay'],
];

test.beforeAll(async () => {
  const at = Date.now() - 60000, cms = {}, bodies = {}, index = {};
  for (const [id, category, subcategory, title] of STORIES) {
    const rec = { title, author: 'Ada Fixture', authorUid: 'shelf1author', category, subcategory, cover: COVER, published: true, publishAt: new Date(at).toISOString(), publishedAtMs: at, date: new Date(at).toDateString() };
    bodies[id] = { content: `<p>An invented page of ${title}.</p>` };
    cms[id] = { ...rec, ...bodies[id] };
    index[id] = { ...rec, readTime: 3, url: `/stories/${id}` };
  }
  await getDatabase(app).ref().set({ cms_stories: cms, story_bodies: bodies, cms_stories_index: index, users: { shelf1author: { displayName: 'Ada Fixture', username: 'adafixture' } } });
});
test.afterAll(() => closeApp(app));

/** Nothing off localhost; and a record of everything the page sends. */
async function fence(page) {
  const seen = { refused: [], sent: [] };
  await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch { /* no storage */ } });
  await page.context().route('**/*', (route) => {
    const r = route.request(), u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname)) { seen.refused.push(u.hostname); return route.abort(); }
    if (r.method() !== 'GET') seen.sent.push(`${u.pathname}${u.search} ${r.postData() || ''}`);
    return route.continue();
  });
  return seen;
}
/** Every frame from the first: which button was drawn pressed, and which stories were drawn. */
const watch = (page) => page.addInitScript(() => {
  const seen = (window.__shelves = { pressed: [], drawn: [] });
  const add = (list, v) => { if (v && !list.includes(v)) list.push(v); };
  const look = () => {
    const row = document.querySelector('[aria-pressed]')?.parentElement;
    if (row && Number(getComputedStyle(row).opacity) > 0.01) add(seen.pressed, row.querySelector('[aria-pressed="true"]')?.textContent);
    for (const h of document.querySelectorAll('a[href^="/stories/"] h3')) add(seen.drawn, h.textContent);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const button = (page, name) => page.getByRole('button', { name, exact: true });
const titles = (page) => page.locator('a[href^="/stories/"] h3');
const address = (page) => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; };
async function on(page, shelf, stories, addr) {
  await expect(titles(page)).toHaveCount(stories.length);
  expect((await titles(page).allTextContents()).sort()).toEqual([...stories].sort());
  await expect(page.locator('[aria-pressed="true"]')).toHaveText([shelf]);
  await expect(button(page, shelf)).toHaveClass(/\bactive\b/);
  await expect.poll(() => address(page)).toBe(addr);
}
const inCat = (category, sub) => STORIES.filter((s) => s[1] === category && (!sub || s[2] === sub)).map((s) => s[3]);

const WALKS = [
  { path: '/short', first: ['Horror', 'horror'], then: ['Slice of Life', 'slice-of-life'], via: '' },
  { path: '/news', first: ['Op-Ed', 'op-ed'], then: ['Music', 'music'], via: 'via=fixture-island&' },
];
for (const { path, first, then, via } of WALKS) {
  const category = path.slice(1);
  test(`${path}: opens on its shelf, presses another, reloads, reads a story and comes back${via ? ', with ?via= in the address' : ''}`, async ({ page }) => {
    const seen = await fence(page);
    await watch(page);
    await page.goto(`${path}?${via}shelf=${first[1]}`);
    await on(page, first[0], inCat(category, first[0]), `${path}?${via}shelf=${first[1]}`);
    const drawn = await page.evaluate(() => window.__shelves);
    expect(drawn.pressed, 'never All first').toEqual([first[0]]);
    expect(drawn.drawn.sort(), 'only its stories').toEqual(inCat(category, first[0]).sort());

    const steps = await page.evaluate(() => history.length);
    await button(page, 'All').click();
    await on(page, 'All', inCat(category), via ? `${path}?${via.slice(0, -1)}` : path);
    await button(page, then[0]).click();
    const there = `${path}?${via}shelf=${then[1]}`;
    await on(page, then[0], inCat(category, then[0]), there);
    expect(await page.evaluate(() => history.length), 'Back does not step through the buttons').toBe(steps);

    await page.reload();
    await on(page, then[0], inCat(category, then[0]), there);

    await titles(page).first().click();
    await page.waitForURL(/\/stories\//);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.goBack();
    await on(page, then[0], inCat(category, then[0]), there);

    expect(seen.sent.filter((s) => new RegExp(`shelf|${first[1]}|${then[1]}`, 'i').test(s)), 'the shelf is sent nowhere').toEqual([]);
    if (via) expect(seen.sent.filter((s) => s.startsWith('/api/arrive'))[0]).toBe('/api/arrive {"via":"fixture-island"}');
    expect(seen.refused.filter((h) => /firebase/.test(h))).toEqual([]);
  });
}

test('/inspiring: & is read as and', async ({ page }) => {
  await fence(page);
  await page.goto('/inspiring?shelf=loss-and-recovery#here');
  await on(page, 'Loss & Recovery', inCat('inspiring', 'Loss & Recovery'), '/inspiring?shelf=loss-and-recovery#here');
});

test('an address that is no shelf, or a shelf with no story, opens All and goes', async ({ page }) => {
  await fence(page);
  for (const [q, left] of [['?shelf=nope', ''], ['?shelf=', ''], ['?shelf=all', ''], ['?shelf=%3Cb%3E%00%20', ''], ['?shelf=mystery', ''], ['?shelf=mystery&via=fixture-island', '?via=fixture-island'], ['?shelf=op-ed#here', '#here']]) {
    await page.goto('about:blank');
    await page.goto(`/short${q}`);
    await on(page, 'All', inCat('short'), `/short${left}`);
    await expect(button(page, 'Mystery')).toHaveCount(0);
  }
});

test('a button still works where the browser refuses to change the address', async ({ page }) => {
  await fence(page);
  // Only the shelf's own change is refused (Safari allows 100 in 30 seconds): Next needs the rest to start.
  await page.addInitScript(() => {
    const real = History.prototype.replaceState;
    History.prototype.replaceState = function (state, t, url) { if (/shelf=/.test(String(url))) throw new DOMException('too many', 'SecurityError'); return real.call(this, state, t, url); };
  });
  await page.goto('/short');
  await expect(titles(page)).toHaveCount(5);
  await button(page, 'Romance').click();
  await expect(titles(page)).toHaveText(['A Fixture Courtship']);
  await expect(page.locator('[aria-pressed="true"]')).toHaveText(['Romance']);
});
