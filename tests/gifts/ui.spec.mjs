// GIFT-3 — the gift screens in a real browser, on the emulators, with /api/gifts MOCKED here (the
// Functions are proved in tests/gifts/*.emulator.test.mjs; production is never reached). Made-up
// stories only. Every state at 320, 375, 390, 768 and 1280 wide:
//
//   · the story page: the pills in one group (ink gold, ruling 13), wrapping together, no overlap
//   · the sheet: a free gift left, paying, the ready state; its focus, its trap and Escape
//   · /gift: the tag, opened by someone else, opened by you, your own, withdrawn, a bad link, already
//     yours, accepted; the ONE shared preview, with no story title anywhere in the page's markup
//   · /gifts: waiting then ready after paying, slow, the month's free gifts, the sent list, empty
//   · the bell's gift_opened row
//   · nothing overflows at 320 × 568; text contrast at or above 4.5:1 (3:1 at 24px and over)
//
//   npm run test:gifts:ui

import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, FOUNDER_A } from '../series/harness.mjs';

const app = adminApp('gift-3');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const WIDTHS = [320, 375, 390, 768, 1280];
const READER = 'giftuireader';
const SLUG = 'gift3-invented-tale';
const POEM = 'gift3-invented-poem';
const TITLE = 'The Invented Tale';
const DAY = 86400000;
const GIFT_ID = 'AbCdEfGhIjKlMnOpQrStUv';
const TOKEN = `k1.${GIFT_ID}.${'x'.repeat(43)}`;
const LINK = `https://calvaryscribblings.co.uk/gift#${TOKEN}`;
const svg = (fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="${fill}"/></svg>`)}`;
const para = (n) => Array.from({ length: n }, (_, i) => `<p>An invented paragraph ${i + 1}. ${'The tide came in over the stones and went out again. '.repeat(6)}</p>`).join('');

async function seed() {
  const at = Date.now() - 60 * DAY;
  const rec = (title, category) => ({ title, author: 'Ada Fixture', authorUid: 'gift3author', category, subcategory: '', cover: svg('#2a3a5a'), published: true, publishAt: new Date(at).toISOString(), publishedAtMs: at, date: new Date(at).toDateString() });
  await db.ref().set({
    cms_stories: { [SLUG]: { ...rec(TITLE, 'short'), content: para(40) }, [POEM]: { ...rec('An Invented Poem', 'poetry'), content: para(4) } },
    story_bodies: { [SLUG]: { content: para(40) }, [POEM]: { content: para(4) } },
    cms_stories_index: { [SLUG]: { ...rec(TITLE, 'short'), url: `/stories/${SLUG}` }, [POEM]: { ...rec('An Invented Poem', 'poetry'), url: `/stories/${POEM}` } },
    users: { [FOUNDER_A]: { displayName: 'Founder Fixture', username: 'founderfixture', membership: 'platinum', createdAt: at }, [READER]: { displayName: 'Reader Fixture', username: 'readerfixture', createdAt: at } },
    reading_position: { [FOUNDER_A]: { stories: { [SLUG]: { fraction: 0.4, updatedAt: Date.now() - 60000 } } } },
    inbox: { [FOUNDER_A]: { [`gift_opened:${GIFT_ID}`]: { kind: 'gift_opened', subject: { giftId: GIFT_ID, slug: SLUG, title: TITLE }, at: Date.now() - 60000 } } },
  });
}

// ── the fence, the mocked endpoint, signing in ────────────────────────────────────────────────
async function fence(page) {
  const refused = [];
  await page.context().route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return route.continue();
    refused.push(u.hostname);
    return route.abort();
  });
  return refused;
}
/** /api/gifts answered from `answers` by action: a value, or (body) => [status, json]. */
async function mock(page, answers) {
  const calls = [];
  await page.route('**/api/gifts', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    calls.push(body);
    const a = answers[body.action];
    const [status, json] = typeof a === 'function' ? a(body) : [200, a ?? {}];
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  });
  await page.route('**/api/story', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"not_found"}' }));
  return calls;
}
async function signIn(page, uid) {
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(uid));
}
async function decline(page) {
  const b = page.getByRole('button', { name: /^decline$/i });
  try { await b.waitFor({ timeout: 3000 }); await b.click(); } catch { /* no cookie notice */ }
}

