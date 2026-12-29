// MKT-1 part 3 — Share on the story page, in a real browser: where it sits, and what it does with a
// share sheet, without one, and when the copy fails. The invented story only.
import { test, expect } from '@playwright/test';
import { CATEGORIES, SUBCATEGORIES } from '../../app/lib/taxonomy.js';
import { SLUG, TITLE, cookies, db, fence, noOverflow, reader, reset, signIn, FOUNDER_A } from './harness.mjs';

const LINK = `https://calvaryscribblings.co.uk/stories/${SLUG}?via=share`;
const body = (access) => ({ access, content: '<p>An invented paragraph, in full.</p>'.repeat(12), preview: '<p>An invented opening.</p>' });
async function open(page, { width = 390, access = 'full' } = {}) {
  await page.setViewportSize({ width, height: 844 });
  await fence(page);
  await page.route('**/api/story', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body(access)) }));
  await page.goto(`/stories/${SLUG}`); await cookies(page);
  await expect(page.locator('.story-pills')).toBeVisible();
}
/** Stand in for the device: its share sheet, and its clipboard. */
const device = (page, { sheet = null, clipboard = 'ok' }) => page.addInitScript(([s, c]) => {
  window.__shared = []; window.__copied = [];
  Object.defineProperty(navigator, 'share', { configurable: true, value: s ? async (d) => { window.__shared.push(d); if (s !== 'ok') throw new DOMException('x', s); } : undefined });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { if (c !== 'ok') throw new Error('refused'); window.__copied.push(t); } } });
}, [sheet, clipboard]);
const seen = (page) => page.evaluate(() => ({ shared: window.__shared, copied: window.__copied }));
const share = (page, variant) => page.locator(`[data-share="${variant}"] button`);

for (const width of [360, 390, 820, 1280]) {
  test(`at ${width}: one Share in the row, in its place, and one at the foot`, async ({ page }) => {
    await reset(); await reader(FOUNDER_A);
    await open(page, { width });
    await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gift-pill]')).toBeVisible();
    const phone = width < 600;
    await expect(share(page, 'icon')).toHaveCount(1);
    await expect(share(page, 'icon')).toHaveText('');
    await expect(page.getByRole('button', { name: 'Share this story' })).toHaveCount(2);
    // the closing plays, and Share arrives with the footer
    await page.locator('.last-page').scrollIntoViewIfNeeded();
    await expect(page.locator('main.story-closed')).toHaveCount(1);
    await expect(page.locator('.story-share-end')).toHaveCSS('opacity', '1');
    await expect(page.locator('.story-footer')).toHaveCSS('opacity', '1');
    const m = await page.evaluate((v) => {
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, cy: r.y + r.height / 2, cx: r.x + r.width / 2 }; };
      const b = document.querySelector(`[data-share="${v}"] button`), hit = getComputedStyle(b, '::before');
      const pills = [...document.querySelectorAll('.story-pills .sp-pill')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, w: r.width, r: r.right }; });
      return { row: box('.back-link-row'), back: box('.back-link'), share: box(`[data-share="${v}"] button`), end: box('[data-share="end"] button'), main: box('.story-footer'), pills, hit: [parseFloat(hit.width), parseFloat(hit.height)] };
    }, 'icon');
    test.info().annotations.push({ type: 'measured', description: JSON.stringify({ width, row: m.row.w, pills: m.pills.map((p) => Math.round(p.w * 10) / 10) }) });
    console.log(`[measured] ${width}: row ${m.row.w}px, pills ${m.pills.map((p) => p.w.toFixed(1)).join(' + ')}`);
    expect(m.share.h).toBeCloseTo(36, 0); expect(m.share.w).toBeCloseTo(36, 0);
    expect(Math.min(...m.hit)).toBeGreaterThanOrEqual(44);
    if (phone) {
      expect(Math.abs(m.share.r - m.row.r)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(m.share.cy - m.back.cy)).toBeLessThanOrEqual(1);
      expect(m.pills[0].y).toBeGreaterThanOrEqual(m.share.b);        // Save and Gift keep the line below
    } else {
      expect(m.pills.at(-1).r).toBeCloseTo(m.share.r, 0);            // it ends the group
      expect(new Set(m.pills.map((p) => Math.round(p.y))).size).toBe(1);
    }
    expect(m.end.y).toBeGreaterThanOrEqual(m.main.b);
    expect(Math.abs(m.end.cx - m.main.cx)).toBeLessThanOrEqual(0.5);
    expect(await noOverflow(page)).toBe(true);
  });
}

test('with a share sheet: the title and the link go to it, and nothing is copied; closing it says nothing', async ({ page }) => {
  await reset(); await device(page, { sheet: 'AbortError' });
  await open(page);
  await share(page, 'icon').click();
  await expect.poll(() => seen(page)).toEqual({ shared: [{ title: TITLE, url: LINK }], copied: [] });
  await expect(page.locator('[data-share-note]')).toHaveCount(0);
});

test('without one: the link is copied, and it says so for 1.6 seconds; nothing in the row moves', async ({ page }) => {
  await reset(); await device(page, {});
  await open(page, { width: 820 });
  const row = () => page.locator('.back-link-row').evaluate((e) => [e.offsetHeight, e.querySelector('[data-share="icon"]').offsetWidth]);
  const before = await row();
  await share(page, 'icon').click();
  const note = page.locator('[data-share-note]');
  await expect(note).toHaveText('Link copied.');
  const at = Date.now();
  expect(await row()).toEqual(before);
  await expect(note).toHaveCount(0, { timeout: 3000 });
  expect(Date.now() - at).toBeLessThan(2200);
  expect(await seen(page)).toEqual({ shared: [], copied: [LINK] });
});

