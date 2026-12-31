// POSTS-1, ruling 109 — each screen that sends a post to be checked says who checks it, straight above its button:
// the Open Pages publish panel, the Open Pages edit page, and a Readers' Note and a reply to one. Whole, at least 13px
// and 4.5:1 as drawn, and on screen with its button at 320, 390 and 820. Invented readers, pieces and series only.
//
//   npm run test:posts:ui        (POSTS1_LOG=1 prints what it measured; POSTS1_SHOTS=<dir> takes pictures)
import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { adminApp, closeApp, ids, seed, fence, signIn, READER } from '../series-notes/ui/fixture.mjs';
import { settle, contrasts } from '../quiz/pixels.mjs';

const PIECE = (last) => `Claude, an AI made by Anthropic, checks your piece before it goes live. It’s sent the piece, never your name or account. By ${last}, you agree to that.`;
const NOTE = 'Claude, an AI made by Anthropic, checks your note before it goes live. It’s sent the note, never your name or account. By posting, you agree to that.';
const SIZES = [[320, 568], [390, 844], [820, 1180]];
const SLUG = 'posts1-series', POST = 'posts1-piece';
const SHOTS = process.env.POSTS1_SHOTS;
let app;

test.beforeAll(async () => {
  app = adminApp('posts-1');
  await seed(app, SLUG, { reader: 'member' });
  await getDatabase(app).ref(`open_pages/${POST}`).set({ title: 'The Fixture Harbour', body: 'An invented piece, for this test only.', genre: 'General', authorUid: READER, authorName: 'Fixture Reader', status: 'live', createdAt: Date.now() - 86400000 });
});
test.afterAll(async () => { if (app) await closeApp(app); });

/** `root` holds the line and the button; the reader brings the button into view, and the line must come with it. */
async function look(page, name, { root, button, words }) {
  await settle(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    const btn = page.locator(root).getByRole('button', { name: button, exact: true });
    await btn.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const m = await btn.evaluate((b, text) => {
      const line = [...document.querySelectorAll('p')].find((e) => e.textContent === text); if (!line) return null;
      const g = document.createRange(); g.selectNodeContents(line); const rs = [...g.getClientRects()]; const c = b.getBoundingClientRect(); const l = line.getBoundingClientRect();
      const clear = (e, r) => [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2]].every(([x, y]) => { const hit = document.elementFromPoint(x, y); return r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth && !!hit && (hit === e || e.contains(hit)); });
      const between = [...document.querySelectorAll('p, button, input, textarea, h2')].filter((e) => { const r = e.getBoundingClientRect(); return e !== line && e !== b && r.height > 0 && r.top >= l.bottom - 1 && r.bottom <= c.top + 1 && r.right > l.left && r.left < l.right; }).length;
      return { line: rs.length > 0 && rs.every((r) => clear(line, r)), button: clear(b, c), above: l.bottom <= c.top + 1, gap: Math.round(c.top - l.bottom), between, size: parseFloat(getComputedStyle(line).fontSize), face: getComputedStyle(line).fontFamily.split(',')[0].replace(/["']/g, ''), sideways: document.scrollingElement.scrollWidth > innerWidth };
    }, words);
    const at = `${name} at ${width}`;
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^a-z]+/g, '-')}-${width}.png` });
    if (process.env.POSTS1_LOG) console.log(`LOOK ${at}: ${JSON.stringify(m)}`);
    expect.soft(m, `${at}: the line is there`).toBeTruthy();
    if (!m) continue;
    expect.soft([m.line, m.button, m.above, m.between, m.sideways], `${at}: line on screen, button on screen, line above it, nothing between, sideways`).toEqual([true, true, true, 0, false]);
    expect.soft(m.gap, `${at}: straight above`).toBeLessThanOrEqual(24);
    expect.soft(m.size, `${at}: size`).toBeGreaterThanOrEqual(13);
    expect.soft(m.face).toBe('Cormorant Garamond');
    const [, c] = (await contrasts(page, root)).find(([t]) => words.startsWith(t)) || [null, 0];
    if (process.env.POSTS1_LOG) console.log(`CONTRAST ${at}: ${c}`);
    expect.soft(c, `${at}: contrast`).toBeGreaterThanOrEqual(4.5);
  }
}
async function go(page, path) {
  await fence(page, app);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await signIn(page, app);
}

test('the publish panel', async ({ page }) => {
  await go(page, '/open-pages/new');
  await page.getByPlaceholder(/title/i).first().fill('A fixture piece');
  await page.locator('textarea').last().fill('A few invented words.');
  await page.getByRole('button', { name: 'Publish', exact: true }).first().click();
  await look(page, 'the publish panel', { root: '[data-publish-panel]', button: 'Publish', words: PIECE('publishing') });
});

test('the edit page', async ({ page }) => {
  await go(page, `/open-pages/edit/${POST}`);
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled({ timeout: 90000 });
  await look(page, 'the edit page', { root: 'form', button: 'Save changes', words: PIECE('saving') });
});

test('a note, and a reply', async ({ page }) => {
  await go(page, `/series/${SLUG}/notes?i=${ids(SLUG).i2}`);
  await page.locator('[data-composer-bar]').click({ timeout: 90000 });
  const sheet = page.locator('[data-composer]');
  await sheet.locator('[data-choice="ELSE"]').click();
  await sheet.getByRole('textbox').fill('An invented note.');
  await look(page, 'a note', { root: '[data-composer] [role="dialog"]', button: 'Post', words: NOTE });
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  const card = page.locator('.sn-card').filter({ hasText: 'Staying would have meant' }).first();
  await card.getByRole('button', { name: 'Reply', exact: true }).click();
  await card.getByRole('textbox', { name: 'Reply' }).fill('An invented reply.');
  await card.evaluate((e) => e.setAttribute('data-reply-card', ''));
  await look(page, 'a reply', { root: '[data-reply-card]', button: 'Post', words: NOTE });
});
