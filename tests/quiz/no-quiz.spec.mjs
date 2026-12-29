// QUIZ-3 — NO QUIZ, NO CARD, on the story page and in the reading room; a fault in the card stays in the card;
// and /quizzes never downloads the library. Same harness as card.spec.mjs: `next dev`, the auth and database
// emulators, invented records, /api/quiz answered by the real handler, everything off localhost refused.
//
// Why: QUIZ-1 lost the card's guard, so every story offered a quiz, and Begin on a story without one took the
// page down. A card that is absent is only absent once the database has ANSWERED, so each case here waits for
// the quiz's own answer on the socket before it looks.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const app = adminApp('quiz-3');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const SLUG = 'quiz1-card-fixture';
const BOOK = 'quiz3-reader-fixture';
const R = 'quiz1cardreader';
const DAY = 86400000;
const EPUB = readFileSync(new URL('../fixtures/harness-book.epub', import.meta.url));

// ── /api/quiz, answered here by the real handler ───────────────────────────────────────────
const FAKE = 'https://quiz1card.test';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ENV = { NEXT_PUBLIC_FIREBASE_API_KEY: 'test-api-key', ANTHROPIC_API_KEY: 'stub', FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com', FIREBASE_PRIVATE_KEY: privateKey, FIREBASE_DATABASE_URL: FAKE };
const marker = { mode: 'ok', calls: 0 };
let editions = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200 });
  if (url.startsWith('https://identitytoolkit.googleapis.com/')) return realFetch(url.replace('https://identitytoolkit.googleapis.com/', 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/'), init);
  if (url.startsWith('https://api.anthropic.com/')) {
    marker.calls++;
    if (marker.mode === 'down') return new Response('{}', { status: 529 });
    const prompt = JSON.parse(init.body).messages[0].content;
    const input = /Essay 1:/.test(prompt) ? { essays: [{ score: 1, reasoning: 'r', strengths: 's', gaps: 'g' }] } : { hardball: { passed: true, confidence: 'high', reasoning: 'r' } };
    return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input }] }), { status: 200 });
  }
  if (url.startsWith(FAKE)) {
    const u = new URL(url);
    const { signal, ...rest } = init;
    return realFetch(`http://127.0.0.1:9000${u.pathname}?ns=${DB_NAMESPACE}${u.search ? `&${u.search.slice(1)}` : ''}`, { ...rest, headers: { ...(init.headers || {}), Authorization: 'Bearer owner' } });
  }
  return realFetch(input, init);
};