test('a share sheet that breaks falls back to copying; a copy that fails says so, on a 360 phone, inside the page', async ({ page }) => {
  await reset(); await device(page, { sheet: 'NotAllowedError', clipboard: 'refused' });
  await open(page, { width: 360 });
  await share(page, 'icon').click();
  const note = page.locator('[data-share-note]');
  await expect(note).toHaveText('Couldn’t copy the link.');
  const at = await page.evaluate(() => Object.fromEntries(['[data-share-note]', '[data-share="icon"] button', 'main'].map((q, i) => { const r = document.querySelector(q).getBoundingClientRect(); return [['note', 'icon', 'cream'][i], { l: r.left, r: r.right, t: r.top, b: r.bottom }]; })));
  expect(at.note.l).toBeGreaterThanOrEqual(0); expect(at.note.r).toBeLessThanOrEqual(360);
  expect(at.note.b).toBeLessThanOrEqual(at.icon.t);          // clear of the Gift pill
  expect(at.note.t).toBeGreaterThanOrEqual(at.cream.t);      // and on the cream
  expect(await noOverflow(page)).toBe(true);
});

test('locked: Share stays at the top, and goes from the foot', async ({ page }) => {
  await reset();
  await open(page, { access: 'preview' });
  await expect(share(page, 'icon')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-share="end"]')).toHaveCount(0);
});

test('the link’s own words: canonical, description and card', async ({ page }) => {
  await reset();
  await open(page);
  const at = (q, a = 'content') => page.locator(q).first().getAttribute(a);
  expect(await at('link[rel=canonical]', 'href')).toBe(`https://calvaryscribblings.co.uk/stories/${SLUG}`);
  expect(await at('meta[property="og:description"]')).toBe('‘The tide keeps what the town forgets.’ By Ada Fixture.');
  expect(await at('meta[name="twitter:description"]')).toBe('‘The tide keeps what the town forgets.’ By Ada Fixture.');
  expect(await at('meta[name=description]')).toMatch(/^‘The tide keeps what the town forgets.’ .* by Ada Fixture on Calvary Scribblings\.$/);
  // nothing here but the invented stories reset() seeds
  expect(Object.keys((await db.ref('cms_stories').get()).val())).toEqual([SLUG, `${SLUG}-elsewhere`, `${SLUG}-pictured`]);
});

for (const width of [820, 1280]) {
  test(`at ${width}: every category and subcategory keeps the row to one line; with Book Reader the group moves as one`, async ({ page }) => {
    await reset(); await reader(FOUNDER_A);
    await open(page, { width }); await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gift-pill]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const names = CATEGORIES.flatMap(({ value, label }) => [label, ...(SUBCATEGORIES[value] || []).map((x) => `${label} · ${x}`)]);
    expect(names.length).toBeGreaterThan(40);
    const two = await page.evaluate((all) => {
      const back = document.querySelector('.back-link'), group = document.querySelector('.story-pills');
      return all.filter((n) => {
        back.textContent = `← ${n}`;
        const b = back.getBoundingClientRect(), g = group.getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(back);
        return g.top >= b.bottom || g.height > 37 || new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      });
    }, names);
    expect(two).toEqual([]);
    // A Book Reader story forwards to /reader at once, so its button is added here to measure the row.
    await page.evaluate(() => {
      const a = document.createElement('a'); a.className = 'sp-pill';
      a.innerHTML = '<svg width="16" height="16"></svg>Read in Book Reader';
      document.querySelector('.story-pills').prepend(a);
    });
    const tops = await page.locator('.story-pills .sp-pill').evaluateAll((e) => e.map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.length).toBe(4);
    expect(new Set(tops).size).toBe(1);
  });
}

test('on a phone the writer’s line starts where the story does, and the quiz card’s heading isn’t squeezed', async ({ page }) => {
  await reset();
  await db.ref(`cms_stories/${SLUG}`).update({ hasQuiz: true, quizMeta: { mcqCount: 10 } });
  await open(page, { width: 390 });
  const x = (q) => page.locator(q).first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left; });
  expect(Math.abs(await x('.story-footer') - await x('#story-content'))).toBeLessThanOrEqual(1);
  for (const width of [360, 390, 599, 600, 820]) {
    await page.setViewportSize({ width, height: 844 });
    const h = await page.locator('.qz-head').evaluate((e) => {
      const lines = (n) => { const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size; };
      const [, label, title, pill] = [...e.querySelectorAll(':scope > span')];
      const box = (n) => n.getBoundingClientRect();
      return { lines: [label, title, pill].map(lines), under: box(title).top >= box(label).bottom - 1, together: Math.abs((box(title).top + box(title).bottom) / 2 - (box(pill).top + box(pill).bottom) / 2) < 3 };
    });
    expect(h, `at ${width}`).toEqual({ lines: [1, 1, 1], under: width < 600, together: true });
  }
});

test('the cookie notice’s Learn more goes to the privacy page', async ({ page }) => {
  await reset(); await fence(page);
  await page.goto('/about');
  await expect(page.locator('[data-cookie-notice] a')).toHaveAttribute('href', '/privacy');
});
