// WIN-3 — the harness its two browser specs share: `next dev` on the auth and database emulators, invented
// records, and the REAL /api/story, /api/hit and /api/quiz answering in the test process with Claude stood in
// for. Everything off localhost is refused, in the page and here.
import { generateKeyPairSync } from 'node:crypto';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, DB_NAMESPACE } from '../series/harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';
import { onRequest as story } from '../../functions/api/story.js';
import { onRequestPost as hit } from '../../functions/api/hit.js';

// Shared by both specs in one worker, so neither closes it; it goes with the worker.
const app = adminApp('win3-harness');
export const db = getDatabase(app);
export const SLUG = 'quiz1-card-fixture';
export const R = 'win3cardreader';
export const DAY = 86400000;
export const WIDTHS = [360, 390, 820];

const FAKE = 'https://quiz1card.test';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ENV = { NEXT_PUBLIC_FIREBASE_API_KEY: 'test-api-key', ANTHROPIC_API_KEY: 'stub', FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com', FIREBASE_PRIVATE_KEY: privateKey, FIREBASE_DATABASE_URL: FAKE };
/** `hardball`: whether the stand-in passes the comprehension check. */
export const marker = { calls: 0, hardball: true };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200 });
  if (url.startsWith('https://identitytoolkit.googleapis.com/')) return realFetch(url.replace('https://identitytoolkit.googleapis.com/', 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/'), init);
  if (url.startsWith('https://api.anthropic.com/')) {
    marker.calls++;
    const essays = /Essay 1:/.test(JSON.parse(init.body).messages[0].content);
    return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input: essays ? { essays: [{ score: 1 }] } : { hardball: { passed: marker.hardball } } }] }), { status: 200 });
  }
  if (url.startsWith(FAKE)) {
    const u = new URL(url);
    const { signal, ...rest } = init;
    return realFetch(`http://127.0.0.1:9000${u.pathname}?ns=${DB_NAMESPACE}${u.search ? `&${u.search.slice(1)}` : ''}`, { ...rest, headers: { ...(init.headers || {}), Authorization: 'Bearer owner' } });
  }
  const { hostname } = new URL(url);
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') throw new Error('win3-harness: refused a call off this machine');
  return realFetch(input, init);
};

export const cover = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#334"/></svg>')}`;
export const record = (title, at, extra = {}) => ({ title, author: 'Ada Fixture', authorUid: 'quiz1author', category: 'short', subcategory: '', published: true, publishAt: new Date(at).toISOString(), publishedAtMs: at, date: new Date(at).toDateString(), trailerQuote: 'A fixture line.', readTime: 3, cover, ...extra });
/** Two months ago: in the archive whatever day this runs. */
export const LONG_AGO = Date.now() - 60 * DAY;

/** The one story: `at` when it was published; `more` is any other path. */
export async function seed({ at = Date.now(), more = {} } = {}) {
  const s = record('Card Fixture', at);
  const content = `<p>${'Invented fixture text for the quiz card. '.repeat(20)}</p>`.repeat(8);
  await db.ref().set({
    cms_stories: { [SLUG]: s }, cms_stories_index: { [SLUG]: { ...s, url: `/stories/${SLUG}`, quiz: { hasQuiz: true } } },
    story_bodies: { [SLUG]: { content } },
    cms_quizzes: { [SLUG]: { mode: 'story', approvedAt: 1, maxPoints: 50, hardball: { question: 'Fixture hardball question?', helperText: 'A fixture hint.' },
      mcqs: [{ question: 'Fixture question one?', options: ['Wrong one', 'Right one', 'Wrong two', 'Wrong three'] }], essays: [{ question: 'Fixture essay?' }] } },
    cms_quiz_answers: { [SLUG]: { mcqs: [{ correctAnswer: 1 }], hardball: { keywords: ['lantern'], minMatches: 1 }, essays: [{ keywordPool: ['tide'], requiredMatches: 1 }] } },
    users: { quiz1author: { displayName: 'Ada Fixture', username: 'adafixture' }, [R]: { displayName: 'Reader Fixture', username: 'readerfixture', createdAt: Date.now() - 90 * DAY } },
  });
  if (Object.keys(more).length) await db.ref().update(more);
}

/** What the page and the server are told is open. `state` is what each spec changes. */
export const state = { editions: [], storyDelay: 0 };
export const editionWindow = (from, to) => [{ id: 'winter-2026', opensAt: Date.now() + from * DAY, closesAt: Date.now() + to * DAY }];

// Every state that is ever on the page, however briefly.
const STATES = { ready: 'Begin Quiz', signIn: 'Sign in to take quiz', unread: 'Read the story first to unlock the quiz.', locked: 'The quiz opens with the story.' };

export async function open(page, context, { path = `/stories/${SLUG}`, seam = true } = {}) {
  const answer = async (route, handler) => {
    const req = route.request();
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.21' };
    if (req.headers().authorization) headers.Authorization = req.headers().authorization;
    const url = new URL(req.url());
    const pending = [];
    const res = await handler({ request: new Request(`https://calvaryscribblings.co.uk${url.pathname}${url.search}`, { method: 'POST', body: req.postData() || '{}', headers }), env: ENV, waitUntil: (p) => pending.push(p) });
    const body = await res.text();
    if (process.env.WIN3_LOG) console.log('LOG', url.pathname, (req.postData() || '').slice(0, 90), res.status, body.slice(0, 160));
    await Promise.allSettled(pending);
    await route.fulfill({ status: res.status, contentType: 'application/json', body });
  };
  const calls = [];
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (r) => r.abort());
  await context.route('**/api/story', async (r) => { if (state.storyDelay) await new Promise((ok) => setTimeout(ok, state.storyDelay)); await answer(r, story); });
  await context.route('**/api/hit**', (r) => { calls.push('hit'); return answer(r, hit); });
  await context.route('**/api/quiz', (r) => { calls.push(JSON.parse(r.request().postData() || '{}').action); return answer(r, (c) => handleQuiz(c, { editions: state.editions })); });
  await page.addInitScript(({ states, editions }) => {
    try { localStorage.setItem('cs_cookie_consent', 'accepted'); localStorage.setItem('calvary_quiz_sound_muted', 'true'); } catch {}
    if (editions) window.__QUIZ_EDITIONS__ = editions;
    window.__seen = [];
    const look = () => { const t = document.body?.textContent || ''; for (const [k, words] of Object.entries(states)) if (t.includes(words) && !window.__seen.includes(k)) window.__seen.push(k); };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  }, { states: STATES, editions: seam ? state.editions : null });
  await page.goto(path);
  return { calls };
}
export const seen = (page) => page.evaluate(() => window.__seen);
export async function signIn(page, uid = R) {
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 180000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(app).createCustomToken(uid));
}
/** Already signed in when the page opens. */
export async function openSignedIn(page, context, o) {
  const r = await open(page, context, { path: '/about', ...(o || {}) , ...(o?.path ? {} : { path: '/about' }) });
  await signIn(page);
  await page.waitForTimeout(500);
  r.calls.length = 0;
  await page.goto(o?.to || `/stories/${SLUG}`);
  return r;
}
