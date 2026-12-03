// QUIZ-2.1 — THE FOUNDER PREVIEW OF THE WINTER 2026 EDITION, in a browser, against the emulators.
// Invented records only; nothing leaves the machine.
//
// A founder with founder_preview/{uid}/edition = true sees the edition, before its terms are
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

test.describe('a founder with the edition preview on', () => {
  test.beforeEach(() => seed({ flags: [FOUNDER] }));

  test('the banners: /leaderboard, /rewards, the home feed, and the /reading-program entry, open, at the real dates', async ({ page, context }) => {
    const label = LABEL;
    await open(page, context, '/leaderboard', FOUNDER);
    await expect(page.locator('[data-edition-preview-pill]')).toBeVisible({ timeout: 180000 });
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toHaveText('Winter 2026 board →');
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toHaveAttribute('href', '/leaderboard/winter-2026');
    await expect(page.locator('[data-program-banner] [data-program-status]')).toHaveText('Now on');
    await page.goto('/rewards');
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toHaveText('Winter 2026 board →', { timeout: 120000 });
    await expect(page.locator('[data-program-banner]')).toContainText('3 prize places');
    // QUIZ-2.2: Winter's own line, not the summer board's Scribbles sentence.
    await expect(page.locator('[data-program-banner]')).toContainText('Every approved quiz counts, once each, for this edition. Quiz points only. 3 prize places, £100 in total.');
    await expect(page.locator('[data-program-banner]')).not.toContainText('Scribbles you earn');
    await page.goto('/public-library');
    await expect(page.locator('[data-program-banner] [data-edition-button]')).toContainText('View standings', { timeout: 120000 });
    await expect(page.locator('[data-program-banner]')).toContainText(`3 prize places · £100 total · ${label}`);
    await page.goto('/reading-program');
    await expect(page.locator('[data-edition-entry="winter-2026"]')).toContainText(`Winter 2026 — ${label}. Quiz points only; 3 places, £100 shared, for Gold and Platinum members. The terms.`, { timeout: 120000 });
  });

  test('the board page, empty, and the terms, at the real dates', async ({ page, context }) => {
    const label = LABEL;
    await open(page, context, '/leaderboard/winter-2026', FOUNDER);
    await expect(page.locator('[data-edition-preview]')).toBeVisible({ timeout: 180000 });
    await expect(page.locator('[data-edition-status]')).toHaveText('Now on');
    await expect(page.locator('[data-edition-board]')).toContainText(label);
    await expect(page.locator('[data-edition-empty]')).toHaveText('No scores yet.');
    await page.getByRole('link', { name: /the terms \(draft, founders only\)/i }).click({ timeout: 15000 });
    await expect(page.locator('[data-terms-draft]')).toBeVisible({ timeout: 60000 });
    const terms = await text(page);
    expect(terms).toContain(`The Winter 2026 Edition runs ${label}, London time.`);
    expect(terms).toContain('Prizes are for readers aged 18 or over, in any country.');
    expect(terms).toContain('within seven days of the close');
    expect(terms).toContain('FOR IKENNA TO ADD');
  });

  for (const [w, h] of [[390, 844], [1024, 768]]) {
    test(`at ${w}: a quiz they took — the edition line, the pill, the review waiting; TAKE IT FOR THE EDITION sends nothing`, async ({ page, context }) => {
      await page.setViewportSize({ width: w, height: h });
      const { quiz } = await open(page, context, `/stories/${SLUG}`, FOUNDER);
      const D = page.locator('[data-quiz-state="D"]');
      await expect(D).toBeVisible({ timeout: 180000 });
      await expect(D.getByText('Your Winter edition attempt is open.')).toBeVisible();
      await expect(D.getByText('Edition points only', { exact: true })).toBeVisible();
      await expect(D.getByText('Up to 50 Scribbles')).toHaveCount(0);
      await expect(page.locator('[data-review-pending]')).toBeVisible();
      await page.waitForTimeout(1500);
      expect(quiz.filter((a) => a === 'status'), 'nothing asked about editions').toEqual([]);
      const before = quiz.length;
      await D.getByRole('button', { name: /take it for the edition/i }).click();
      await page.waitForTimeout(1500);
      expect(quiz.length, 'the button sent nothing').toBe(before);
      await expect(page.getByText('I understand — begin')).toHaveCount(0);
      await expect(D).toBeVisible();
    });
  }

  test('QUIZ-2.2: a quiz taken today, before the real opening (2 January), holds its edition attempt', async ({ page, context }) => {
    expect(Date.now()).toBeLessThan(OPENS);
    await db.ref(`quiz_submissions/${FOUNDER}/${SLUG}/submittedAt`).set(Date.now() - 60000);
    const { quiz } = await open(page, context, `/stories/${SLUG}`, FOUNDER);
    const D = page.locator('[data-quiz-state="D"]');
    await expect(D).toBeVisible({ timeout: 180000 });
    await expect(D.getByText('Your Winter edition attempt is open.')).toBeVisible({ timeout: 30000 });
    await expect(D.getByText('Edition points only', { exact: true })).toBeVisible();
    expect(quiz.filter((a) => a === 'status')).toEqual([]);
  });

  test('TURN OFF on the pill: every surface goes back to what readers see', async ({ page, context }) => {
    await open(page, context, '/leaderboard/winter-2026', FOUNDER);
    await expect(page.locator('[data-edition-preview]')).toBeVisible({ timeout: 180000 });
    await page.locator('[data-edition-preview-pill]').getByRole('button', { name: 'TURN OFF' }).click();
    await expect(page.locator('[data-edition-dark]')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('[data-edition-preview-pill]')).toHaveCount(0);
    expect((await db.ref(FLAG(FOUNDER)).get()).exists()).toBe(false);
  });
});