// ── the checks every state gets ───────────────────────────────────────────────────────────────
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 0.5);
/**
 * Every visible text in `root` against its ground: the nearest opaque background behind it, or
 * `ground` (a hex) where the background is a gradient or the night (the tag, the pages). → failures.
 */
const contrastFailures = (page, root, ground, skip = null) => page.evaluate(([sel, g, skipSel]) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, gg, b, a = 1] = m[1].split(',').map(Number); return { r, g: gg, b, a }; };
  const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16), a: 1 });
  const lum = ({ r, g: gg, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const groundOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return hex(g);
      const c = parse(cs.backgroundColor);
      if (c && c.a >= 0.95) return c;
    }
    return hex(g);
  };
  const out = [];
  const host = document.querySelector(sel);
  if (!host) return ['no root'];
  for (const el of host.querySelectorAll('*')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own || (skipSel && el.closest(skipSel))) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    if (!fg || fg.a < 0.5) continue;
    const size = parseFloat(cs.fontSize);
    const need = size >= 24 ? 3 : 4.5;
    const got = ratio(fg, groundOf(el));
    if (got < need) out.push(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}" ${got.toFixed(2)} < ${need}`);
  }
  return out;
}, [root, ground, skip]);

async function everyWidth(page, open, check) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await open(width);
    await check(width);
    expect(await noOverflow(page), `overflow at ${width}`).toBe(true);
  }
}

test.beforeEach(async () => { await seed(); });

// ═══ the story page ════════════════════════════════════════════════════════════════════════
test('the story page: Save for offline and Gift this story in one ink-gold group, wrapping together, no overlap', async ({ page }) => {
  const refused = await fence(page);
  await mock(page, { allowance: { month: '2026-12', eligible: true, cap: 5, used: 0, left: 5, tier: 'platinum' } });
  await page.goto(`/stories/${SLUG}`);
  await decline(page);
  await signIn(page, FOUNDER_A);
  const gift = page.locator('[data-gift-pill]');
  await expect(gift).toHaveText('Gift this story');
  await everyWidth(page, async () => {}, async (width) => {
    const group = page.locator('[data-story-pills]');
    const pills = group.locator('button');
    await expect(pills).toHaveCount(2);
    const [a, b] = [await pills.nth(0).boundingBox(), await pills.nth(1).boundingBox()];
    const overlap = !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
    expect(overlap, `pills overlap at ${width}`).toBe(false);
    const back = await page.locator('.back-link').boundingBox();
    const g = await group.boundingBox();
    // the group moves as one: either beside the back link, or wholly on the line under it
    expect(g.y >= back.y + back.height - 1 || Math.abs(g.y - back.y) < back.height, `group placement at ${width}`).toBe(true);
    for (const p of [0, 1]) {
      expect(await pills.nth(p).evaluate((el) => getComputedStyle(el).color)).toBe('rgb(127, 103, 38)');
      expect(await pills.nth(p).evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgba(127, 103, 38, 0.45)');
    }
    expect(await contrastFailures(page, '[data-story-pills]', '#faf7f2')).toEqual([]);
  });
  // a poem can't be gifted: no pill
  await page.goto(`/stories/${POEM}`);
  await expect(page.locator('[data-story-pills]')).toBeVisible();
  await expect(page.locator('[data-gift-pill]')).toHaveCount(0);
  expect(refused.filter((h) => /firebasedatabase|firebaseio/.test(h))).toEqual([]);
});

test('the story page, signed out or not a founder: no Gift pill before launch', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  await page.goto(`/stories/${SLUG}`);
  await decline(page);
  await expect(page.locator('[data-story-pills]')).toBeVisible();
  await expect(page.locator('[data-gift-pill]')).toHaveCount(0);
  await signIn(page, READER);
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-gift-pill]')).toHaveCount(0);
});

