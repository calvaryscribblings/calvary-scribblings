// QUIZ-1 GO — THE QUIZ'S OVERLAYS SIT ABOVE THE STORY BAR. At 390, 430 and 1024, with the story bar
// SHOWN (forced, transition off, so neither the viewport nor the scroll history decides it), the browser
// is asked what is on top: at the bar's own strip inside each full-screen overlay, and at the controls.
//
// Why: the story page's wrapper (.story-fade-in) runs a fill-forwards opacity animation, which makes it
// a stacking context; the quiz's fixed overlays inside it lost to the bar (z 999, in <body>), and the bar
// covered the result's Skip at every width (measured 29 Nov on dafb47f1 and on 4a2abddf). The overlays
// now render into <body> (app/components/QuizCard.js toBody). Same harness as card.spec.mjs.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { generateKeyPairSync } from 'node:crypto';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, closeApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const app = adminApp('quiz-stacking');
const db = getDatabase(app);
test.afterAll(() => closeApp(app));

const SLUG = 'quiz1-card-fixture';
const R = 'quiz1stackreader';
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
    publishAt: new Date(now - 3 * DAY).toISOString(), publishedAtMs: now - 3 * DAY, date: new Date(now - 3 * DAY).toDateString(), trailerQuote: 'A fixture line.', readTime: 3,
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

/** What is on top, with the bar shown: at each point of the target, and (for an overlay) at the bar's strip. */
async function onTop(page, text, { overlay = false } = {}) {
  return page.evaluate(({ text, overlay }) => {
    const bar = document.querySelector('[data-story-bar]');
    bar.style.transition = 'none';
    bar.setAttribute('data-state', 'shown');
    const br = bar.getBoundingClientRect();
    const el = [...document.querySelectorAll('button, div, p, span, h3, h4')].find((n) => n.children.length === 0 && n.textContent.trim() === text);
    if (!el) return { missing: text };
    const who = (x, y) => { const t = document.elementFromPoint(x, y); return !t ? 'none' : (t === el || el.contains(t)) ? 'self' : bar.contains(t) ? 'BAR' : t.closest('[data-quiz-overlay]') ? 'overlay' : `other:${t.tagName.toLowerCase()}`; };
    const r = el.getBoundingClientRect();
    const out = { barBottom: Math.round(br.bottom), top: Math.round(r.top), control: [who(r.left + r.width / 2, r.top + r.height / 2), who(r.left + 3, r.top + 3), who(r.right - 3, r.top + 3)] };
    if (overlay) out.atBar = [who(4, br.top + br.height / 2), who(innerWidth / 2, br.top + br.height / 2), who(innerWidth - 4, br.top + br.height / 2)];
    return out;
  }, { text, overlay });
}
const clean = (r) => [...(r.control || []), ...(r.atBar || [])].every((h) => h === 'self' || h === 'overlay');

for (const [w, h] of [[390, 844], [430, 932], [1024, 768]]) {
  test(`at ${w}: with the story bar shown, every quiz overlay and its controls are on top`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await seed({ read: true });
    await open(page, context);
    await page.getByText('Begin Quiz', { exact: true }).click({ timeout: 180000 });
    await page.getByText('I understand — begin').waitFor();
    const guidelines = await onTop(page, 'I understand — begin', { overlay: true });
    expect(clean(guidelines), `guidelines at ${w}: ${JSON.stringify(guidelines)}`).toBe(true);
    await page.getByText('I understand — begin').click();
    await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
    await page.getByText('Check my answer').click();
    await expect(page.getByText('Comprehension Check Passed')).toBeVisible();
    await page.getByText('Right one', { exact: true }).click();
    await page.getByText('Nope', { exact: true }).click();
    await page.getByPlaceholder('Write your answer here…').last().fill('An essay answer long enough for the fixture, about the tide.');
    await page.getByText('Submit Quiz').click();
    await page.getByText('Skip', { exact: true }).waitFor({ timeout: 60000 });
    const skip = await onTop(page, 'Skip', { overlay: true });
    expect(clean(skip), `result animation at ${w}: ${JSON.stringify(skip)}`).toBe(true);
    // A real click, no force: nothing may intercept it.
    await page.getByText('Skip', { exact: true }).click({ timeout: 10000 });
    await expect(page.getByText('Where you slipped')).toBeVisible();
  });
}