const STORY_BODY = `<p>${'Invented fixture text for the quiz card. '.repeat(20)}</p>`;
const record = (title, extra = {}) => {
  const now = Date.now();
  return { title, author: 'Ada Fixture', authorUid: 'quiz1author', category: 'short', subcategory: '', published: true,
    publishAt: new Date(now).toISOString(), publishedAtMs: now, date: new Date(now).toDateString(), trailerQuote: 'A fixture line.', readTime: 3,
    cover: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#334"/></svg>')}`, ...extra };
};
const quizOf = (mode, extra = {}) => ({
  mode, approvedAt: 1, maxPoints: 50,
  hardball: { question: 'Fixture hardball question?', helperText: 'A fixture hint.' },
  mcqs: [{ question: 'Fixture question one?', options: ['Wrong one', 'Right one', 'Wrong two', 'Wrong three'] }],
  essays: [{ question: 'Fixture essay?' }], ...extra,
});
const HOSTS = {
  'the story page': { slug: SLUG, path: `/stories/${SLUG}`, mode: 'story' },
  'the reading room': { slug: BOOK, path: `/reader/${BOOK}`, mode: 'reader' },
};

/** `quiz` is written for both hosts (null: none). `ledger` and `submission` belong to the signed-in reader. */
async function seed({ quiz = null, read = false, submission = null } = {}) {
  // Outside the Book Reader collection, whose stories have no quiz anywhere (quizAllowed).
  const book = { epubUrl: 'https://firebasestorage.googleapis.com/v0/b/fixture/o/book.epub?alt=media' };
  await db.ref().set({
    cms_stories: { [SLUG]: { ...record('Card Fixture'), content: STORY_BODY }, [BOOK]: record('Book Fixture', book) },
    cms_stories_index: { [SLUG]: { ...record('Card Fixture'), url: `/stories/${SLUG}` }, [BOOK]: { ...record('Book Fixture'), url: `/reader/${BOOK}` } },
    story_bodies: { [SLUG]: { content: STORY_BODY } },
    users: { quiz1author: { displayName: 'Ada Fixture', username: 'adafixture' }, [R]: { displayName: 'Reader Quiz', username: 'readerquiz', createdAt: Date.now() - 90 * DAY } },
    ...(quiz ? { cms_quizzes: { [SLUG]: quiz(HOSTS['the story page']), [BOOK]: quiz(HOSTS['the reading room']) } } : {}),
    ...(read ? { storyReads: { [SLUG]: { [R]: 1 }, [BOOK]: { [R]: 1 } } } : {}),
    ...(submission ? { quiz_submissions: { [R]: { [SLUG]: submission, [BOOK]: submission } } } : {}),
  });
}

/**
 * The database's socket, watched and (where a rule says so) slowed or refused. `answered(path)` is true once
 * the browser has been sent an answer for that path; `asked` is every path the page read.
 */
async function wire(page, rule = () => ({})) {
  const asked = [];
  const sent = new Set();
  // After one failed socket (a cold `next dev`) the SDK remembers, and reads by long polling, which this can't see.
  await page.addInitScript(() => { try { localStorage.removeItem('firebase:previous_websocket_failure'); } catch {} });
  await page.routeWebSocket(/\/\.ws\?/, (ws) => {
    // The emulator's socket, or none: a database anywhere else is never connected to.
    if (!['localhost', '127.0.0.1'].includes(new URL(ws.url()).hostname)) { ws.close(); throw new Error('a socket tried to leave this machine'); }
    const server = ws.connectToServer();
    const pathOf = new Map();
    ws.onMessage((m) => {
      let d = null;
      try { d = JSON.parse(m)?.d; } catch { /* a frame of a longer message, or a keepalive */ }
      if (d?.b?.p && (d.a === 'g' || d.a === 'q')) {
        const path = d.b.p.replace(/^\//, '');
        asked.push(path); pathOf.set(d.r, path);
        if (rule(path).deny) { ws.send(JSON.stringify({ t: 'd', d: { r: d.r, b: { s: 'permission_denied', d: 'Permission denied' } } })); return; }
      }
      server.send(m);
    });
    server.onMessage((m) => {
      let d = null;
      try { d = JSON.parse(m)?.d; } catch { /* as above */ }
      const path = d?.b?.p?.replace(/^\//, '') ?? pathOf.get(d?.r);
      const pass = () => { ws.send(m); if (path) sent.add(path); };
      const wait = path ? rule(path).delay : 0;
      if (wait) setTimeout(pass, wait); else pass();
    });
  });
  return { asked, answered: (path) => sent.has(path) };
}

// Every state the card can draw, by its own words. "Take the Quiz" is on all of them.
const STATES = { any: 'Take the Quiz', signedOut: 'Sign in to take quiz', unreadStory: 'Read the story first to unlock the quiz.', unreadBook: 'Reach the end to unlock the quiz.', ready: 'Begin Quiz', broken: 'This part didn’t load.' };

async function open(page, context, { path }, rule) {
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (r) => r.abort());
  await context.route(/^https:\/\/firebasestorage\.googleapis\.com\/.*\.epub/, (r) => r.fulfill({ status: 200, headers: { 'Content-Type': 'application/epub+zip', 'Access-Control-Allow-Origin': '*' }, body: EPUB }));
  await context.route('**/api/hit**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"count":1,"counted":false}' }));
  await context.route('**/api/quiz', async (route) => {
    const req = route.request();
    const res = await handleQuiz({ request: new Request('https://calvaryscribblings.co.uk/api/quiz', { method: 'POST', body: req.postData(),
      headers: { 'Content-Type': 'application/json', Authorization: req.headers().authorization || '', 'CF-Connecting-IP': '203.0.113.21' } }), env: ENV, waitUntil: () => {} }, { editions });
    await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  await page.addInitScript((states) => {
    try { localStorage.setItem('cs_cookie_consent', 'accepted'); localStorage.setItem('calvary_quiz_sound_muted', 'true'); } catch {}
    // Every state that is EVER on the page, in order, however briefly: read at each change to the document.
    window.__seen = [];
    const look = () => { const t = document.body?.textContent || ''; for (const [k, words] of Object.entries(states)) if (k !== 'any' && t.includes(words) && !window.__seen.includes(k)) window.__seen.push(k); };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  }, STATES);
  const net = await wire(page, rule);
  await page.goto(path);
  return net;
}

/** In the reading room the card is on the ending: lift the cover, wait for the book, and let it end. */
async function toTheCard(page, { path }) {
  if (!path.startsWith('/reader/')) { await expect(page.getByText('Invented fixture text').first()).toBeVisible({ timeout: 180000 }); return; }
  await page.locator('.rr-cover').click({ position: { x: 8, y: 8 }, timeout: 180000 });
  const frame = () => page.frames().find((f) => f.url().includes('/reading-room.html'));
  await expect.poll(async () => { try { return await frame().evaluate(() => document.querySelector('foliate-view')?.renderer?.getContents?.()?.length || 0); } catch { return 0; } }, { timeout: 60000 }).toBeGreaterThan(0);
  await frame().evaluate(() => window.parent.postMessage({ type: 'ended' }, window.location.origin));
  await expect(page.locator('.rr-end-wrap')).toBeVisible();
}

const signIn = async (page) => {
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(R));
};

const WIDTHS = [390, 1024];

for (const [name, host] of Object.entries(HOSTS)) {
  test.describe(name, () => {
    const NONE = { 'no quiz': null, 'a draft': (h) => quizOf(h.mode, { approvedAt: null }) };
    if (host.mode === 'reader') NONE['a quiz made for the story page'] = () => quizOf('story');

    for (const [what, quiz] of Object.entries(NONE)) {
      test(`${what}: no card and nothing to press, signed out, unread and read`, async ({ page, context }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await seed({ quiz });
        const nothing = async (net, when) => {
          await toTheCard(page, host);
          await expect.poll(() => net.answered(`cms_quizzes/${host.slug}`), { timeout: 60000 }).toBe(true);
          await page.waitForTimeout(1200);
          for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 844 });
            for (const words of [STATES.any, STATES.ready, STATES.signedOut]) await expect(page.getByText(words), `${when}, ${width}: ${words}`).toHaveCount(0);
            if (host.mode === 'reader') {
              const h = await page.locator('.rr-end-wrap').evaluate((w) => { const q = w.querySelector('.rr-quiz'); return q ? q.getBoundingClientRect().height + (getComputedStyle(q).display === 'none' ? 0 : parseFloat(getComputedStyle(q).marginTop)) : -1; });
              expect(h, `${when}, ${width}: the ending keeps no gap`).toBe(0);
            }
          }
          expect(await page.evaluate(() => window.__seen), when).toEqual([]);
          await page.setViewportSize({ width: 390, height: 844 });
        };
        let net = await open(page, context, host);
        await nothing(net, 'signed out');
        await signIn(page);
        net = await wire(page);
        await page.reload();
        await nothing(net, 'unread');
        await db.ref(`storyReads/${host.slug}/${R}`).set(1);
        net = await wire(page);
        await page.reload();
        await nothing(net, 'read');
      });
    }

    test('an approved quiz: every state, and Begin opens the guidelines', async ({ page, context }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seed({ quiz: (h) => quizOf(h.mode) });
      const at = async (words) => { for (const width of WIDTHS) { await page.setViewportSize({ width, height: 844 }); await expect(page.getByText(words)).toBeVisible(); } };
      await open(page, context, host);
      await toTheCard(page, host);
      await at(STATES.signedOut);
      await signIn(page);
      await at(host.mode === 'reader' ? STATES.unreadBook : STATES.unreadStory);
      await db.ref(`storyReads/${host.slug}/${R}`).set(1);
      await at(STATES.ready);
      await page.getByText(STATES.ready, { exact: true }).click();
      await expect(page.getByText('I understand — begin')).toBeVisible();
      await db.ref(`quiz_submissions/${R}/${host.slug}`).set({ hardballPassed: true, mcqScore: 1, essayScore: 1, totalPercent: 100, tier: 'platinum', pointsAwarded: 50, submittedAt: Date.now() });
      await page.reload();
      await toTheCard(page, host);
      await expect(page.locator('[data-quiz-state="D"]')).toBeVisible();
      await expect(page.getByText(STATES.ready, { exact: true })).toHaveCount(0);
    });

    // The page is opened by a reader already signed in, so the first thing it knows is nothing at all.
    // For the submission that reader has taken the quiz: until it answers, Begin would be a lie.
    const TAKEN = { hardballPassed: true, mcqScore: 1, essayScore: 1, totalPercent: 100, tier: 'platinum', pointsAwarded: 50, submittedAt: 1 };
    const slow = { 'the sign-in': [null, null], 'the read ledger': ['storyReads/', null], 'the submission': ['quiz_submissions/', TAKEN], 'the quiz': ['cms_quizzes/', null] };
    for (const [late, [prefix, submission]] of Object.entries(slow)) {
      test(`slow to answer, ${late}: no card, then the right state and never another`, async ({ page, context }) => {
        await seed({ quiz: (h) => quizOf(h.mode), read: true, submission });
        await open(page, context, host);
        await signIn(page);
        await page.waitForTimeout(500);
        let held = true;
        const net = await wire(page, (p) => (held && prefix && p.startsWith(prefix) ? { delay: 4000 } : {}));
        let lookups = 0;
        if (!prefix) await page.route(/accounts:lookup/, async (route) => { lookups++; await new Promise((ok) => setTimeout(ok, 4000)); await route.continue(); });
        await page.reload();
        await toTheCard(page, host);
        await expect(submission ? page.locator('[data-quiz-state="D"]') : page.getByText(STATES.ready, { exact: true })).toBeVisible({ timeout: 60000 });
        held = false;
        expect(prefix ? net.asked.some((p) => p.startsWith(prefix)) : lookups > 0, 'what was slowed was asked for').toBe(true);
        expect(await page.evaluate(() => window.__seen)).toEqual(submission ? [] : ['ready']);
      });
    }

    test('a fault inside the card stays in its place, and Try again brings the card back', async ({ page, context }) => {
      await seed({ quiz: (h) => quizOf(h.mode, { hardball: null }), read: true });   // the question screen throws on this
      await open(page, context, host);
      await toTheCard(page, host);
      await signIn(page);
      await page.getByText(STATES.ready, { exact: true }).click();
      await page.getByText('I understand — begin').click();
      const place = page.locator('[data-part-broken]');
      await expect(place.getByText('This part didn’t load.')).toBeVisible();
      if (host.mode === 'reader') await expect(page.locator('.rr-end-wrap .cs-section')).toBeVisible();
      else {
        await expect(page.getByText('Invented fixture text').first()).toBeVisible();
        await expect(page.locator('#responses')).toBeAttached();
      }
      await place.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText(STATES.ready, { exact: true })).toBeVisible();
      await expect(place).toHaveCount(0);
    });
  });
}