// ═══ the sheet ═════════════════════════════════════════════════════════════════════════════
test('the sheet: a free gift left; focus in and trapped, Escape closes and focus returns to the pill; then the ready state', async ({ page }) => {
  await fence(page);
  const calls = await mock(page, {
    allowance: { month: '2026-12', eligible: true, cap: 2, used: 1, left: 1, tier: 'gold' },
    create: { giftId: GIFT_ID, link: LINK, state: 'ready' },
  });
  await page.goto(`/stories/${SLUG}`);
  await decline(page);
  await signIn(page, FOUNDER_A);
  const pill = page.locator('[data-gift-pill]');
  await everyWidth(page, async () => {
    await pill.click();
    await expect(page.locator('[data-gift-send="free"]')).toHaveText('Send it free');
  }, async (width) => {
    const sheet = page.locator('.gs-sheet');
    await expect(sheet.locator('#gs-title')).toHaveText('GIFT THIS STORY');
    await expect(page.locator('[data-gift-left]')).toHaveText('One of your two free gifts left this month.');
    await expect(sheet).toContainText('Send it to someone you have in mind. They can read it in full, for good — no membership needed.');
    await expect(sheet).toContainText('One gift, one reader: whoever accepts it first keeps it.');
    await expect(sheet).toContainText(TITLE);
    await expect(page.locator('[data-gift-count]')).toHaveText('0 / 140');
    await expect(page.locator('[data-gift-close]')).toBeFocused();
    // a phone: a bottom sheet; wide: a centred dialog no wider than 440
    const box = await sheet.boundingBox();
    if (width < 600) expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual((width === 320 ? 568 : 900) - 1);
    else expect(box.width).toBeLessThanOrEqual(440);
    expect(await contrastFailures(page, '.gs-sheet', '#0c0918')).toEqual([]);
    // the trap: Shift+Tab from the first goes to the last; Tab from the last back to the first
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.gs-sheet') !== null)).toBe(true);
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.gs-sheet') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(pill).toBeFocused();
  });
  // the note's counter, then sending
  await page.setViewportSize({ width: 390, height: 844 });
  await pill.click();
  await page.locator('[data-gift-note]').fill('For the train.');
  await expect(page.locator('[data-gift-count]')).toHaveText('14 / 140');
  await page.locator('[data-gift-send="free"]').click();
  const ready = page.locator('[data-gift-ready]');
  await expect(ready).toContainText('GIFT READY');
  await expect(ready.locator('h2')).toHaveText('Your gift is ready.');
  await expect(ready).toContainText(`Send this link to the person you have in mind. Whoever accepts it first keeps ${TITLE}.`);
  await expect(ready.locator('i')).toHaveText(TITLE);
  await expect(page.locator('[data-gift-link]')).toHaveValue(LINK);
  await expect(page.locator('[data-gift-copy]')).toHaveText('Copy');
  await expect(ready).toContainText('We’ll tell you when it’s opened. Your gifts stay on your Gifts page, link and all.');
  expect(await page.locator('[data-gift-page-link]').evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap');
  expect(calls.find((c) => c.action === 'create')).toMatchObject({ slug: SLUG, note: 'For the train.', free: true });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    expect(await noOverflow(page), `ready overflow at ${width}`).toBe(true);
    expect(await contrastFailures(page, '.gs-sheet', '#0c0918')).toEqual([]);
  }
});

test('the sheet: no free gift left — pay by the reader’s currency, and when the free gifts renew', async ({ page }) => {
  await fence(page);
  await mock(page, { allowance: { month: '2026-12', eligible: true, cap: 2, used: 2, left: 0, tier: 'gold' } });
  await page.goto(`/stories/${SLUG}`);
  await decline(page);
  await signIn(page, FOUNDER_A);
  await everyWidth(page, async () => { await page.locator('[data-gift-pill]').click(); }, async () => {
    await expect(page.locator('[data-gift-send="pay"]')).toHaveText(/^Pay (£1|\$1\.49|₦300) and get the link$/);
    await expect(page.locator('[data-gift-renew]')).toHaveText('Your free gifts renew on 1 January.');
    await expect(page.locator('[data-gift-left]')).toHaveCount(0);
    expect(await contrastFailures(page, '.gs-sheet', '#0c0918')).toEqual([]);
    await page.keyboard.press('Escape');
  });
});

// ═══ /gift ═════════════════════════════════════════════════════════════════════════════════
const VIEW = { state: 'ready', slug: SLUG, title: TITLE, author: 'Ada Fixture', from: 'Founder Fixture', note: 'For the train.', opening: 'An invented first line, with nothing of any real story in it.' };

