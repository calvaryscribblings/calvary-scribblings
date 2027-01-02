// QUIZ-1 — THE QUIZ CARD ON THE ENDPOINT. A reader takes a whole quiz on a story page: locked until the
// read ledger has them, the guidelines, the hardball, the questions, the result, and the review, with
// every mark and every write made by functions/api/quiz.js. Invented records only; nothing leaves the
// machine (the marker is stood in for, every browser request off localhost is refused).
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { generateKeyPairSync } from 'node:crypto';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const app = adminApp('quiz-card');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const SLUG = 'quiz1-card-fixture';
const R = 'quiz1cardreader';
const DAY = 86400000;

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

async function seed({ read = false } = {}) {
  const now = Date.now();
  const story = { title: 'Card Fixture', author: 'Ada Fixture', authorUid: 'quiz1author', category: 'short', subcategory: '', published: true,
    publishAt: new Date(now).toISOString(), publishedAtMs: now, date: new Date(now).toDateString(), trailerQuote: 'A fixture line.', readTime: 3,
    cover: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#334"/></svg>')}`,
    quizMeta: { hasQuiz: true, attemptCount: 2 } };
  const body = `<p>${'Invented fixture text for the quiz card. '.repeat(20)}</p>`;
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
    users: { quiz1author: { displayName: 'Ada Fixture', username: 'adafixture' }, [R]: { displayName: 'Reader Quiz', username: 'readerquiz', createdAt: now - 90 * DAY } },
    ...(read ? { storyReads: { [SLUG]: { [R]: now - 60000 } } } : {}),
  });
}

async function open(page, context) {
  const refused = [];
  await context.route('**/*', (r) => { const h = new URL(r.request().url()).hostname; if (h === 'localhost' || h === '127.0.0.1') return r.continue(); refused.push(h); return r.abort(); });
  await context.route('**/api/hit**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"count":1,"counted":false}' }));
  await context.route('**/api/quiz', async (route) => {
    const req = route.request();
    const request = new Request('https://calvaryscribblings.co.uk/api/quiz', {
      method: 'POST', body: req.postData(),
      headers: { 'Content-Type': 'application/json', Authorization: req.headers().authorization || '', 'CF-Connecting-IP': '203.0.113.21' },
    });
    const res = await handleQuiz({ request, env: ENV, waitUntil: () => {} }, { editions });
    await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); localStorage.setItem('calvary_quiz_sound_muted', 'true'); } catch {} });
  await page.goto(`/stories/${SLUG}`);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(R));
  return { refused };
}
const card = (page) => page.getByText('Begin Quiz', { exact: true });

test.beforeEach(() => { marker.mode = 'ok'; marker.calls = 0; editions = []; });

test('locked until the read ledger has the reader; then the whole quiz, marked and saved by /api/quiz, and the review', async ({ page, context }) => {
  await seed({ read: false });
  const { refused } = await open(page, context);
  await expect(page.getByText('Read the story first to unlock the quiz.')).toBeVisible({ timeout: 180000 });
  // /api/hit claims the ledger entry; the card opens in place, no reload.
  await db.ref(`storyReads/${SLUG}/${R}`).set(Date.now());
  await card(page).click();
  await page.getByText('I understand — begin').click();
  await expect(page.getByText('Fixture hardball question?')).toBeVisible();
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
  await page.getByText('Check my answer').click();
  await expect(page.getByText('Comprehension Check Passed')).toBeVisible();
  await page.getByText('Right one', { exact: true }).click();
  await page.getByText('Nope', { exact: true }).click();                 // one wrong, for the review
  await page.getByPlaceholder('Write your answer here…').last().fill('An essay answer long enough for the fixture, about the tide.');
  const lit = () => page.evaluate(() => localStorage.getItem('island_lit'));
  expect(await lit(), 'nothing is lit by a quiz not yet marked').toBeNull();
  await page.getByText('Submit Quiz').click();
  await page.getByText('Skip', { exact: true }).click({ timeout: 60000 });
  expect(await lit(), 'ISLAND-1: a marked quiz lights the quizzes').toBe('quizzes');
  // Saved by the server, in the card's old shapes.
  const sub = (await db.ref(`quiz_submissions/${R}/${SLUG}`).get()).val();
  expect([sub.hardballPassed, sub.mcqScore, sub.essayScore, sub.tier, sub.pointsAwarded]).toEqual([true, 1, 1, 'bronze', 25]);
  expect((await db.ref(`points/${R}/total`).get()).val()).toBe(25);
  expect((await db.ref(`cms_stories/${SLUG}/quizMeta/attemptCount`).get()).val()).toBe(3);
  expect(marker.calls).toBe(2);
  // The review: the correct option, from /api/quiz, for this reader's finished attempt.
  await expect(page.getByText('Where you slipped')).toBeVisible();
  await expect(page.getByText('Right two', { exact: true })).toBeVisible();
  await expect(page.getByText('Begin Quiz', { exact: true })).toHaveCount(0);
  // Only the card's own font stylesheet tried to leave the machine (and was refused).
  expect(refused.filter((h) => h !== 'fonts.googleapis.com' && h !== 'fonts.gstatic.com')).toEqual([]);
});

test('while an edition is open and the marker is down: the try is not used, the card says so, and the next try goes through', async ({ page, context }) => {
  await seed({ read: true });
  editions = [{ id: 'card-edition', opensAt: Date.now() - DAY, closesAt: Date.now() + DAY }];
  await open(page, context);
  await card(page).click({ timeout: 180000 });
  await page.getByText('I understand — begin').click();
  marker.mode = 'down';
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
  await page.getByText('Check my answer').click();
  await expect(page.locator('[data-hardball-notice]')).toContainText('Your try wasn’t used');
  expect((await db.ref(`quiz_attempts/${R}/${SLUG}`).get()).val()).toBeNull();
  marker.mode = 'ok';
  await page.getByText('Check my answer').click();
  await expect(page.getByText('Comprehension Check Passed')).toBeVisible();
  expect((await db.ref(`quiz_attempts/${R}/${SLUG}/tries`).get()).val()).toBe(1);
});
