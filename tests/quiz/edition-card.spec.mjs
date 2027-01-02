// QUIZ-2 — THE QUIZ CARD DURING AN EDITION, and the counts it prints. A reader on a quiz they took
// before: the old result stays, the edition attempt is offered under it (Ikenna's rulings 16 and 17,
// pending, built as written), the review waits for it, and the attempt scores edition points only.
// Between editions the card asks the endpoint nothing extra. Same harness as card.spec.mjs: the real
// /api/quiz handler on the emulators, the marker stood in for, nothing off localhost.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const app = adminApp('quiz-edition-card');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const SLUG = 'quiz1-card-fixture';
const R = 'quiz2editionreader';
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

async function open(page, context, { pageEditions = null } = {}) {
  const refused = [];
  const calls = [];
  await context.route('**/*', (r) => { const h = new URL(r.request().url()).hostname; if (h === 'localhost' || h === '127.0.0.1') return r.continue(); refused.push(h); return r.abort(); });
  await context.route('**/api/hit**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"count":1,"counted":false}' }));
  await context.route('**/api/quiz', async (route) => {
    const req = route.request();
    calls.push(JSON.parse(req.postData() || '{}').action);
    const request = new Request('https://calvaryscribblings.co.uk/api/quiz', {
      method: 'POST', body: req.postData(),
      headers: { 'Content-Type': 'application/json', Authorization: req.headers().authorization || '', 'CF-Connecting-IP': '203.0.113.21' },
    });
    const res = await handleQuiz({ request, env: ENV, waitUntil: () => {} }, { editions });
    await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  await page.addInitScript(() => { try { localStorage.setItem('cs_cookie_consent', 'accepted'); localStorage.setItem('calvary_quiz_sound_muted', 'true'); } catch {} });
  // The card's edition clock (app/lib/editionSeam.js: emulator builds on localhost only).
  if (pageEditions) await page.addInitScript((e) => { window.__QUIZ_EDITIONS__ = e; }, pageEditions);
  await page.goto(`/stories/${SLUG}`);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(R));
  return { refused, calls };
}

const SUBMITTED = (now) => ({ hardballPassed: true, attemptIndex: 1, mcqAnswers: [1, 1], essayAnswers: ['An essay answer long enough for the fixture, about the tide.'], mcqScore: 1, essayScore: 1, totalPercent: 66.66666666666667, tier: 'bronze', pointsAwarded: 25, evaluator: 'claude-sonnet-4-6', fallback: false, submittedAt: now - DAY });
async function seedTaken() {
  await seed({ read: true });
  const now = Date.now();
  await db.ref().update({
    [`quiz_submissions/${R}/${SLUG}`]: SUBMITTED(now),
    [`userStoryTiers/${R}/${SLUG}`]: { tier: 'bronze', scorePct: 66.7, completedAt: now - DAY },
    [`quizAttemptCounted/${R}/${SLUG}`]: true,
    [`points/${R}/total`]: 25,
  });
}
const windowNow = () => [{ id: 'winter-2026', opensAt: Date.now() - DAY, closesAt: Date.now() + DAY }];
const OUT = process.env.MEASURE_OUT;
const geometry = (page) => page.evaluate(() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width) }; };
  const card = document.querySelector('[data-quiz-state="D"]');
  const btn = [...document.querySelectorAll('button')].find((b) => /take it for the edition/i.test(b.textContent));
  const pill = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Edition points only');
  // QUIZ-2.1 item 4: the header row the pill sits in, and the title before it.
  const row = pill && pill.parentElement;
  const title = row && [...row.children].find((c) => c.textContent.trim() === 'Take the Quiz');
  const cs = card && getComputedStyle(card);
  return { innerWidth, scrollWidth: document.scrollingElement.scrollWidth, card: box(card), cardPadding: cs ? [cs.paddingLeft, cs.paddingRight] : null, row: box(row), rowChildren: row ? [...row.children].map((c) => ({ text: c.textContent.trim(), ...box(c), height: Math.round(c.getBoundingClientRect().height) })) : null, title: box(title), button: box(btn), pill: box(pill), line: box(document.querySelector('[data-edition-attempt] p')) };
});