test('/gift: ONE shared preview — "A story for you", the gift card image, and no story title anywhere in the markup', async ({ request }) => {
  const html = await (await request.get('/gift')).text();
  expect(html).toContain('<meta property="og:title" content="A story for you"');
  expect(html).toContain('<meta property="og:description" content="Someone has sent you a story on Calvary Scribblings."');
  expect(html).toContain('/gift-share.png');
  expect(html).not.toContain(TITLE);
  expect(html).not.toContain('Invented');
});

test('/gift: the tag, signed out — the note, how it begins, Accept your gift (which opens the sign-in)', async ({ page }) => {
  await fence(page);
  await mock(page, { view: VIEW });
  await everyWidth(page, async () => { await page.goto(`/gift#${TOKEN}`); await decline(page); }, async () => {
    const tag = page.locator('[data-gift-tag]');
    await expect(tag).toContainText('A STORY FOR YOU');
    await expect(tag.locator('[data-gift-title]')).toHaveText(TITLE);
    await expect(tag).toContainText('by Ada Fixture');
    await expect(tag.locator('[data-gift-from]')).toHaveText('from Founder Fixture');
    await expect(page.locator('[data-gift-note-shown]')).toHaveText('‘For the train.’');
    await expect(page.locator('[data-gift-page]')).toContainText('HOW IT BEGINS');
    await expect(page.locator('[data-gift-accept]')).toHaveText('Accept your gift');
    await expect(page.locator('[data-gift-page]')).toContainText('You’ll need a free Calvary account. Then the story is yours to keep.');
    await expect(page.locator('[data-gift-brand]')).toContainText('CALVARY SCRIBBLINGS');
    expect(await contrastFailures(page, '[data-gift-tag]', '#ece4d3')).toEqual([]);
    expect(await contrastFailures(page, '.gr-body > [data-gift-state]', '#0c0918', '[data-gift-tag]')).toEqual([]);
    expect(await page.locator('[data-gift-tag]').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  });
  await page.locator('[data-gift-accept]').click();
  await expect(page.locator('.auth-backdrop, [role="dialog"]').first()).toBeVisible();
});

test('/gift: a sender gone, and no note: "from a Calvary reader", no note line', async ({ page }) => {
  await fence(page);
  await mock(page, { view: { ...VIEW, from: null, note: '' } });
  await page.goto(`/gift#${TOKEN}`);
  await expect(page.locator('[data-gift-from]')).toHaveText('from a Calvary reader');
  await expect(page.locator('[data-gift-note-shown]')).toHaveCount(0);
});

const STATES = [
  ['opened by someone else', { view: { ...VIEW, state: 'opened' } }, 'opened', 'This gift has already been opened.'],
  ['withdrawn', { view: { state: 'cancelled' } }, 'withdrawn', 'This gift was withdrawn.'],
  ['a bad link', { view: () => [404, { code: 'not_found' }] }, 'bad', 'This gift link doesn’t work. Check that it was copied in full.'],
];
for (const [what, answers, state, words] of STATES) {
  test(`/gift: ${what}`, async ({ page }) => {
    await fence(page);
    await mock(page, answers);
    await everyWidth(page, async () => { await page.goto(`/gift#${TOKEN}`); }, async () => {
      const s = page.locator(`[data-gift-state="${state}"]`);
      await expect(s).toContainText(words);
      await expect(s.locator('[data-gift-home]')).toHaveText('See what else is on the island');
      expect(await contrastFailures(page, '.gr-body', '#0c0918')).toEqual([]);
    });
  });
}

test('/gift: no token at all is a bad link', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  await page.goto('/gift');
  await expect(page.locator('[data-gift-state="bad"]')).toBeVisible();
});

