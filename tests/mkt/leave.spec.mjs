// SHARE-1 — /newsletter/leave in a browser, against a stand-in for the newsletter Worker. Invented codes.
//   LEAVE_SHOTS=<folder> keeps a picture of every state (with MKT_SHOTS=1 for the fonts).
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { LEAVE_COPY as C, LEAVE_URL } from '../../app/lib/newsletter.js';
import { cookies, fence, noOverflow } from './harness.mjs';

const CODE = '0123456789abcdef'.repeat(2), OLD = Buffer.from('r>>>~?@example.test').toString('base64');
const SHOTS = process.env.LEAVE_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let posts, answer, out;

async function open(page, hash, width = 390) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1180 });
  posts = []; answer ??= 200;
  out = await fence(page);
  await page.route(`${LEAVE_URL}**`, async (route) => {
    posts.push({ method: route.request().method(), q: new URL(route.request().url()).searchParams, referer: route.request().headers().referer });
    if (answer === 'abort') return route.abort('failed');
    if (answer === 'wait') { await new Promise((r) => setTimeout(r, 1500)); }
    return route.fulfill({ status: answer === 'wait' ? 200 : answer, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  await page.goto(`/newsletter/leave${hash}`);
  await cookies(page);
}
const at = (page, state) => page.locator(`[data-leave="${state}"]`);
const shot = async (page, name) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(700); await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize().width}.png` }); } };
const box = async (l) => l.boundingBox();
test.beforeEach(() => { answer = 200; });

for (const width of [390, 820]) {
  test(`at ${width}: opening it asks and changes nothing; one press leaves`, async ({ page }) => {
    await open(page, `#t=${CODE}`, width);
    const ask = at(page, 'ask');
    await expect(ask.locator('.g-label')).toHaveText(C.label);
    await expect(ask.getByRole('heading', { name: C.ask })).toBeVisible();
    await expect(ask).toContainText(C.askBody);
    await expect(ask.getByRole('link', { name: C.keep })).toHaveAttribute('href', '/');
    expect(posts).toEqual([]);
    const brand = await box(page.locator('[data-gift-brand]')), label = await box(ask.locator('.g-label'));
    expect(Math.round(label.y - brand.y - brand.height)).toBe(88);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, '1-opened');
    await ask.getByRole('button', { name: C.leave }).click();
    const done = at(page, 'done');
    await expect(done.getByRole('heading', { name: C.done })).toBeFocused();
    await expect(done).toContainText(C.doneBody);
    await expect(done.locator('.g-label')).toHaveText(C.label);
    await expect(done.getByRole('link', { name: C.home })).toHaveAttribute('href', '/');
    expect(posts.map((p) => [p.method, p.q.get('t'), p.referer])).toEqual([['POST', CODE, undefined]]);
    await expect.poll(async () => Math.round((await box(done.locator('[data-gift-ring]'))).y - brand.y - brand.height)).toBe(48);
    await shot(page, '2-done');
  });
  test(`at ${width}: no code, or a code that can't be one: the dead-link words, and nothing asked`, async ({ page }) => {
    await open(page, '', width);
    await expect(at(page, 'dead').getByRole('heading', { name: C.dead })).toBeVisible();
    await expect(at(page, 'dead')).toContainText(C.deadBody);
    await expect(at(page, 'dead').getByRole('link', { name: C.home })).toHaveAttribute('href', '/');
    await expect(page.getByRole('button', { name: C.leave })).toHaveCount(0);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, '3-dead-link');
    await page.evaluate(() => { window.location.hash = 't=nonsense'; });
    await expect(at(page, 'dead')).toBeVisible();
    expect(posts).toEqual([]);
  });
  test(`at ${width}: a failed press says so under the button, and the next one works`, async ({ page }) => {
    answer = 502;
    await open(page, `#t=${CODE}`, width);
    const button = page.getByRole('button', { name: C.leave });
    await button.click();
    const alert = at(page, 'ask').getByRole('alert');
    await expect(alert).toHaveText(C.failed);
    const b = await box(button), a = await box(alert);
    expect(a.y).toBeGreaterThanOrEqual(b.y + b.height);
    await shot(page, '4-failed');
    answer = 'abort';
    await button.click();
    await expect.poll(() => posts.length).toBe(2);
    await expect(alert).toHaveText(C.failed);
    answer = 200;
    await button.click();
    await expect(at(page, 'done')).toBeVisible();
  });
}
test('a code the list doesn’t know: the dead-link words', async ({ page }) => {
  answer = 410;
  await open(page, `#t=${CODE}`);
  await page.getByRole('button', { name: C.leave }).click();
  await expect(at(page, 'dead').getByRole('heading', { name: C.dead })).toBeFocused();
});
test('an older issue’s link needs the same press, and its token arrives whole', async ({ page }) => {
  await open(page, `#token=${encodeURIComponent(OLD)}`);
  expect(posts).toEqual([]);
  await page.getByRole('button', { name: C.leave }).click();
  await expect(at(page, 'done')).toBeVisible();
  expect(OLD).toMatch(/[+/]/);
  expect(posts[0].q.get('token')).toBe(OLD);
});
test('two quick presses ask once, and the page is never indexed', async ({ page }) => {
  answer = 'wait';
  await open(page, `#t=${CODE}`);
  const button = page.getByRole('button', { name: C.leave });
  await button.click(); await expect(button).toHaveAttribute('aria-busy', 'true'); await button.click();
  await expect(at(page, 'done')).toBeVisible();
  expect(posts.length).toBe(1);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  expect(await page.content()).not.toContain(CODE);
});
