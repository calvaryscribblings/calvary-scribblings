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
  // COOKIE-1: under `next dev` the Next.js dev overlay (<nextjs-portal>, the badge in the bottom-left
  // corner) sits over the cookie notice's Decline button at phone widths, and a click on it waits for
  // ever. The built site has no overlay; the harness hides it before any page loads.
  await page.addInitScript(() => {
    const hide = () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal { display: none !important; }'; (document.head || document.documentElement).appendChild(st); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hide); else hide();
  });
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
    // GIFT-5c: an answer may be a promise (held until it settles), 'abort' (a network failure) or [status, json]
    const r = typeof a === 'function' ? await a(body) : [200, a ?? {}];
    if (r === 'abort') return route.abort('failed');
    const [status, json] = r;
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
  try { await b.waitFor({ timeout: 3000 }); } catch { return; /* no cookie notice */ }
  // COOKIE-1: a notice that is there but can't be clicked is a failure, said in 10s, never a silent hang
  await b.click({ timeout: 10000 });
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
    const pills = group.locator('button').filter({ visible: true });
    await expect(pills).toHaveCount(width < 600 ? 2 : 3);   // MKT-1: Share ends the row from 600px
    const [a, b] = [await pills.nth(0).boundingBox(), await pills.nth(1).boundingBox()];
    const overlap = !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
    expect(overlap, `pills overlap at ${width}`).toBe(false);
    const back = await page.locator('.back-link').boundingBox();
    const g = await group.boundingBox();
    // the group moves as one: either beside the back link, or wholly on the line under it
    expect(g.y >= back.y + back.height - 1 || Math.abs(g.y - back.y) < back.height, `group placement at ${width}`).toBe(true);
    for (const p of [0, 1]) {
      expect(await pills.nth(p).evaluate((el) => getComputedStyle(el).color)).toBe('rgb(111, 90, 33)');   // GIFT-5c, ruling 41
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

// GIFT-6: launched (25 Dec 2026). The pill shows signed out and to any reader. The unlaunched path (no
// pill for a non-founder) is built into the page as GIFTS_LAUNCHED, so it is proved where the switch can
// be given explicitly: canUseGifts(uid, false) in tests/ci/gifts.test.mjs.
test('the story page, signed out or not a founder: the Gift pill shows, now that gifts have launched', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  await page.goto(`/stories/${SLUG}`);
  await decline(page);
  await expect(page.locator('[data-story-pills]')).toBeVisible();
  await expect(page.locator('[data-gift-pill]')).toHaveCount(1);
  await signIn(page, READER);
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-gift-pill]')).toHaveCount(1);
  await expect(page.locator('[data-gift-pill]')).toBeVisible();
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
  await expect(ready).toContainText('We’ll tell you when it’s opened. It stays on your Gifts page, link and all.');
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
      // GIFT-5c: a spent gift's tag is faded artwork under a stamp (aria-hidden); the sentence says it
      expect(await contrastFailures(page, '.gr-body', '#0c0918', '[data-gift-tag]')).toEqual([]);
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
    await expect(page.locator('[data-gifts-month]')).toHaveText('Two of your five free gifts left this month.');
    await expect(page.locator('[data-gifts-renew]')).toHaveText('They renew on 1 January.');
    await expect(page.locator('[data-gifts-recent]')).toContainText(TITLE);
    await expect(page.locator(`[data-gifts-gift="${SLUG}"]`)).toHaveText('Gift');
    const rows = page.locator('[data-gifts-sent] .gp-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator('.gp-status')).toHaveText(/19 December\s*·\s*Waiting to be opened/);
    await expect(rows.nth(0).locator('[data-gift-copy]')).toBeVisible();
    await expect(rows.nth(1).locator('.gp-status')).toHaveText(/18 December\s*·\s*Opened 19 December/);
    await expect(rows.nth(2).locator('.gp-status')).toHaveText(/17 December\s*·\s*Withdrawn/);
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

// ═══ GIFT-5c — the premium finish (Claude's v2 mock, approved 19 Dec 2026, rulings 38, 40–44) ═══════════
const FAIL_WORDS = {
  offline: 'You’re offline, so nothing was sent. Your note is kept: send it again when you’re back.',
  unavailable: 'Something went wrong on our side and nothing was sent. Try again in a moment.',
  limiter_unavailable: 'Something went wrong on our side and nothing was sent. Try again in a moment.',
  rate_limited: 'That’s a lot of gifts in a short time. Try again in a minute.',
  none_left: 'That was your last free gift this month. You can still send this one for £1.',
  no_free_gifts: 'There’s no free gift on your account this month. You can still send this one for £1.',
  not_giftable: 'This story can’t be gifted any more.',
  signed_out: 'You’ve been signed out. Sign in to send your gift: your note is kept.',
  note: 'That note can’t be sent. Keep it to 140 characters of plain text.',
  not_yet: 'Gifts aren’t open yet.',
  not_configured: 'Paid gifts aren’t open yet.',
  provider: 'We couldn’t reach the payment page. Nothing was charged. Try again.',
  no_email: 'Paying in naira needs an email address on your account. Add one in Settings, then come back.',
  currency: 'That currency can’t be used here. Choose pounds, dollars or naira on the Book Store page.',
};
const SENTINEL = 'SERVER-OWN-WORDS-MUST-NOT-SHOW';
const STATUS = { unavailable: 502, limiter_unavailable: 503, rate_limited: 429, none_left: 409, no_free_gifts: 403, not_giftable: 409, signed_out: 401, note: 400, not_yet: 403, not_configured: 409, provider: 502, no_email: 400, currency: 400 };
const held = () => { let release; const p = new Promise((r) => { release = r; }); return { p, release }; };
const FREE_ONE = { month: '2026-12', eligible: true, cap: 2, used: 1, left: 1, tier: 'gold' };
const NONE_LEFT = { month: '2026-12', eligible: true, cap: 2, used: 2, left: 0, tier: 'gold' };
const blend = (fg, bg, a) => fg.map((c, i) => Math.round(c * a + bg[i] * (1 - a)));
const ratioOf = (a, b) => {
  const L = (rgb) => { const [r, g, bb] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
};
const rgbOf = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); const v = m[1].split(',').map(Number); return { rgb: v.slice(0, 3), a: v.length > 3 ? v[3] : 1 }; };
/** Every button and link in `root` is at least 44px tall (inline links in running text excepted). */
const smallTargets = (page, root) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} a, ${sel} input[readonly]`)]
  .filter((el) => el.offsetParent !== null && !el.closest('.g-notice') && !el.classList.contains('g-inline') && !el.classList.contains('sp-pill') && !el.classList.contains('gp-cap'))
  .map((el) => ({ t: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24), h: el.getBoundingClientRect().height }))
  .filter((x) => x.h < 43.5), root);
/** No running animation moves anything: under Reduce Motion every animation is opacity only. */
const movingAnimations = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.g-root, [data-gift-page], .gs-back, .sp-pill, [data-gift-tag]')).filter((a) => a.effect?.getKeyframes?.().some((k) => (k.transform && k.transform !== 'none') || k.translate || k.rotate || k.strokeDashoffset !== undefined)).map((a) => a.animationName || a.id || 'anim'));

test.describe('GIFT-5c', () => {
  // Consent is set before the page loads (quicker than the notice). GIFT-5c's note here said Decline froze
  // the story page at 390: COOKIE-1 found it never did. The dev overlay covered the button and the click
  // waited for ever; fence() now hides the overlay, and the test below holds Decline to it.
  test.beforeEach(async ({ context }) => { await context.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch { /* none */ } }); });
  test('the story page: capsules, one icon family, sentence case, on one line at 375, its own line on a phone, beside the back link on a computer', async ({ page }) => {
    await fence(page);
    await mock(page, { allowance: FREE_ONE });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    const save = page.locator('[data-save-pill]');
    const gift = page.locator('[data-gift-pill]');
    await expect(gift).toHaveText('Gift this story');
    await expect(save).toHaveText('Save for offline');
    for (const pill of [save, gift]) {
      const st = await pill.evaluate((el) => { const c = getComputedStyle(el); return { h: el.getBoundingClientRect().height, fs: c.fontSize, fw: c.fontWeight, ff: c.fontFamily, color: c.color, br: c.borderRadius, tt: c.textTransform, icon: el.querySelector('svg')?.getAttribute('width') }; });
      expect(st).toMatchObject({ h: 36, fs: '15px', fw: '600', color: 'rgb(111, 90, 33)', tt: 'none', icon: '16' });
      expect(st.ff).toMatch(/Cormorant Garamond/);
      expect(parseFloat(st.br)).toBeGreaterThan(17);
      expect(await pill.innerText()).not.toMatch(/[📖⤓✓✦]/u);
      // a 44px hit area: 4px above and below the capsule still lands on it
      const b = await pill.boundingBox();
      for (const y of [b.y - 3.5, b.y + b.height + 3.5]) expect(await page.evaluate(([x, yy]) => !!document.elementFromPoint(x, yy)?.closest('.sp-pill'), [b.x + b.width / 2, y])).toBe(true);
    }
    for (const [w, h] of [[375, 812], [390, 844], [1280, 900]]) {
      await page.setViewportSize({ width: w, height: h });
      const [s, g, back] = [await save.boundingBox(), await gift.boundingBox(), await page.locator('.back-link').boundingBox()];
      expect(Math.abs(s.y - g.y), `one line at ${w}`).toBeLessThan(1);
      if (w < 600) expect(s.y, `own line under the back link at ${w}`).toBeGreaterThanOrEqual(back.y + back.height);
      else expect(Math.abs((s.y + s.height / 2) - (back.y + back.height / 2)), `beside the back link at ${w}`).toBeLessThan(12);
      expect(g.x - (s.x + s.width), `8px apart at ${w}`).toBeCloseTo(8, 0);
      expect(await noOverflow(page)).toBe(true);
    }
    // contrast at rest, hovered and pressed, and the focus ring
    const cream = [250, 247, 242];
    const ink = [111, 90, 33];
    expect(ratioOf(ink, cream)).toBeGreaterThanOrEqual(4.5);
    await gift.hover();
    await page.waitForTimeout(250);   // past the 120ms transition
    const hov = rgbOf(await gift.evaluate((el) => getComputedStyle(el).backgroundColor));
    expect(hov.a).toBeCloseTo(0.08, 2);
    expect(ratioOf(ink, blend(hov.rgb, cream, hov.a))).toBeGreaterThanOrEqual(4.5);
    await page.mouse.down();
    await page.waitForTimeout(250);
    const prs = rgbOf(await gift.evaluate((el) => getComputedStyle(el).backgroundColor));
    expect(prs.a).toBeCloseTo(0.14, 2);
    expect(ratioOf(ink, blend(prs.rgb, cream, prs.a))).toBeGreaterThanOrEqual(4.5);
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await expect(page.locator('.gs-sheet')).toHaveCount(0);
    await gift.focus();
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    expect(await gift.evaluate((el) => { const c = getComputedStyle(el); return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset]; })).toEqual(['solid', '2px', 'rgb(111, 90, 33)', '2px']);
    // no connection: dashed, wifi-off, aria-disabled
    await page.context().setOffline(true);
    await expect(save).toHaveText('Needs a connection');
    expect(await save.evaluate((el) => [getComputedStyle(el).borderTopStyle, el.getAttribute('aria-disabled')])).toEqual(['dashed', 'true']);
    await page.context().setOffline(false);
  });

  test('the sheet loading: a skeleton button and line, never a price before the allowance is known; a failed allowance says so, with Try again and no paying', async ({ page }) => {
    await fence(page);
    const gate = held();
    let fail = false;
    await mock(page, { allowance: async () => { if (fail) return [500, { error: SENTINEL, code: 'unavailable' }]; await gate.p; return [200, FREE_ONE]; } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    await page.locator('[data-gift-pill]').click();
    const action = page.locator('[data-gift-action]');
    await expect(action).toHaveAttribute('data-gift-action', 'loading');
    await expect(page.locator('[data-gift-skeleton]')).toHaveCount(1);
    await expect(page.locator('.gs-sheet')).not.toContainText('Pay');
    const hLoading = (await action.boundingBox()).height;
    gate.release();
    await expect(page.locator('[data-gift-send="free"]')).toHaveText('Send it free');
    expect(Math.abs((await action.boundingBox()).height - hLoading), 'the action block keeps its height').toBeLessThan(1);
    await page.locator('[data-gift-close]').click();
    await expect(page.locator('.gs-sheet')).toHaveCount(0);
    fail = true;
    await page.locator('[data-gift-pill]').click();
    await expect(page.locator('[data-gift-allowance-failed]')).toHaveText('We couldn’t check your free gifts.');
    await expect(page.locator('[data-gift-send]')).toHaveCount(0);
    await expect(page.locator('.gs-sheet')).not.toContainText(SENTINEL);
    fail = false;
    await page.locator('[data-gift-retry]').click();
    await expect(page.locator('[data-gift-send="free"]')).toBeVisible();
    expect(await smallTargets(page, '.gs-sheet')).toEqual([]);
  });

  test('every failure in its own words, never the server’s or the browser’s; none_left and no_free_gifts turn to paying; signed_out signs in and keeps the note', async ({ page }) => {
    await fence(page);
    let createAnswer = null;
    let checkoutAnswer = null;
    let allowance = FREE_ONE;
    await mock(page, { allowance: () => [200, allowance], create: () => createAnswer, checkout: () => checkoutAnswer });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    const open = async () => {
      if (await page.locator('.gs-sheet').count()) await page.locator('[data-gift-close]').click();
      await expect(page.locator('.gs-sheet')).toHaveCount(0);
      await page.locator('[data-gift-pill]').click();
      await expect(page.locator('[data-gift-send]')).toBeVisible();
    };
    for (const code of ['offline', 'unavailable', 'limiter_unavailable', 'rate_limited', 'not_giftable', 'note', 'not_yet']) {
      allowance = FREE_ONE;
      createAnswer = code === 'offline' ? 'abort' : [STATUS[code], { error: SENTINEL, code }];
      await open();
      await page.locator('[data-gift-note]').fill('For the train.');
      await page.locator('[data-gift-send]').click();
      const n = page.locator('[data-gift-error]');
      await expect(n).toHaveText(FAIL_WORDS[code]);
      await expect(n).toHaveAttribute('role', 'alert');
      await expect(page.locator('.gs-sheet')).not.toContainText(SENTINEL);
      await expect(page.locator('.gs-sheet')).not.toContainText(/Failed to fetch|NetworkError/);
      await expect(page.locator('[data-gift-note]')).toHaveValue('For the train.');
      expect(await contrastFailures(page, '.gs-sheet', '#0c0918')).toEqual([]);
    }
    // a 5xx with no JSON at all
    createAnswer = [500, null];
    await open();
    await page.locator('[data-gift-send]').click();
    await expect(page.locator('[data-gift-error]')).toHaveText(FAIL_WORDS.unavailable);
    // the free gift's two refusals offer paying instead, at the reader's price
    for (const code of ['none_left', 'no_free_gifts']) {
      createAnswer = [STATUS[code], { error: SENTINEL, code }];
      await open();
      await page.locator('[data-gift-send]').click();
      await expect(page.locator('[data-gift-error]')).toHaveText(FAIL_WORDS[code]);
      await expect(page.locator('[data-gift-send]')).toHaveText('Pay £1 and get the link');
      await expect(page.locator('[data-gift-send]')).toHaveAttribute('data-gift-send', 'pay');
    }
    // paying's refusals
    allowance = NONE_LEFT;
    for (const code of ['not_configured', 'provider', 'no_email', 'currency']) {
      checkoutAnswer = [STATUS[code], { error: SENTINEL, code }];
      await open();
      await page.locator('[data-gift-send="pay"]').click();
      await expect(page.locator('[data-gift-error]')).toHaveText(FAIL_WORDS[code]);
      await expect(page.locator('.gs-sheet')).not.toContainText(SENTINEL);
    }
    await expect(page.locator('[data-gift-error] a')).toHaveAttribute('href', '/bookstore');
    checkoutAnswer = [400, { code: 'no_email' }];
    await open();
    await page.locator('[data-gift-send="pay"]').click();
    await expect(page.locator('[data-gift-error] a')).toHaveAttribute('href', '/settings');
    // signed out: Sign in, inside the sheet, and the note survives
    allowance = FREE_ONE;
    createAnswer = [401, { error: SENTINEL, code: 'signed_out' }];
    await open();
    await page.locator('[data-gift-note]').fill('Kept through the sign-in.');
    await page.locator('[data-gift-send]').click();
    await expect(page.locator('[data-gift-error]')).toHaveText(FAIL_WORDS.signed_out);
    await page.locator('[data-gift-signin]').click();
    await expect(page.locator('.auth-modal')).toBeVisible();
    await page.locator('.auth-close').click();
    await expect(page.locator('[data-gift-note]')).toHaveValue('Kept through the sign-in.');
  });

  test('sending: busy and still focused, the note read-only, and Escape still closes the sheet', async ({ page }) => {
    await fence(page);
    const gate = held();
    await mock(page, { allowance: FREE_ONE, create: async () => { await gate.p; return [200, { giftId: GIFT_ID, link: LINK, state: 'ready' }]; } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    await page.locator('[data-gift-pill]').click();
    const send = page.locator('[data-gift-send="free"]');
    await send.click();
    await expect(send).toHaveText('Sending…');
    await expect(send).toHaveAttribute('aria-busy', 'true');
    expect(await send.evaluate((el) => el.hasAttribute('disabled'))).toBe(false);
    await expect(send).toBeFocused();
    await expect(page.locator('[data-gift-note]')).toHaveAttribute('readonly', '');
    await page.keyboard.press('Escape');
    await expect(page.locator('.gs-sheet')).toHaveCount(0);
    gate.release();
  });

  test('ready: centred, the heading focused; Share the link only where navigator.share exists, sharing the link alone; Copy, announced; a failed Copy says so and selects the link', async ({ browser }) => {
    for (const share of [true, false]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: test.info().project.use.baseURL, serviceWorkers: 'block' });
      const page = await context.newPage();
      await page.addInitScript(([withShare]) => {
        try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch { /* none */ }
        window.__shared = [];
        if (withShare) navigator.share = (d) => { window.__shared.push(d); return Promise.resolve(); };
        else { try { delete Navigator.prototype.share; } catch { /* none */ } }
        navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
      }, [share]);
      await fence(page);
      await mock(page, { allowance: FREE_ONE, create: { giftId: GIFT_ID, link: LINK, state: 'ready', allowance: { ...FREE_ONE, used: 2, left: 0 } } });
      await page.goto(`/stories/${SLUG}`);
        await signIn(page, FOUNDER_A);
      await page.locator('[data-gift-pill]').click();
      await page.locator('[data-gift-send="free"]').click();
      const ready = page.locator('[data-gift-ready]');
      await expect(ready.locator('h2')).toHaveText('Your gift is ready.');
      await expect(ready.locator('h2')).toBeFocused();
      expect(await ready.evaluate((el) => getComputedStyle(el).textAlign)).toBe('center');
      await expect(page.locator('[data-gift-left-after]')).toHaveText('Zero of your two free gifts left this month.');
      if (share) {
        await expect(page.locator('[data-gift-share]')).toHaveText('Share the link');
        await page.locator('[data-gift-share]').click();
        expect(await page.evaluate(() => window.__shared)).toEqual([{ url: LINK }]);
      } else {
        await expect(page.locator('[data-gift-share]')).toHaveCount(0);
      }
      // a failed copy
      await page.locator('[data-gift-copy]').click();
      await expect(page.locator('[data-gift-copy-failed]')).toHaveText('Couldn’t copy. Select the link and copy it yourself.');
      expect(await page.locator('[data-gift-link]').evaluate((el) => [document.activeElement === el, el.selectionStart, el.selectionEnd, el.value.length])).toEqual([true, 0, LINK.length, LINK.length]);
      expect(await smallTargets(page, '.gs-sheet')).toEqual([]);
      await context.close();
    }
  });

  test('Copy: "Copied" with a tick for 1.6s, announced politely', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await fence(page);
    await mock(page, { allowance: FREE_ONE, create: { giftId: GIFT_ID, link: LINK, state: 'ready' } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    await page.locator('[data-gift-pill]').click();
    await page.locator('[data-gift-send="free"]').click();
    await page.locator('[data-gift-copy]').click();
    await expect(page.locator('[data-gift-copy]')).toHaveText('Copied');
    await expect(page.locator('[data-gift-copy] svg')).toHaveCount(1);
    await expect(page.locator('[data-gift-copied-announce]')).toHaveText('Link copied.');
    await expect(page.locator('[data-gift-copied-announce]')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('[data-gift-copy]')).toHaveText('Copy', { timeout: 3000 });
  });

  test('/gift: loading is the tag’s outline, pulsing, busy; a bad link (404) and a gift that couldn’t load (offline, 5xx, 429) are different', async ({ page }) => {
    await fence(page);
    const gate = held();
    let answer = null;
    await mock(page, { view: async () => { if (answer === 'hold') { await gate.p; return [200, VIEW]; } return answer; } });
    await page.setViewportSize({ width: 390, height: 844 });
    answer = 'hold';
    await page.goto(`/gift#${TOKEN}`);
    const loading = page.locator('[data-gift-state="loading"]');
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    await expect(loading.locator('[data-gift-tag="outline"]')).toBeVisible();
    expect(await loading.locator('[data-gift-tag="outline"]').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
    await expect(loading.locator('.g-skel')).toHaveCount(3);
    gate.release();
    await expect(page.locator('[data-gift-accept]')).toHaveText('Accept your gift');
    await expect(page.locator('[data-gift-brand]')).toBeVisible();
    const brand = await page.locator('[data-gift-brand]').boundingBox();
    expect(Math.abs(brand.x + brand.width / 2 - 195)).toBeLessThan(1);
    expect(brand.height).toBeGreaterThanOrEqual(44);
    for (const [what, a, state, words] of [
      ['404', [404, { code: 'not_found', error: SENTINEL }], 'bad', 'This gift link doesn’t work. Check that it was copied in full.'],
      ['500', [500, { code: 'unavailable', error: SENTINEL }], 'failed', 'We couldn’t open your gift just now.'],
      ['429', [429, { code: 'rate_limited', error: SENTINEL }], 'failed', 'We couldn’t open your gift just now.'],
      ['offline', 'abort', 'failed', 'We couldn’t open your gift just now.'],
    ]) {
      answer = a;
      await page.goto('about:blank');
      await page.goto(`/gift#${TOKEN}`);
      const s = page.locator(`[data-gift-state="${state}"]`);
      await expect(s, what).toContainText(words);
      await expect(s.locator('[data-gift-tag="outline"]')).toHaveCount(1);
      await expect(page.locator('[data-gift-page]')).not.toContainText(SENTINEL);
      if (state === 'failed') {
        await expect(s).toContainText('Nothing is lost. Check your connection, then try again.');
        answer = [200, VIEW];
        await s.locator('[data-gift-retry]').click();
        await expect(page.locator('[data-gift-accept]')).toBeVisible();
      } else {
        await expect(s.locator('[data-gift-home]')).toHaveClass(/g-btn2/);
      }
      expect(await contrastFailures(page, '.gr-body', '#0c0918', '[data-gift-tag]')).toEqual([]);
    }
  });

  test('/gift: the stamps (opened, withdrawn, already yours), aria-hidden, the sentence saying it', async ({ page }) => {
    await fence(page);
    let viewAs = { ...VIEW, state: 'opened' };
    let acceptAnswer = [409, { code: 'already_yours' }];
    await mock(page, { view: () => [200, viewAs], accept: () => acceptAnswer });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/gift#${TOKEN}`);
    const stampOf = async (state, stamp) => {
      const s = page.locator(`[data-gift-state="${state}"]`);
      const st = s.locator('[data-gift-stamp]');
      await expect(st).toHaveText(stamp);
      await expect(st).toHaveAttribute('aria-hidden', 'true');
      expect(await st.evaluate((el) => { const c = getComputedStyle(el); return [c.fontFamily.includes('Cinzel'), c.fontWeight, c.fontSize, c.color, c.borderTopStyle, c.borderTopWidth, c.borderTopLeftRadius]; }))
        .toEqual([true, '600', '15px', 'rgb(122, 31, 43)', 'double', expect.stringMatching(/^2(\.5)?px$/), '6px']);   // 2.5px, snapped to whole device pixels at scale 1
      expect(await s.locator('.gt-faded').evaluate((el) => getComputedStyle(el).opacity)).toBe('0.38');
      await expect(s.locator('.gt-bow')).toHaveCount(0);
      await expect(s.locator('[data-gift-home]')).toHaveClass(/g-btn2/);
      return s;
    };
    const opened = await stampOf('opened', 'OPENED');
    await expect(opened).toContainText('This gift has already been opened.');
    await expect(opened).toContainText('Each gift opens once, for the first reader who accepts it.');
    viewAs = { state: 'cancelled' };
    await page.goto('about:blank'); await page.goto(`/gift#${TOKEN}`);
    await expect(await stampOf('withdrawn', 'WITHDRAWN')).toContainText('This gift was withdrawn.');
    viewAs = { ...VIEW, yours: false, openedByYou: false };
    await page.goto('about:blank'); await page.goto(`/gift#${TOKEN}`);
    await signIn(page, READER);
    await page.locator('[data-gift-accept]').click();
    const already = await stampOf('already', 'ALREADY YOURS');
    await expect(already).toContainText(`You already have ${TITLE}. This gift stays open for someone else.`);
    await expect(already.locator('[data-gift-read]')).toHaveText('Read it now');
    await expect(already.locator('[data-gift-read]')).toHaveClass(/g-btn/);
  });

  test('/gift accepting, accepted, an accept that fails; the tag arrives, and under Reduce Motion nothing moves', async ({ page }) => {
    await fence(page);
    const gate = held();
    let acceptAnswer = null;
    await mock(page, { view: { ...VIEW, yours: false, openedByYou: false }, accept: async () => { if (acceptAnswer === 'hold') { await gate.p; return [200, { slug: SLUG, href: `/stories/${SLUG}` }]; } return acceptAnswer; } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/gift#${TOKEN}`);
    await signIn(page, READER);
    await expect(page.locator('[data-gift-tag="tag"]')).toHaveAttribute('data-arrive', 'true');
    // an accept that fails for a reason but the four known: the tag stays, and it says so
    acceptAnswer = [500, { code: 'unavailable', error: SENTINEL }];
    await page.locator('[data-gift-accept]').click();
    await expect(page.locator('[data-gift-accept-failed]')).toHaveText('We couldn’t accept it just now. Your gift is safe: try again.');
    await expect(page.locator('[data-gift-tag="tag"]')).toBeVisible();
    await expect(page.locator('[data-gift-page]')).not.toContainText(SENTINEL);
    acceptAnswer = 'hold';
    await page.locator('[data-gift-accept]').click();
    await expect(page.locator('[data-gift-accept]')).toHaveText('Opening your gift…');
    await expect(page.locator('[data-gift-accept]')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('[data-gift-tag="tag"]')).toBeVisible();
    gate.release();
    const acc = page.locator('[data-gift-state="accepted"]');
    await expect(acc.locator('h1')).toHaveText(`${TITLE} is yours.`);
    expect(await acc.locator('h1 span').evaluate((el) => [el.textContent, getComputedStyle(el).whiteSpace])).toEqual(['is yours.', 'nowrap']);
    await expect(acc.locator('[data-gift-ring]')).toHaveCSS('width', '72px');
    await expect(acc.locator('[data-gift-in-library]')).toHaveText('It’s in My Library too, under Gifted to you.');
    await expect(acc.locator('[data-gift-read]')).toHaveText('Read it now');
    expect(await smallTargets(page, '.gr-body')).toEqual([]);
    for (const w of [320]) {
      await page.setViewportSize({ width: w, height: 568 });
      expect(await noOverflow(page)).toBe(true);
    }
    // Reduce Motion: the tag arrives with a fade, nothing turns or draws
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('about:blank');
    await page.goto(`/gift#${TOKEN}`);
    await expect(page.locator('[data-gift-tag="tag"]')).toBeVisible();
    expect(await movingAnimations(page)).toEqual([]);
  });

  test('the sheet under Reduce Motion: it fades, nothing rises; the ready glyph does not draw', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fence(page);
    await mock(page, { allowance: FREE_ONE, create: { giftId: GIFT_ID, link: LINK, state: 'ready' } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    await page.locator('[data-gift-pill]').click();
    expect(await movingAnimations(page)).toEqual([]);
    await page.locator('[data-gift-send="free"]').click();
    await expect(page.locator('[data-gift-ready]')).toBeVisible();
    expect(await movingAnimations(page)).toEqual([]);
  });

  test('/gifts: loading in the page’s real shape; members’ pips; rows with covers and status dots; a failed list never claims "nothing sent"', async ({ page }) => {
    await fence(page);
    const gate = held();
    let listAnswer = 'hold';
    await mock(page, {
      allowance: async () => { await gate.p; return [200, { month: '2026-12', eligible: true, cap: 5, used: 3, left: 2, tier: 'platinum' }]; },
      list: async () => { if (listAnswer === 'hold') { await gate.p; return [200, { gifts: SENT.map((g) => ({ ...g, author: 'Ada Fixture', cover: svg('#2a3a5a') })) }]; } return listAnswer; },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/gifts');
    await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gifts-skeleton="month"]')).toBeVisible();
    await expect(page.locator('[data-gifts-skeleton="month"] .g-skel')).toHaveCount(7);   // the line, five pips, the renewal
    await expect(page.locator('[data-gifts-sent] .gp-row')).toHaveCount(1);
    gate.release();
    await expect(page.locator('[data-gifts-pips] [data-pip]')).toHaveCount(5);
    await expect(page.locator('[data-gifts-pips] [data-pip="left"]')).toHaveCount(2);
    expect(await page.locator('[data-gifts-pips] [data-pip="used"]').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('0.3');
    await expect(page.locator('[data-gifts-renew]')).toHaveText('They renew on 1 January.');
    const rows = page.locator('[data-gifts-sent] .gp-row');
    await expect(rows).toHaveCount(3);
    expect(await rows.first().locator('.gp-cover').evaluate((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height])).toEqual([40, 60]);
    const dots = await rows.locator('.gp-dot').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(dots).toEqual(['rgb(201, 168, 76)', 'rgb(156, 192, 164)', 'rgb(109, 103, 95)']);
    await expect(rows.first().locator('[data-gift-copy]')).toBeVisible();
    await expect(page.locator(`[data-gifts-gift="${SLUG}"]`)).toHaveText('Gift');
    expect(await contrastFailures(page, '[data-gifts]', '#0d0d0d')).toEqual([]);
    expect((await smallTargets(page, '[data-gifts]'))).toEqual([]);
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await noOverflow(page)).toBe(true);
    // a list that failed says so, with Try again, and never "You haven't sent a gift yet."
    listAnswer = [500, { code: 'unavailable' }];
    await page.goto('about:blank');
    await page.goto('/gifts');
    await expect(page.locator('[data-gifts-failed="list"]')).toContainText('We couldn’t load your gifts.');
    await expect(page.locator('[data-gifts-empty]')).toHaveCount(0);
    listAnswer = [200, { gifts: [] }];
    await page.locator('[data-gifts-retry="list"]').click();
    await expect(page.locator('[data-gifts-empty]')).toHaveText('You haven’t sent a gift yet.');
  });

  test('/gifts: a failed allowance in its own block; no recent reads: where gifts start, Find a story', async ({ page }) => {
    await db.ref(`reading_position/${FOUNDER_A}`).remove();
    await fence(page);
    let allowance = [500, { code: 'unavailable' }];
    await mock(page, { allowance: () => allowance, list: { gifts: [] } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/gifts');
    await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gifts-failed="allowance"]')).toContainText('We couldn’t check your free gifts.');
    const card = page.locator('[data-gifts-no-recent]');
    await expect(card).toContainText('Gifts start from a story.');
    await expect(card).toContainText('Open any story in the archive and tap Gift this story. The stories you read will wait here, ready to send.');
    await expect(card.locator('[data-gifts-find]')).toHaveAttribute('href', '/search');
    await expect(card.locator('[data-gift-ring]')).toHaveCSS('width', '48px');
    allowance = [200, { month: '2026-12', eligible: true, cap: 2, used: 0, left: 2, tier: 'gold' }];
    await page.locator('[data-gifts-retry="allowance"]').click();
    await expect(page.locator('[data-gifts-month]')).toHaveText('Two of your two free gifts left this month.');
  });

  test('/gifts?sent=: the wait stops at 2 minutes and offers Check again; a withdrawn gift ends it', async ({ page }) => {
    await fence(page);
    let status = { giftId: GIFT_ID, state: 'waiting' };
    await mock(page, { allowance: FREE_ONE, list: { gifts: [] }, status: () => [200, status] });
    await page.clock.install();
    await page.goto(`/gifts?sent=${GIFT_ID}`);
    await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gift-wrapping="waiting"]')).toContainText('Your payment went through. The link appears here in a moment.');
    await page.clock.runFor(32_000);
    await expect(page.locator('[data-gift-slow]')).toBeVisible();
    await page.clock.runFor(92_000);
    await expect(page.locator('[data-gift-stopped]')).toHaveText('Still wrapping. You can leave this page: your gift will be under Sent when it’s ready.');
    await expect(page.locator('[data-gift-check-again]')).toHaveText('Check again');
    status = { giftId: GIFT_ID, state: 'cancelled' };
    await page.locator('[data-gift-check-again]').click();
    await expect(page.locator('[data-gift-wrapping="cancelled"]')).toContainText('This gift was withdrawn.');
  });

  test('My Library: Gifted to you, above the saved shelf, from `received`: volumes with a gift seal, who from, the note held to two lines, READ level; one no longer available', async ({ page }) => {
    await fence(page);
    const RECEIVED = [
      { slug: SLUG, title: TITLE, author: 'Ada Fixture', cover: svg('#2a3a5a'), from: 'Founder Fixture', note: 'For the train, and for the long walk home after it, when the lamps are lit and the road is wet.', at: 3, available: true },
      { slug: 'gift5-second', title: 'A Second Invented Tale', author: 'B. Fixture', cover: null, from: null, note: '', at: 2, available: true },
      { slug: 'gift5-gone', title: 'A Tale Taken Down', author: 'C. Fixture', cover: svg('#5a3a2a'), from: 'Founder Fixture', note: 'Short.', at: 1, available: false },
    ];
    let received = [200, { gifts: RECEIVED }];
    await mock(page, { received: () => received });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/my-library');
    await signIn(page, FOUNDER_A);
    const shelf = page.locator('[data-gifted-shelf]');
    await expect(shelf.locator('.ml-shelf-h')).toHaveText('GIFTED TO YOU');
    await expect(shelf.locator('.ml-shelf-note')).toHaveText('On every device');
    await expect(shelf.locator('[data-gifted]')).toHaveCount(3);
    await expect(shelf.locator('.ml-gseal')).toHaveCount(3);
    await expect(shelf.locator('[data-gifted="gift5-second"] .ml-from')).toHaveText('From a Calvary reader');
    await expect(shelf.locator(`[data-gifted="${SLUG}"] .ml-from`)).toHaveText('From Founder Fixture');
    expect(await shelf.locator(`[data-gifted="${SLUG}"] .ml-from`).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).fontSize])).toEqual(['rgb(226, 200, 118)', '12.5px']);
    await expect(shelf.locator(`[data-gifted="${SLUG}"] .ml-gild`)).toHaveAttribute('href', `/stories/${SLUG}`);
    const gone = shelf.locator('[data-gifted="gift5-gone"]');
    await expect(gone).toHaveAttribute('data-available', 'false');
    await expect(gone).toContainText('NO LONGER AVAILABLE');
    await expect(gone.locator('.ml-gild')).toHaveCount(0);
    await expect(gone.locator('a')).toHaveCount(0);
    // the note held to two lines on every gifted volume, so the READs sit level (once the shelf's staggered
    // entrance has finished: each volume rises in by its index)
    await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getTiming?.().iterations !== Infinity).map((x) => x.finished.catch(() => null))));
    await page.evaluate(() => document.fonts.ready);
    const notes = await shelf.locator('.ml-gnote').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(notes).size).toBe(1);
    const reads = await shelf.locator('.ml-gild').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect(Math.max(...reads) - Math.min(...reads), `READ tops ${reads.join(', ')}`).toBeLessThan(1);
    await expect(page.locator('[data-saved-head]')).toHaveText('SAVED FOR OFFLINE');
    // none: no head at all
    received = [200, { gifts: [] }];
    await page.reload();
    await expect(page.locator('.ml-grid, .ml-empty').first()).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(1000);
    await expect(page.locator('[data-gifted-shelf]')).toHaveCount(0);
  });

  test('ruling 38: the approved Winter terms are in the page’s own HTML, with the promoter’s line', async ({ request }) => {
    const html = await (await request.get('/leaderboard/winter-2026/terms')).text();
    expect(html).toContain('The promoter is Calvary Media UK Ltd, 1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ.');
    expect(html).not.toContain('Nothing here yet');
  });
});

