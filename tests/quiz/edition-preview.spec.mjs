// QUIZ-2.1 — THE FOUNDER PREVIEW OF THE WINTER 2026 EDITION, in a browser, against the emulators.
// Invented records only; nothing leaves the machine.
//
// (WIN-1, 19 Dec 2026: the terms are approved, so the preview below is now inert; see the note above the
// tests.) A founder with founder_preview/{uid}/edition = true saw the edition, before its terms were
// approved, as readers will once they are: open, at its real dates (QUIZ-2.2: 2 – 16 January 2027). The banners on /leaderboard, /rewards and the home
// feed, the /reading-program entry, the board page (empty), the terms page, and on a quiz they took
// before, the card's edition line, TAKE IT FOR THE EDITION (which sends nothing) and the "Edition
// points only" pill. The pill on every page turns it off; the /admin toggle turns it on. A reader,
// even one with the flag planted by an admin, and a signed-out visitor see none of it.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { generateKeyPairSync } from 'node:crypto';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

const app = adminApp('quiz-edition-preview');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const FOUNDER = FOUNDER_UIDS[0];
const READER = 'quiz21previewreader';
const SLUG = 'quiz21-preview-fixture';
const DAY = 86400000;
const FLAG = (uid) => `founder_preview/${uid}/edition`;

// QUIZ-2.2: the edition's real dates, as printed. Pinned here, never read back from the module.
const LABEL = '2 – 16 January 2027';
const OPENS = Date.UTC(2027, 0, 2);   // 00:00 London (GMT)

// ── /api/quiz, answered here by the real handler (as in edition-card.spec.mjs) ───────────────────
const FAKE = 'https://quiz21preview.test';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ENV = { NEXT_PUBLIC_FIREBASE_API_KEY: 'test-api-key', ANTHROPIC_API_KEY: 'stub', FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com', FIREBASE_PRIVATE_KEY: privateKey, FIREBASE_DATABASE_URL: FAKE };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200 });
  if (url.startsWith('https://identitytoolkit.googleapis.com/')) return realFetch(url.replace('https://identitytoolkit.googleapis.com/', 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/'), init);
  if (url.startsWith('https://api.anthropic.com/')) return new Response('{}', { status: 529 });
  if (url.startsWith(FAKE)) {
    const u = new URL(url);
    const { signal, ...rest } = init;
    return realFetch(`http://127.0.0.1:9000${u.pathname}?ns=${DB_NAMESPACE}${u.search ? `&${u.search.slice(1)}` : ''}`, { ...rest, headers: { ...(init.headers || {}), Authorization: 'Bearer owner' } });
  }
  return realFetch(input, init);
};

async function seed({ flags = [] } = {}) {
  const now = Date.now();
  const story = { title: 'Preview Fixture', author: 'Ada Fixture', authorUid: 'quiz21author', category: 'short', subcategory: '', published: true,
    publishAt: new Date(now - 3 * DAY).toISOString(), publishedAtMs: now - 3 * DAY, date: new Date(now - 3 * DAY).toDateString(), trailerQuote: 'A fixture line.', readTime: 3,
    cover: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#334"/></svg>')}`,
    quizMeta: { hasQuiz: true, attemptCount: 2 } };
  const body = `<p>${'Invented fixture text for the preview. '.repeat(20)}</p>`;
  const sub = { hardballPassed: true, attemptIndex: 1, mcqAnswers: [1, 1], essayAnswers: ['An essay answer long enough for the fixture, about the tide.'], mcqScore: 1, essayScore: 1, totalPercent: 66.66666666666667, tier: 'bronze', pointsAwarded: 25, evaluator: 'claude-sonnet-4-6', fallback: false, submittedAt: now - DAY };
  const taken = (uid) => ({
    [`quiz_submissions/${uid}/${SLUG}`]: sub, [`userStoryTiers/${uid}/${SLUG}`]: { tier: 'bronze', scorePct: 66.7, completedAt: now - DAY },
    [`storyReads/${SLUG}/${uid}`]: now - 60000, [`points/${uid}/total`]: 25,
  });
  await db.ref().set({
    cms_stories: { [SLUG]: { ...story, content: body } },
    cms_stories_index: { [SLUG]: { ...story, url: `/stories/${SLUG}`, quiz: { hasQuiz: true } } },
    story_bodies: { [SLUG]: { content: body } },
    cms_quizzes: { [SLUG]: {
      mode: 'story', approvedAt: 1, maxPoints: 50,
      hardball: { question: 'Fixture hardball question?', helperText: 'A fixture hint.' },
      mcqs: [{ question: 'Fixture question one?', options: ['Wrong one', 'Right one', 'Wrong two', 'Wrong three'] }, { question: 'Fixture question two?', options: ['Right two', 'Nope', 'No', 'Never'] }],
      essays: [{ question: 'Fixture essay?' }],
    } },
    cms_quiz_answers: { [SLUG]: { mcqs: [{ correctAnswer: 1 }, { correctAnswer: 0 }], hardball: { keywords: ['lantern', 'harbour'], minMatches: 2 }, essays: [{ keywordPool: ['tide'], requiredMatches: 1 }] } },
    // Every signed-in account here has a profile, or the profile-completion step opens over the page.
    users: { quiz21author: { displayName: 'Ada Fixture', username: 'adafixture' }, [FOUNDER]: { displayName: 'Founder Invented', username: 'founderinvented', createdAt: now - 90 * DAY }, [READER]: { displayName: 'Reader Invented', username: 'readerinvented', createdAt: now - 90 * DAY } },
  });
  await db.ref().update({ ...taken(FOUNDER), ...taken(READER), ...Object.fromEntries(flags.map((u) => [FLAG(u), true])) });
}

async function open(page, context, path, as) {
  const refused = [];
  const quiz = [];
  await context.route('**/*', (r) => { const h = new URL(r.request().url()).hostname; if (h === 'localhost' || h === '127.0.0.1') return r.continue(); refused.push(h); return r.abort(); });
  await context.route('**/api/hit**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"count":1,"counted":false}' }));
  await context.route('**/api/quiz', async (route) => {
    const req = route.request();
    quiz.push(JSON.parse(req.postData() || '{}').action);
    const request = new Request('https://calvaryscribblings.co.uk/api/quiz', {
      method: 'POST', body: req.postData(),
      headers: { 'Content-Type': 'application/json', Authorization: req.headers().authorization || '', 'CF-Connecting-IP': '203.0.113.22' },
    });
    const res = await handleQuiz({ request, env: ENV, waitUntil: () => {} }, { editions: [] });
    await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); localStorage.setItem('calvary_quiz_sound_muted', 'true'); } catch {} });
  await page.goto(path);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  if (as) await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(as));
  return { refused, quiz };
}
const text = (page) => page.evaluate(() => document.body.innerText);

