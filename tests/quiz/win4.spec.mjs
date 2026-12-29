// WIN-4 — the pages Winter sends people to: the quiz card readable in every state (ruling 93) and without
// emoji (95), the quizzes list on a phone (94), and the links page's rows lined up (96). Measured on the drawn
// pixels, in the real faces (tests/fixtures/fonts), with no call off this machine.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { db, SLUG, R, DAY, LONG_AGO, seed, record, state, editionWindow, open, openSignedIn, signIn } from './win3-harness.mjs';
import { builtAt } from './links-build.mjs';
import { WINTER_2026 } from '../../app/lib/leaderboards.js';

test.use({ deviceScaleFactor: 4 });
test.beforeEach(() => { state.editions = []; state.storyDelay = 0; });

const face = (family, file, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(new URL(`../fixtures/fonts/${file}`, import.meta.url)).toString('base64')}) format('woff2')}`;
const FACES = face('Cinzel', 'cinzel-subset.woff2', '400 700') + face('Cormorant Garamond', 'cormorant-subset.woff2', '300 700');
/** What app/globals.css and Tailwind's base set under every page: without the 1.5 the rows' words sit elsewhere. */
const BASE = 'html{line-height:1.5}*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}img{max-width:100%;display:block}';
const settle = async (page) => {
  await page.addStyleTag({ content: `${FACES} nextjs-portal,[data-story-bar]{display:none!important} *{animation:none!important;transition:none!important}` });
  await page.evaluate(async () => { await Promise.all(['400 16px "Cormorant Garamond"', '700 16px "Cormorant Garamond"', '500 16px Cinzel'].map((f) => document.fonts.load(f))); await document.fonts.ready; });
};

/**
 * Every run of words inside `selector`, with its contrast against what is behind it, off the drawn pixels:
 * the ground is the commonest colour in the run's box, the ink the colour furthest from it.
 */
async function contrasts(page, selector) {
  const box = page.locator(selector);
  await box.scrollIntoViewIfNeeded();
  const png = (await box.screenshot({ animations: 'disabled' })).toString('base64');
  return box.evaluate(async (root, b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const cv = new OffscreenCanvas(img.width, img.height); const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const at = root.getBoundingClientRect(); const k = img.width / at.width;
    const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim() || n.parentElement.closest('style, script')) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      const r = [...g.getClientRects()].find((x) => x.width > 2 && x.height > 2); if (!r) continue;
      const x = Math.max(0, Math.round((r.left - at.left) * k)); const y = Math.max(0, Math.round((r.top - at.top) * k));
      const w = Math.min(cv.width - x, Math.round(r.width * k)); const h = Math.min(cv.height - y, Math.round(r.height * k));
      if (w < 1 || h < 1) continue;
      const d = cx.getImageData(x, y, w, h).data; const count = new Map();
      for (let i = 0; i < d.length; i += 4) { const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; count.set(c, (count.get(c) || 0) + 1); }
      const L = (c) => lum(c >> 16, (c >> 8) & 255, c & 255);
      const ground = L([...count].sort((a, b) => b[1] - a[1])[0][0]);
      let best = 1; for (const c of count.keys()) { const l = L(c); best = Math.max(best, (Math.max(l, ground) + 0.05) / (Math.min(l, ground) + 0.05)); }
      out.push([n.data.trim().slice(0, 48), Math.round(best * 10) / 10]);
    }
    return out;
  }, png);
}
async function readable(page, state_, selector = '#quiz-card') {
  const all = await contrasts(page, selector);
  expect(all.length, `${state_}: words were measured`).toBeGreaterThan(1);
  if (process.env.WIN4_LOG) console.log(`CONTRAST ${state_}: ${all.map(([t, c]) => `${c} ${t}`).join(' | ')}`);
  expect.soft(all.filter(([, c]) => c < 4.5), state_).toEqual([]);
}
const card = (page) => page.locator('#quiz-card');
const EMOJI = /(?![✦♥♪])\p{Extended_Pictographic}/u;
const read = () => ({ [`storyReads/${SLUG}/${R}`]: Date.now() });
const popular = { [`cms_stories/${SLUG}/quizMeta/attemptCount`]: 1204 };
const taken = (extra) => ({ hardballPassed: true, attemptIndex: 1, mcqAnswers: [0], essayAnswers: ['An essay.'], totalPercent: 82, pointsAwarded: 40, submittedAt: Date.now() - 5 * DAY, ...extra });

test('every word on the card is 4.5:1 or better, in every state; no emoji; the lock and the star are gold', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed({ at: LONG_AGO, more: popular });
  state.editions = editionWindow(-1, 10);
  await open(page, context);
  await expect(card(page).getByText('The quiz opens with the story.')).toBeVisible({ timeout: 180000 });
  await settle(page);
  const look = async (name) => { await readable(page, name); expect.soft(await card(page).innerText(), name).not.toMatch(EMOJI); };
  const gold = async (sel) => expect.soft(await card(page).locator(sel).evaluateAll(([e]) => e && (e.tagName === 'svg' ? e.getAttribute('stroke') : getComputedStyle(e).color)), sel).toMatch(/^(#c9a84c|rgb\(201, 168, 76\))$/);
  await look('locked');
  await gold('[data-quiz-lock] svg');
  await gold('.qz-head > span:first-of-type');

  await seed({ more: popular });
  await page.reload();
  await expect(page.getByText('Sign in to take quiz')).toBeVisible({ timeout: 180000 });
  await settle(page);
  await look('signed out');
  await signIn(page);
  await expect(card(page).getByText('Read the story first to unlock the quiz.')).toBeVisible();
  await look('not read yet');
  await gold('[data-quiz-lock] svg');
  await db.ref().update(read());
  await expect(page.getByText('Begin Quiz', { exact: true })).toBeVisible();
  await look('ready');

  const D = page.locator('[data-quiz-state="D"]');
  const sub = db.ref(`quiz_submissions/${R}/${SLUG}`);
  await sub.set(taken({ tier: 'bronze' }));
  await expect(D.getByText('Bronze', { exact: true })).toBeVisible();
  await expect(card(page).getByText('Your Winter edition attempt is open.')).toBeVisible();
  await expect(card(page).locator('[data-review-pending]')).toBeVisible();
  await look('taken before, the edition attempt open');
  await db.ref().update({ [`editions/winter-2026/attempts/${R}/${SLUG}`]: { key: '-Oa', at: Date.now(), points: 40, tier: 'silver' }, [`editions/winter-2026/scores/${R}`]: { points: 120, reachedAt: 1, rankKey: 1, attemptKey: '-Oa' } });
  for (const tier of ['bronze', 'silver', 'gold', 'platinum', null, 'closed']) {
    const s = tier === 'closed' ? { hardballPassed: false, totalPercent: null, tier: null } : { tier, ...(tier ? {} : { totalPercent: 40, pointsAwarded: 0 }) };
    await sub.set(taken({ ...s, submittedAt: Date.now() - 5 * DAY - 1000 }));
    await page.reload();
    await expect(card(page).getByText(tier === 'closed' ? 'What the story was looking for' : 'Where you slipped')).toBeVisible({ timeout: 60000 });
    await settle(page);
    await look(`taken: ${tier || 'no tier'}`);
  }
});

test('while a quiz is under way: the strip, Scoring, and a result that couldn’t be saved', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed({ more: read() });
  await openSignedIn(page, context);
  await page.getByText('Begin Quiz', { exact: true }).click({ timeout: 180000 });
  await settle(page);
  await page.getByText('I understand — begin').click();
  await page.evaluate(() => { const s = [...document.querySelectorAll('#quiz-card span')].find((e) => e.textContent === 'Quiz in progress'); s.parentElement.id = 'strip'; });
  await readable(page, 'the strip', '#strip');
  expect(await page.locator('#strip').innerText()).toMatch(/^✦/);
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
  await page.getByText('Check my answer').click();
  await page.getByText('Right one', { exact: true }).click();
  await page.getByPlaceholder('Write your answer here…').last().fill('An essay answer long enough for the fixture, about the tide.');
  let fail; const held = new Promise((ok) => { fail = ok; });
  await context.route('**/api/quiz', async (r) => { await held; await r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }); });
  await page.getByText('Submit Quiz').click();
  await expect(page.getByText('Scoring your answers…')).toBeVisible();
  await readable(page, 'scoring');
  fail();
  await expect(page.getByText('Retry', { exact: true })).toBeVisible();
  await readable(page, 'not saved');
});

test('"16 January" never splits: the last day stays on one line at every width', async ({ page, context }) => {
  await seed();
  state.editions = [{ id: 'winter-2026', opensAt: Date.now() - DAY, closesAt: WINTER_2026.endsAt + 1 }];
  await page.clock.setFixedTime(new Date(WINTER_2026.startsAt + 3 * DAY));
  state.editions[0].opensAt = WINTER_2026.startsAt;
  await db.ref(`cms_stories/${SLUG}`).update(record('Card Fixture', WINTER_2026.startsAt + 3 * DAY));
  await open(page, context);
  const p = card(page).locator('[data-edition-counts]');
  await expect(p).toHaveText('This quiz counts for the Winter edition, until 16 January.', { timeout: 180000 });
  await settle(page);
  const split = await p.evaluate(async (e) => {
    const t = e.lastChild; const from = t.data.search(/16/); const g = document.createRange(); g.setStart(t, from); g.setEnd(t, t.data.length);
    const bad = [];
    e.style.margin = '0'; e.style.display = 'block';
    for (let w = 120; w <= 420; w += 2) { e.style.width = `${w}px`; if (new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size > 1) bad.push(w); }
    return bad;
  });
  expect(split).toEqual([]);
});

test('the quizzes list: titles have the room, nothing meets the pill, a one-line title’s row is 98 high', async ({ page, context }) => {
  const T = { 'q-ten': 'Salt & Rain', 'q-thirty': 'The Lamplighter of Tanner Lane', 'q-sixty': 'What the River Kept and What the Ferryman Said to Her Brother', 'q-plat': 'The Ferryman’s Daughter Comes Home', 'q-news': 'Notes' };
  const up = { [`cms_stories_index/${SLUG}`]: null };
  Object.entries(T).forEach(([s, t], i) => { const x = s === 'q-news' ? { category: 'news' } : {}; up[`cms_stories/${s}`] = record(t, Date.now() - i, { ...x, quizMeta: { attemptCount: 1204 } }); up[`cms_stories_index/${s}`] = { ...record(t, Date.now() - i, x), quiz: { hasQuiz: true, scribblesReward: 100 } }; });
  up[`quiz_submissions/${R}/q-plat`] = taken({ tier: 'platinum' });
  await seed({ more: up });
  await openSignedIn(page, context, { to: '/quizzes' });
  await expect(page.locator('a[href^="/stories/q-"]')).toHaveCount(5, { timeout: 180000 });
  await settle(page);
  for (const width of [320, 360, 390, 599, 600, 820, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const rows = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('a[href^="/stories/q-"]')].map((a) => {
      const box = a.getBoundingClientRect(); const find = (re) => [...a.querySelectorAll('span, div')].filter((e) => re.test(e.textContent) && !e.children.length)[0];
      const rect = (e) => { const g = document.createRange(); g.selectNodeContents(e); const r = [...g.getClientRects()]; const L = Math.min(...r.map((q) => q.left)), T = Math.min(...r.map((q) => q.top)); return { l: L, t: T, r: Math.max(...r.map((q) => q.right)), b: Math.max(...r.map((q) => q.bottom)), lines: new Set(r.map((q) => Math.round(q.top))).size }; };
      const name = a.querySelector('[style*="font-weight: 700"]'); const pill = a.querySelector('[title]').getBoundingClientRect();
      const c = getComputedStyle(name); const visible = name.getBoundingClientRect();
      const writer = rect(find(/^Ada Fixture$/)), tries = rect(find(/attempts$/)), cat = rect(find(/^(Short|News)/i)), earn = find(/Scribbles$/);
      return [a.getAttribute('href').slice(9), { pill: Math.round(pill.width), gap: Math.round(pill.left - visible.right + parseFloat(c.paddingRight)), h: Math.round(box.height), room: Math.round(visible.width - parseFloat(c.paddingRight)), whole: name.scrollHeight <= name.clientHeight + 1 && name.scrollWidth <= name.clientWidth + 1, lines: Math.round((visible.height - parseFloat(c.paddingBottom)) / parseFloat(c.lineHeight === 'normal' ? visible.height : c.lineHeight)),
        clear: visible.right - parseFloat(c.paddingRight) <= pill.left - 2 || visible.top >= pill.bottom, order: visible.bottom <= writer.t + 3 && writer.t < cat.t + 1 ? 'title, writer, line' : '', below: tries.t > writer.t + 4, sameLine: Math.abs((tries.t + tries.b) - (cat.t + cat.b)) < 6, earnIn: !earn || rect(earn).r <= box.right - 8, inside: tries.b <= box.bottom - 6 && tries.r <= box.right - 8 }];
    })));
    if (process.env.WIN4_LOG) console.log(`LIST ${width}: ${JSON.stringify(rows)}`);
    expect(await page.evaluate(() => document.scrollingElement.scrollWidth > innerWidth), `at ${width}, sideways`).toBe(false);
    for (const [slug, r] of Object.entries(rows)) {
      const at = `${slug} at ${width}`;
      expect.soft(r.clear, `${at}: the title is clear of the pill`).toBe(true);
      expect.soft([r.inside, r.earnIn], `${at}: inside the row`).toEqual([true, true]);
      if (width < 600) {
        expect.soft(r.order, `${at}: the order`).toBe('title, writer, line');
        expect.soft(r.below, `${at}: the attempts are under the writer`).toBe(true);
        expect.soft(r.lines, `${at}: lines`).toBeLessThanOrEqual(2);
        if (width >= 360) expect.soft(r.sameLine, `${at}: the category and the attempts share a line`).toBe(true);
        if (r.lines === 1) expect.soft(r.h, `${at}: height`).toBe(98);
      } else { expect.soft(r.h, `${at}: height`).toBe(98); expect.soft(r.lines, `${at}: lines`).toBe(1); }
    }
    expect.soft(rows['q-ten'].whole && rows['q-thirty'].whole, `at ${width}: a title of 10 and one of 30 letters are whole`).toBe(true);
    if (width === 390) expect.soft(rows['q-ten'].room, 'at 390: the title’s room').toBeGreaterThanOrEqual(190);
  }
  for (const width of [390, 820]) {
    await page.setViewportSize({ width, height: 900 });
    const low = (await contrasts(page, 'a[href="/stories/q-ten"]')).filter(([t, c]) => c < 4.5 && !/Quiz/.test(t));
    expect.soft(low, `the row's words at ${width}`).toEqual([]);
  }
});