// ═══ COOKIE-1 — the cookie notice on a story page at phone widths ═══════════════════════════════════
test('COOKIE-1: on a story page at 320, 390 and 414 wide, Decline is reachable, stores the choice, and the page answers', async ({ page }) => {
  await fence(page);
  await mock(page, {});
  for (const width of [320, 390, 414]) {
    await page.context().clearCookies();
    await page.goto('about:blank');
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/stories/${SLUG}`);
    await page.evaluate(() => localStorage.removeItem('cs_cookie_consent'));
    await page.reload();
    const notice = page.locator('[data-cookie-notice]');
    await expect(notice).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: /^decline$/i }).click({ timeout: 10000 });
    await expect(notice).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('cs_cookie_consent')), `stored at ${width}`).toBe('declined');
    const answered = await Promise.race([page.evaluate(() => true), new Promise((r) => setTimeout(() => r(false), 1000))]);
    expect(answered, `the page answers at ${width}`).toBe(true);
  }
});

// ═══ GIFT-5d — rulings 45 and 46, and the tag's title fitted by measurement ═════════════════════════════
test.describe('GIFT-5d', () => {
  test.beforeEach(async ({ context }) => { await context.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); } catch { /* none */ } }); });
  const NONE_LEFT_5D = { month: '2026-12', eligible: true, cap: 2, used: 2, left: 0, tier: 'gold' };

  test('ruling 45: every gift price in lining figures (£, $, ₦, and a notice that names one); the counter keeps old-style', async ({ page }) => {
    await fence(page);
    let createAnswer = [409, { code: 'none_left' }];
    let allowance = NONE_LEFT_5D;
    await mock(page, { allowance: () => [200, allowance], create: () => createAnswer });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [cur, price] of [['gbp', '£1'], ['usd', '$1.49'], ['ngn', '₦300']]) {
      await page.goto('about:blank');
      await page.addInitScript((c) => { try { localStorage.setItem('cs_bookstore_currency', c); } catch { /* none */ } }, cur);
      await page.goto(`/stories/${SLUG}`);
      await signIn(page, FOUNDER_A);
      await page.locator('[data-gift-pill]').click();
      const p = page.locator('[data-gift-send="pay"] [data-gift-price]');
      await expect(p).toHaveText(price);
      expect(await p.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toBe('lining-nums');
      await expect(page.locator('[data-gift-send="pay"]')).toHaveText(`Pay ${price} and get the link`);
      // one line of text, one flex item: the button's 8px gap never opens up around the price
      expect(await page.locator('[data-gift-send="pay"]').evaluate((el) => [...el.childNodes].filter((n) => n.nodeType === 1 || n.textContent.trim()).length), 'the label is one piece').toBe(1);
      expect(await page.locator('[data-gift-count]').evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toBe('oldstyle-nums');
    }
    // a notice that names the price
    allowance = { month: '2026-12', eligible: true, cap: 2, used: 1, left: 1, tier: 'gold' };
    await page.goto('about:blank');
    await page.addInitScript(() => { try { localStorage.setItem('cs_bookstore_currency', 'gbp'); } catch { /* none */ } });
    await page.goto(`/stories/${SLUG}`);
    await signIn(page, FOUNDER_A);
    await page.locator('[data-gift-pill]').click();
    await page.locator('[data-gift-send="free"]').click();
    const n = page.locator('[data-gift-error] [data-gift-price]');
    await expect(n).toHaveText('£1');
    expect(await n.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toBe('lining-nums');
  });

  test('ruling 46: gifts and nothing saved: one line under SAVED FOR OFFLINE; no gifts and nothing saved: the full empty block', async ({ page }) => {
    await fence(page);
    let received = [200, { gifts: [{ slug: SLUG, title: TITLE, author: 'Ada Fixture', cover: null, from: 'Founder Fixture', note: '', at: 1, available: true }] }];
    await mock(page, { received: () => received });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/my-library');
    await signIn(page, FOUNDER_A);
    await expect(page.locator('[data-gifted-shelf]')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('[data-saved-head]')).toHaveText('SAVED FOR OFFLINE');
    await expect(page.locator('[data-saved-none]')).toHaveText('Nothing saved for offline yet.');
    await expect(page.locator('.ml-empty')).toHaveCount(0);
    received = [200, { gifts: [] }];
    await page.reload();
    await expect(page.locator('.ml-empty')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('[data-saved-none]')).toHaveCount(0);
    await expect(page.locator('[data-gifted-shelf]')).toHaveCount(0);
  });

  // Invented titles of 10, 24, 30, 36, 44, 52 and 70 characters; the 70 opens with a long unbroken word.
  const TITLES = [
    'Salt Roads',
    'The Lantern by the Water',
    'What the Tide Left at the Door',
    'A Keeper of the Last Lighthouse Lamp',
    'Letters to the Woman Who Swam Across the Bay',
    'Everything We Carried Down to the Harbour That Night',
    'Antidisestablishmentarianismfolded and the Long Quiet Evening After It',
  ];
  test('the invented titles are the lengths the test claims', () => {
    expect(TITLES.map((t) => [...t].length)).toEqual([10, 24, 30, 36, 44, 52, 70]);
  });
  /** The face in its own (unturned) layout: every line inside it with 16px under the last, nothing wider. */
  const faceCheck = (page) => page.locator('[data-gift-tag]:not([data-gift-tag="outline"])').first().evaluate((wrap) => {
    const inner = wrap.querySelector('[data-gift-face]');
    const title = wrap.querySelector('[data-gift-title]');
    const kids = [...inner.children];
    const top = inner.offsetTop;
    const lastBottom = Math.max(...kids.map((k) => k.offsetTop + k.offsetHeight)) - top;
    const eyebrowTop = kids[0].offsetTop;    // from the tag's own top; the hole's foot is at 37.5
    // the next larger step would not have fitted: the fit chose the LARGEST size that fits
    const size = title ? parseFloat(getComputedStyle(title).fontSize) : null;
    const steps = [40, 32, 26, 22];
    let largerFits = false;
    if (title && steps.indexOf(size) > 0) {
      const was = title.style.fontSize;
      title.style.fontSize = `${steps[steps.indexOf(size) - 1]}px`;
      const lb = Math.max(...kids.map((k) => k.offsetTop + k.offsetHeight)) - top;
      largerFits = title.scrollWidth <= title.clientWidth + 0.5 && lb + 16 <= 282;
      title.style.fontSize = was;
    }
    return {
      largerFits,
      size,
      spare: inner.clientHeight - lastBottom,
      faceHeight: inner.clientHeight,
      tooWide: kids.some((k) => k.scrollWidth > k.clientWidth + 0.5) || inner.scrollWidth > inner.clientWidth + 0.5,
      belowHole: eyebrowTop > 38,
      fitted: wrap.hasAttribute('data-fitted'),
    };
  });
  for (const width of [320, 390]) {
    test(`the tag fits every title at ${width}: nothing past the border, nothing overlapping, never seen resizing`, async ({ page }) => {
      await fence(page);
      let view = null;
      await mock(page, { view: () => [200, view] });
      await page.setViewportSize({ width, height: 844 });
      // a sampler, from the first frame: whenever the tag is visible, what size its title is drawn at
      await page.addInitScript(() => {
        window.__seen = [];
        const f = () => {
          const t = document.querySelector('[data-gift-tag]:not([data-gift-tag="outline"]) [data-gift-title]');
          const w = t?.closest('[data-gift-tag]');
          if (t && w && getComputedStyle(w).visibility !== 'hidden') window.__seen.push(getComputedStyle(t).fontSize);
          requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      const sizes = [];
      for (const title of TITLES) {
        for (const state of ['ready', 'opened']) {
          view = { ...VIEW, title, state };
          await page.goto('about:blank');
          await page.goto(`/gift#${TOKEN}`);
          const tag = page.locator(`[data-gift-tag="${state === 'opened' ? 'spent' : 'tag'}"]`);
          await expect(tag).toHaveAttribute('data-fitted', 'true', { timeout: 30000 });
          await page.waitForTimeout(150);
          const f = await faceCheck(page);
          expect(f.spare, `"${title}" (${state}) leaves ${f.spare}px under its last line at ${width}`).toBeGreaterThanOrEqual(16);
          expect(f.tooWide, `"${title}" (${state}) runs past the face's sides at ${width}`).toBe(false);
          expect(f.belowHole, `"${title}" (${state}) starts over the hole`).toBe(true);
          expect([40, 32, 26, 22]).toContain(f.size);
          expect(f.largerFits, `"${title}" (${state}) came out at ${f.size}px though a larger step fits`).toBe(false);
          if (f.size > 22) expect(f.faceHeight, `"${title}" grew the face at ${f.size}px`).toBe(282);
          const seen = await page.evaluate(() => window.__seen.splice(0));
          expect(new Set(seen), `"${title}" (${state}) was seen at more than one size: ${[...new Set(seen)].join(', ')}`).toEqual(new Set([`${f.size}px`]));
          if (state === 'ready') sizes.push(f.size);
        }
      }
      // the steps are used, and longer titles never come out larger
      expect(sizes[0]).toBe(40);
      for (let i = 1; i < sizes.length; i++) expect(sizes[i], `${TITLES[i]}`).toBeLessThanOrEqual(sizes[i - 1]);
    });
  }
});