test('/gift, signed in: your own gift ("This is your gift to send." with Copy); accepted; opened by you; already yours', async ({ page }) => {
  await fence(page);
  let viewAs = { ...VIEW, yours: true, openedByYou: false };
  let acceptAnswer = [200, { slug: SLUG, href: `/stories/${SLUG}` }];
  await mock(page, { view: () => [200, viewAs], accept: () => acceptAnswer });
  await page.goto(`/gift#${TOKEN}`);
  await decline(page);
  await signIn(page, FOUNDER_A);
  const yours = page.locator('[data-gift-state="yours"]');
  await expect(yours).toContainText('This is your gift to send.');
  await expect(yours.locator('[data-gift-copy]')).toHaveText('Copy');
  await expect(yours.locator('[data-gift-home]')).toBeVisible();

  // another reader: accept → accepted
  viewAs = { ...VIEW, yours: false, openedByYou: false };
  // (the same URL again doesn't reload: through about:blank, so the page asks afresh each time)
  await page.goto('about:blank');
  await page.goto(`/gift#${TOKEN}`);
  await signIn(page, READER);
  await everyWidth(page, async () => { await page.goto('about:blank'); await page.goto(`/gift#${TOKEN}`); await page.locator('[data-gift-accept]').click(); }, async () => {
    const acc = page.locator('[data-gift-state="accepted"]');
    await expect(acc).toContainText('IT’S YOURS');
    await expect(acc.locator('h1')).toHaveText(`${TITLE} is yours.`);
    await expect(acc.locator('h1 i')).toHaveText(TITLE);
    await expect(acc).toContainText('A gift from Founder Fixture. It stays open for you, whenever you want it.');
    await expect(acc.locator('[data-gift-read]')).toHaveText('Read it now');
    await expect(acc.locator('[data-gift-read]')).toHaveAttribute('href', `/stories/${SLUG}`);
    await expect(acc.locator('[data-gift-home]')).toHaveText('See what else is on the island');
    expect(await contrastFailures(page, '.gr-body', '#0c0918')).toEqual([]);
  });
  // opened by you: straight to the accepted view
  viewAs = { ...VIEW, state: 'opened', yours: false, openedByYou: true };
  await page.goto('about:blank');
  await page.goto(`/gift#${TOKEN}`);
  await expect(page.locator('[data-gift-state="accepted"]')).toBeVisible();
  // already yours by an earlier gift
  viewAs = { ...VIEW, yours: false, openedByYou: false };
  acceptAnswer = [409, { code: 'already_yours' }];
  await page.goto('about:blank');
  await page.goto(`/gift#${TOKEN}`);
  await page.locator('[data-gift-accept]').click();
  const already = page.locator('[data-gift-state="already"]');
  await expect(already).toContainText(`You already have ${TITLE}. This gift stays open for someone else.`);
  await expect(already.locator('i')).toHaveText(TITLE);
});

// ═══ /gifts ════════════════════════════════════════════════════════════════════════════════
const SENT = [
  { giftId: GIFT_ID, slug: SLUG, title: TITLE, kind: 'free', state: 'ready', createdAt: Date.parse('2026-12-19T10:00:00Z'), link: LINK },
  { giftId: 'BbCdEfGhIjKlMnOpQrStUv', slug: SLUG, title: 'Another Invented Tale', kind: 'free', state: 'opened', createdAt: Date.parse('2026-12-18T10:00:00Z'), openedAt: Date.parse('2026-12-19T09:00:00Z') },
  { giftId: 'CbCdEfGhIjKlMnOpQrStUv', slug: SLUG, title: 'A Third Invented Tale', kind: 'paid', state: 'cancelled', createdAt: Date.parse('2026-12-17T10:00:00Z') },
];
test('/gifts: the month’s free gifts, Send a gift from recent reading, the sent list with its states and links', async ({ page }) => {
  await fence(page);
  await mock(page, { allowance: { month: '2026-12', eligible: true, cap: 5, used: 3, left: 2, tier: 'platinum' }, list: { gifts: SENT } });
  await everyWidth(page, async () => { await page.goto('/gifts'); await decline(page); await signIn(page, FOUNDER_A); }, async () => {
    await expect(page.locator('h1')).toHaveText('Your gifts');
    await expect(page.locator('[data-gifts-month]')).toHaveText('Two of your five free gifts left this month. They renew on 1 January.');
    await expect(page.locator('[data-gifts-recent]')).toContainText(TITLE);
    await expect(page.locator(`[data-gifts-gift="${SLUG}"]`)).toHaveText('Gift');
    const rows = page.locator('[data-gifts-sent] .gp-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('19 December · Waiting to be opened');
    await expect(rows.nth(0).locator('[data-gift-copy]')).toBeVisible();
    await expect(rows.nth(1)).toContainText('18 December · Opened 19 December');
    await expect(rows.nth(2)).toContainText('17 December · Withdrawn');
    await expect(rows.nth(1).locator('[data-gift-copy]')).toHaveCount(0);
    expect(await contrastFailures(page, '[data-gifts]', '#0a0a0a')).toEqual([]);
  });
  await page.locator(`[data-gifts-gift="${SLUG}"]`).click();
  await expect(page.locator('.gs-sheet')).toContainText(TITLE);
});

test('/gifts: empty — "You haven’t sent a gift yet."', async ({ page }) => {
  await fence(page);
  await mock(page, { allowance: { month: '2026-12', eligible: false, cap: 0, used: 0, left: 0, tier: null }, list: { gifts: [] } });
  await page.goto('/gifts');
  await decline(page);
  await signIn(page, FOUNDER_A);
  await expect(page.locator('[data-gifts-empty]')).toHaveText('You haven’t sent a gift yet.');
  await expect(page.locator('[data-gifts-month]')).toHaveCount(0);
});

test('/gifts?sent=: "Wrapping your gift…", after 30 seconds the longer line, then the ready block', async ({ page }) => {
  await fence(page);
  let ready = false;
  await mock(page, {
    // GIFT-4: as it really happens, the list doesn't hold the paid gift until its payment has made it
    allowance: { month: '2026-12', eligible: true, cap: 5, used: 0, left: 5, tier: 'platinum' },
    list: () => [200, { gifts: ready ? SENT : SENT.filter((g) => g.giftId !== GIFT_ID) }],
    status: () => [200, ready ? { giftId: GIFT_ID, state: 'ready', link: LINK } : { giftId: GIFT_ID, state: 'waiting' }],
  });
  await page.clock.install();
  await page.goto(`/gifts?sent=${GIFT_ID}`);
  await decline(page);
  await signIn(page, FOUNDER_A);
  await expect(page.locator('[data-gift-wrapping]')).toContainText('Wrapping your gift…');
  await expect(page.locator('[data-gift-slow]')).toHaveCount(0);
  await page.clock.runFor(32_000);
  await expect(page.locator('[data-gift-slow]')).toHaveText('This is taking longer than usual. Your gift will appear here as soon as it’s ready.');
  ready = true;
  await page.clock.runFor(3_000);
  await expect(page.locator('[data-gift-ready]')).toContainText('Your gift is ready.');
  await expect(page.locator('[data-gift-ready] i')).toHaveText(TITLE);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    expect(await noOverflow(page), `overflow at ${width}`).toBe(true);
  }
});