// WIN-1 (19 Dec 2026): Ikenna read the terms in this preview and approved them. The shipped Winter entry is
// dated AND approved, so the preview is inert (previewEditionBoard answers null, the pill and the /admin
// toggle draw nothing) and everyone sees the real edition. What this spec drove before (the preview's
// banners, board, draft terms and the quiz card's edition line) can't be reached with the edition
// approved; the card's edition states are covered by edition-card.spec.mjs through the endpoint seam, and
// the gate for an unapproved edition by edition-gate.test.mjs on an unapproved copy.
const PROMOTER_LINE = 'The promoter is Calvary Media UK Ltd, 1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ.';
async function approvedTerms(page) {
  await page.goto('/leaderboard/winter-2026/terms');
  await expect(page.locator('[data-edition-terms="winter-2026"]')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('[data-terms-dark]')).toHaveCount(0);
  await expect(page.locator('[data-terms-draft]')).toHaveCount(0);
  const t = await text(page);
  expect(t).toContain(PROMOTER_LINE);
  expect(t).not.toContain('FOR IKENNA');
  expect(t).not.toContain('Nothing here yet');
  expect(t).toContain(`The Winter 2026 Edition runs ${LABEL}, London time.`);
}

test.describe('WIN-1: the terms approved, the preview inert', () => {
  for (const [who, as, flags] of [['a founder with the preview flag on', FOUNDER, [FOUNDER]], ['a reader, the flag planted on their account', READER, [READER]], ['signed out', null, []]]) {
    test(`${who}: the real board and the approved terms, no preview anywhere`, async ({ page, context }) => {
      await seed({ flags });
      await open(page, context, '/leaderboard/winter-2026', as);
      await expect(page.locator('[data-edition-board="winter-2026"]')).toBeVisible({ timeout: 180000 });
      await expect(page.locator('[data-edition-dark]')).toHaveCount(0);
      await page.waitForTimeout(1500);
      await expect(page.locator('[data-edition-preview]')).toHaveCount(0);
      await expect(page.locator('[data-edition-preview-pill]')).toHaveCount(0);
      await expect(page.getByText(/draft, founders only/i)).toHaveCount(0);
      await expect(page.getByRole('link', { name: /^the terms$/i })).toHaveCount(1);
      await approvedTerms(page);
    });
  }
});

// On the real calendar, signed out (so no token meets the moved clock).
test.describe('WIN-1, signed out, on the real calendar', () => {
  test.beforeEach(() => seed());
  test('24 December 2026, before the lead-in (26 December): no banner yet; the board and the terms are there', async ({ page, context }) => {
    await page.clock.setFixedTime(new Date(Date.UTC(2026, 11, 24, 12)));
    await open(page, context, '/leaderboard', null);
    await expect(page.locator('[data-program-banner]')).toBeVisible({ timeout: 180000 });
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-edition-button]')).toHaveCount(0);
    await page.goto('/leaderboard/winter-2026');
    await expect(page.locator('[data-edition-board="winter-2026"]')).toBeVisible({ timeout: 120000 });
    await approvedTerms(page);
  });
  test('5 January 2027, its fourth day: the banner points at it, Now on; the entry, the board and the terms', async ({ page, context }) => {
    await page.clock.setFixedTime(new Date(Date.UTC(2027, 0, 5, 12)));
    await open(page, context, '/leaderboard', null);
    expect(await page.evaluate(() => Date.now())).toBe(Date.UTC(2027, 0, 5, 12));
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toHaveText('Winter 2026 board →', { timeout: 180000 });
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toHaveAttribute('href', '/leaderboard/winter-2026');
    await expect(page.locator('[data-program-banner] [data-program-status]')).toHaveText('Now on');
    // (/rewards draws its banner for a signed-in reader; signed out, /leaderboard is the banner's page)
    await page.goto('/reading-program');
    await expect(page.locator('[data-edition-entry="winter-2026"]')).toContainText(`Winter 2026 — ${LABEL}.`, { timeout: 120000 });
    await page.goto('/leaderboard/winter-2026');
    await expect(page.locator('[data-edition-status]')).toHaveText('Now on', { timeout: 120000 });
    await approvedTerms(page);
  });
});