for (const [when, now, count] of [['with the edition', WINTER_2026.startsAt + DAY, 5], ['without it', WINTER_2026.endsAt + DAY, 4]]) {
  test(`the links page, ${when}: every row one line and 56 high from 320 up, its capitals in the middle`, async ({ page, context }) => {
    await context.route(/^https?:/, (r) => r.abort());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width"><style>${BASE}${FACES}</style>${await builtAt(now)}`);
    await page.evaluate(async () => { await Promise.all([document.fonts.load('500 12px Cinzel'), document.fonts.load('700 12px Cinzel')]); });
    expect(await page.evaluate(() => document.fonts.check('500 12px Cinzel'))).toBe(true);
    const rows = page.locator('nav a');
    await expect(rows).toHaveCount(count);
    for (const width of [320, 340, 360, 379, 380, 390, 414, 820]) {
      await page.setViewportSize({ width, height: 900 });
      for (let i = 0; i < count; i++) {
        const row = rows.nth(i);
        const at0 = await row.evaluate((a) => { a.scrollIntoView({ block: 'center' }); const b = a.getBoundingClientRect(); return { x: Math.floor(b.left), y: Math.floor(b.top), width: Math.ceil(b.width) + 1, height: Math.ceil(b.height) + 1 }; });
        const png = (await page.screenshot({ clip: at0 })).toString('base64');
        const m = await row.evaluate(async (a, b64) => {
          const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
          const cv = new OffscreenCanvas(img.width, img.height); const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
          const box = a.getBoundingClientRect(); const k = 4; const x0 = Math.floor(box.left), y0 = Math.floor(box.top);
          const label = [...a.children].find((e) => !e.hasAttribute('aria-hidden')); const g = document.createRange(); g.selectNodeContents(label);
          const rs = [...g.getClientRects()]; const l = Math.min(...rs.map((r) => r.left)), r = Math.max(...rs.map((q) => q.right));
          // The capitals' own ink: rows of near-cream pixels across the label's width.
          const w = Math.round((r - l) * k), x = Math.round((l - x0) * k); const d = cx.getImageData(x, 0, w, img.height).data; const ys = [];
          for (let y = 7 * k; y < img.height - 8 * k; y++) { let n = 0; for (let i = 0; i < w; i++) { const o = (y * w + i) * 4; if (d[o] > 190 && d[o + 1] > 185 && d[o + 2] > 175) n++; } if (n > w * 0.02) ys.push(y); }
          return { words: a.textContent, h: box.height, off: (ys[0] + ys.at(-1) + 1) / 2 / k + y0 - (box.top + box.height / 2), lines: Math.max(...rs.map((q) => q.top)) - Math.min(...rs.map((q) => q.top)) < 6 ? 1 : 2, inside: l >= box.left + 8 && r <= box.right - 8, arrow: /→/.test(a.textContent), size: getComputedStyle(a).fontSize };
        }, png);
        if (process.env.WIN4_LOG) console.log(`LINKS ${width}: ${JSON.stringify(m)}`);
        const at = `${m.words} at ${width}`;
        expect.soft([m.h, m.lines, m.inside, m.arrow], `${at}: height, lines, inside, arrow`).toEqual([56, 1, true, false]);
        expect.soft(Math.abs(m.off), `${at}: capitals off the middle by ${m.off.toFixed(2)}`).toBeLessThanOrEqual(1);   // a browser sets a line on a whole pixel
      }
    }
  });
}