test('/gifts, signed out: the site’s sign-in', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  await page.goto('/gifts');
  await decline(page);
  await expect(page.locator('[data-gifts-signin]')).toBeVisible();
});

// ═══ the bell ══════════════════════════════════════════════════════════════════════════════
test('the bell: ‘Your gift of <i>Title</i> was opened.’, to /gifts', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  await everyWidth(page, async () => { await page.goto('/notifications'); await decline(page); await signIn(page, FOUNDER_A); }, async () => {
    const row = page.locator('[data-bell-row="gift_opened"]').first();
    await expect(row).toContainText(`Your gift of ${TITLE} was opened.`);
    await expect(row.locator('[data-line1] i')).toHaveText(TITLE);
    await expect(row).toHaveAttribute('href', '/gifts');
    await expect(row.locator('[data-tile="gift"]')).toBeVisible();
  });
});

// ═══ screenshots for the eye (GIFT_SHOTS=<dir> only) ════════════════════════════════════════
test('screenshots for the eye (GIFT_SHOTS only)', async ({ page }) => {
  test.skip(!process.env.GIFT_SHOTS, 'GIFT_SHOTS not set');
  const dir = process.env.GIFT_SHOTS;
  await fence(page);
  await mock(page, { view: VIEW, allowance: { month: '2026-12', eligible: true, cap: 2, used: 1, left: 1, tier: 'gold' }, create: { giftId: GIFT_ID, link: LINK, state: 'ready' }, accept: { slug: SLUG, href: `/stories/${SLUG}` } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/gift#${TOKEN}`);
  await decline(page);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/gift-tag-390.png`, fullPage: true });
  await page.goto(`/stories/${SLUG}`);
  await signIn(page, FOUNDER_A);
  await page.locator('[data-gift-pill]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${dir}/story-pills-390.png` });
  await page.locator('[data-gift-pill]').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/sheet-390.png` });
  await page.locator('[data-gift-send="free"]').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/ready-390.png` });
  await page.goto('about:blank');
  await page.goto(`/gift#${TOKEN}`);
  await signIn(page, READER);
  await page.locator('[data-gift-accept]').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/accepted-390.png` });
});