test('/quizzes reads the index and each listed count, never cms_stories whole; the rows draw once, in order', async ({ page, context }) => {
  await seed();
  const quizzed = (title, n, reward) => ({ rec: record(title, { publishAt: '2026-08-05T09:00:00.000Z', publishedAtMs: Date.UTC(2026, 7, 5, 9), quizMeta: { hasQuiz: true, attemptCount: n, scribblesReward: reward } }), reward });
  const list = { 'q-alder': quizzed('Alder Fixture', 2, 50), 'q-birch': quizzed('Birch Fixture', 1204, 80), 'q-cedar': quizzed('Cedar Fixture', 9, 50), 'q-dogwood': quizzed('Dogwood Fixture', 2, 50) };
  for (const [slug, { rec, reward }] of Object.entries(list)) {
    const { quizMeta, ...rest } = rec;
    await db.ref(`cms_stories/${slug}`).set({ ...rec, content: STORY_BODY });
    await db.ref(`cms_stories_index/${slug}`).set({ ...rest, quiz: { hasQuiz: true, scribblesReward: reward } });
  }
  await page.addInitScript(() => {
    window.__rows = [];
    const look = () => { const now = [...document.querySelectorAll('main a[href^="/stories/q-"], a[href^="/stories/q-"]')].map((a) => a.textContent).join('|'); if (now && window.__rows.at(-1) !== now) window.__rows.push(now); };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  });
  // One count arrives late, and one can't be read at all.
  const net = await open(page, context, { path: '/quizzes' }, (p) => (p.includes('q-alder/quizMeta') ? { delay: 2500 } : p.includes('q-cedar/quizMeta') ? { deny: true } : {}));
  const rows = page.locator('a[href^="/stories/q-"]');
  await expect(rows).toHaveCount(4, { timeout: 180000 });
  expect(await rows.evaluateAll((as) => as.map((a) => a.getAttribute('href').slice(9)))).toEqual(['q-birch', 'q-alder', 'q-dogwood', 'q-cedar']);
  await expect(rows.nth(0)).toContainText('1,204 attempts');
  await expect(rows.nth(0)).toContainText('+80 Scribbles');
  await expect(rows.nth(3)).toContainText('0 attempts');
  const drawn = await page.evaluate(() => window.__rows);
  expect(new Set(drawn.map((r) => r.replace(/\D/g, ''))).size, 'no count or place changed after the rows drew').toBe(1);
  expect(net.asked).toContain('cms_stories_index');
  expect(net.asked.filter((p) => /^cms_stories(\/[^/]+)?$/.test(p)), 'no story, and never the library, is read whole').toEqual([]);
  await expect(rows.first().locator('img')).toHaveAttribute('loading', 'lazy');
});