test.describe('a founder with the preview off', () => {
  test.beforeEach(() => seed());
  test('sees what readers see; the /admin toggle turns it on, on the account', async ({ page, context }) => {
    await open(page, context, '/leaderboard/winter-2026', FOUNDER);
    await expect(page.locator('[data-edition-dark]')).toBeVisible({ timeout: 180000 });
    await page.goto('/leaderboard');
    await expect(page.locator('[data-program-banner]')).toBeVisible({ timeout: 120000 });
    await expect(page.locator('[data-edition-button]')).toHaveCount(0);
    await page.goto('/admin');
    const toggle = page.locator('[data-edition-preview-toggle]');
    await expect(toggle.getByRole('button', { name: 'TURN THE PREVIEW ON' })).toBeVisible({ timeout: 120000 });
    await toggle.getByRole('button', { name: 'TURN THE PREVIEW ON' }).click();
    await expect(toggle.getByRole('button', { name: 'TURN THE PREVIEW OFF' })).toBeVisible({ timeout: 30000 });
    expect((await db.ref(FLAG(FOUNDER)).get()).val()).toBe(true);
    await page.goto('/leaderboard/winter-2026');
    await expect(page.locator('[data-edition-preview]')).toBeVisible({ timeout: 120000 });
  });
});

for (const [who, as] of [['a reader, even with the flag planted on their account', READER], ['signed out', null]]) {
  test.describe(who, () => {
    test.beforeEach(() => seed({ flags: [READER] }));
    test('sees none of it: no pill, no banner button, no entry, the dark board and terms, the card as it was', async ({ page, context }) => {
      await open(page, context, '/leaderboard', as);
      await expect(page.locator('[data-program-banner]')).toBeVisible({ timeout: 180000 });
      await page.waitForTimeout(2000);
      await expect(page.locator('[data-edition-button]')).toHaveCount(0);
      await expect(page.locator('[data-edition-preview-pill]')).toHaveCount(0);
      await page.goto('/reading-program');
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 120000 });
      await page.waitForTimeout(1500);
      await expect(page.locator('[data-edition-entry="winter-2026"]')).toHaveCount(0);
      await page.goto('/leaderboard/winter-2026');
      await expect(page.locator('[data-edition-dark]')).toBeVisible({ timeout: 120000 });
      await page.goto('/leaderboard/winter-2026/terms');
      await expect(page.locator('[data-terms-dark]')).toBeVisible({ timeout: 120000 });
      if (as) {
        await page.goto(`/stories/${SLUG}`);
        const D = page.locator('[data-quiz-state="D"]');
        await expect(D).toBeVisible({ timeout: 180000 });
        await page.waitForTimeout(1500);
        await expect(page.getByText('Your Winter edition attempt is open.')).toHaveCount(0);
        await expect(page.getByText('Edition points only')).toHaveCount(0);
        await expect(page.locator('[data-review-pending]')).toHaveCount(0);
      }
    });
  });
}

// QUIZ-2.2 — INSIDE THE WINDOW, signed out, the gate still holds. The page's clock is set to 5 January
// 2027 (the edition's fourth day): the dates alone would put Winter on every banner, open, and only
// the unapproved terms keep it off. Signed out, so no token meets the moved clock.
test.describe('signed out on 5 January 2027, the terms unapproved', () => {
  test.beforeEach(() => seed());
  test('no banner button, no Reading Program entry, the dark board and terms', async ({ page, context }) => {
    await page.clock.setFixedTime(new Date(Date.UTC(2027, 0, 5, 12)));
    await open(page, context, '/leaderboard', null);
    await expect(page.locator('[data-program-banner]')).toBeVisible({ timeout: 180000 });
    expect(await page.evaluate(() => Date.now())).toBe(Date.UTC(2027, 0, 5, 12));
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-edition-button]')).toHaveCount(0);
    await expect(page.locator('[data-program-banner] [data-program-status]')).toHaveCount(0);
    await page.goto('/rewards');
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-edition-button]')).toHaveCount(0);
    await page.goto('/reading-program');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 120000 });
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-edition-entry="winter-2026"]')).toHaveCount(0);
    await page.goto('/leaderboard/winter-2026');
    await expect(page.locator('[data-edition-dark]')).toBeVisible({ timeout: 120000 });
    await page.goto('/leaderboard/winter-2026/terms');
    await expect(page.locator('[data-terms-dark]')).toBeVisible({ timeout: 120000 });
  });
});