for (const [w, h] of [[390, 844], [1024, 768]]) {
  test(`at ${w}: a quiz taken before, during an edition — the old result, the edition attempt under it, the pill, the review waiting; then the attempt, for edition points only`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await seedTaken();
    editions = windowNow();
    const { calls } = await open(page, context, { pageEditions: editions });
    const D = page.locator('[data-quiz-state="D"]');
    await expect(D).toBeVisible({ timeout: 180000 });
    await expect(D.getByText('Bronze', { exact: true })).toBeVisible();
    await expect(D.getByText('Your Winter edition attempt is open.')).toBeVisible();
    await expect(D.getByText('Edition points only', { exact: true })).toBeVisible();
    await expect(D.getByText('Up to 50 Scribbles')).toHaveCount(0);
    await expect(page.locator('[data-review-pending]')).toHaveText('The answers show once you’ve taken this quiz for the edition.');
    await expect(page.getByText('Where you slipped')).toHaveCount(0);
    const g = await geometry(page);
    expect(g.scrollWidth, `no sideways scroll at ${w}`).toBeLessThanOrEqual(g.innerWidth);
    expect(g.button.left).toBeGreaterThanOrEqual(g.card.left);
    expect(g.button.right).toBeLessThanOrEqual(g.card.right);
    expect(g.button.right).toBeLessThanOrEqual(w);
    if (OUT) writeFileSync(`${OUT}-card-${w}.json`, JSON.stringify(g, null, 2));
    await D.getByRole('button', { name: /take it for the edition/i }).click();
    await page.getByText('I understand — begin').click();
    await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
    await page.getByText('Check my answer').click();
    await expect(page.getByText('Comprehension Check Passed')).toBeVisible();
    await page.getByText('Right one', { exact: true }).click();
    await page.getByText('Right two', { exact: true }).click();
    await page.getByPlaceholder('Write your answer here…').last().fill('An essay answer long enough for the fixture, about the tide.');
    await page.getByText('Submit Quiz').click();
    await expect(page.getByText(/\+\d+ edition points/)).toBeVisible({ timeout: 60000 });
    await expect(page.locator('[data-quiz-overlay="result"]').getByText(/Scribbles/)).toHaveCount(0);
    await page.getByText('Skip', { exact: true }).click();
    // Scored for the edition only: the all-time record and the points total are untouched.
    expect((await db.ref(`points/${R}/total`).get()).val()).toBe(25);
    expect((await db.ref(`quiz_submissions/${R}/${SLUG}/pointsAwarded`).get()).val()).toBe(25);
    expect((await db.ref(`editions/winter-2026/scores/${R}/points`).get()).val()).toBe(50);
    // The attempt used: the line goes, the review comes.
    await expect(page.getByText('Your Winter edition attempt is open.')).toHaveCount(0);
    await expect(page.getByText('Where you slipped')).toBeVisible({ timeout: 30000 });
    expect(calls.filter((c) => c === 'status').length).toBeGreaterThan(0);
  });
}

test('between editions the card is as it was, and asks the endpoint nothing about editions', async ({ page, context }) => {
  await seedTaken();
  editions = [];
  await page.addInitScript(() => { window.__QUIZ_EDITIONS__ = []; });   // the page too: the real calendar has editions in it
  const { calls } = await open(page, context);
  const D = page.locator('[data-quiz-state="D"]');
  await expect(D).toBeVisible({ timeout: 180000 });
  await expect(page.getByText('Where you slipped')).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('Your Winter edition attempt is open.')).toHaveCount(0);
  await expect(page.getByText('Edition points only')).toHaveCount(0);
  expect(calls.filter((c) => c === 'status')).toEqual([]);
});

test('the ready line and the questions heading count the quiz\'s own questions (this quiz: 2 and 1, not 10 and 2)', async ({ page, context }) => {
  await seed({ read: true });
  await open(page, context);
  await expect(page.getByText('2 questions + 1 essay. One attempt. Test your close reading.')).toBeVisible({ timeout: 180000 });
  await page.getByText('Begin Quiz', { exact: true }).click();
  await page.getByText('I understand — begin').click();
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
  await page.getByText('Check my answer').click();
  await expect(page.getByText('2 Multiple Choice', { exact: true })).toBeVisible();
  await expect(page.getByText('10 Multiple Choice')).toHaveCount(0);
});