// WIN-3, ruling 89 — a member's list is one list from the first row drawn, however late the membership answers.
test('/quizzes waits for a slow membership: the split list is never drawn to a member', async ({ page, context }) => {
  await seed();
  const at = Date.UTC(2026, 7, 5, 9);
  for (const slug of ['q-old', 'q-poem']) {
    const rec = record(slug, { publishAt: new Date(at).toISOString(), publishedAtMs: at, category: slug === 'q-poem' ? 'poetry' : 'short' });
    await db.ref().update({ [`cms_stories/${slug}`]: { ...rec, quizMeta: { attemptCount: slug === 'q-old' ? 9 : 1 } }, [`cms_stories_index/${slug}`]: { ...rec, quiz: { hasQuiz: true, scribblesReward: 50 } } });
  }
  await db.ref(`memberships/${R}`).set({ tier: 'gold' });
  await open(page, context, { path: '/about' });
  await signIn(page);
  await page.waitForTimeout(500);
  await page.addInitScript(() => {
    window.__split = false;
    new MutationObserver(() => { if (document.querySelector('[data-quizzes-archive]')) window.__split = true; }).observe(document, { childList: true, subtree: true });
  });
  const net = await wire(page, (p) => (p.startsWith('memberships/') || /^users\/[^/]+\/membership$/.test(p) ? { delay: 3500 } : {}));
  await page.goto('/quizzes');
  await expect(page.locator('a[href^="/stories/q-"]')).toHaveCount(2, { timeout: 180000 });
  await page.waitForTimeout(500);
  expect(net.answered(`memberships/${R}`), 'the rows waited').toBe(true);
  expect(await page.evaluate(() => window.__split)).toBe(false);
});
