// QUIZ-1 — THE QUIZ ENDPOINT. Marking moves to the server.
//
//   POST /api/quiz      Authorization: Bearer <Firebase ID token>
//   { action: 'status' | 'hardball' | 'submit' | 'review', slug, … }
//
// The contract the website's quiz card and the app both build against is docs/QUIZZES.md. In short:
//
//   · WHO. The uid comes from the verified ID token and nowhere else.
//   · THE GATE. A reader with no storyReads/{slug}/{uid} entry is refused (403 unread). /api/hit
//     claims that entry once the reader has really started the story (12 s or 25% on the story
//     page, the first page turn in the reader).
//   · THE QUIZ. Loaded here: the questions from cms_quizzes/{slug}, the answers from
//     cms_quiz_answers/{slug} (founders and the server only). Nothing a client sends is a question,
//     a keyword, an answer key or a try count.
//   · THE ATTEMPT. Tracked here, in quiz_attempts/{uid}/{slug}: the hardball's two tries, then the
//     main questions. One attempt per story; while an edition is open, one edition attempt per quiz
//     as well (app/lib/quizAttempt.js has the rules).
//   · THE MARKING. Multiple choice against the answer key; the hardball and the essays by the
//     marker (./_quizMarker.js), with this endpoint's own questions. While an edition is open there
//     is no keyword fallback: if the marker fails, nothing is written and the try isn't used.
//   · THE WRITE. One update: the submission, the tier, the points total and its history line, the
//     attempt count, and while an edition is open the edition attempt and the reader's edition
//     score. The shapes are exactly the ones the quiz card wrote before (docs/QUIZZES.md §3), so the
//     badge engine and scripts/leaderboard-audit.mjs read them unchanged.
//
// It replaces the card's direct writes and folds in /api/record-attempt (the attempt count is in the
// same update now). /api/evaluate-quiz and /api/record-attempt were retired in QUIZ-1 GO (29 Nov 2026),
// once the rules had closed the client writes.
import { verifyIdToken, mintAccessToken, SCOPES, dbBase, FIREBASE_TIMEOUT_MS } from './bookstore/_lib.js';
import { bearerOf } from './_ledger.js';
import { consume, limitResponse } from './_ratelimit.js';
import { EVAL_CAPS, MARKER_MODEL, buildHardballPrompt, buildEssaysPrompt, callMarker, MarkerError, stripHtml } from './_quizMarker.js';
import { markerFailed, siteCapReached } from './_quizAlerts.js';
import { readStoryBody } from './_story-body.js';
import { isId } from '../../app/lib/ids.js';
import { isReaderCollection } from '../../app/lib/readerCollection.js';
import { QUIZ_EDITIONS, openEdition, rankKey } from '../../app/lib/quizEditions.js';
import { asList, splitQuiz } from '../../app/lib/quizSplit.js';
import { readCounts, availability, canAttempt, checkMainAnswers, scoreMain, historyDescription, retakeDescription, allTimePayment, HARDBALL_TRIES, ANSWER_MAX_CHARS } from '../../app/lib/quizAttempt.js';
import { grantFor } from '../../app/lib/storyAccess.js';
import { effectiveTier } from '../../app/lib/membership.js';
import { giftGrantPath, isGiftGrant } from '../../app/lib/gifts.js';
import { scoreHardball, scoreEssay } from '../../app/lib/quizScoring.js';

const ACTIONS = ['status', 'hardball', 'submit', 'review'];
/** A reader's quiz writes are serialised by a short lease, never held across a marker call. */
const LOCK_MS = 15_000;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const fail = (status, code, error) => json({ error, code }, status);

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
/** Firebase-style push id: sorts by the millisecond it was minted, then at random. */
export function pushId(now) {
  let ts = now; const head = new Array(8);
  for (let i = 7; i >= 0; i--) { head[i] = PUSH_CHARS.charAt(ts % 64); ts = Math.floor(ts / 64); }
  const rand = new Uint8Array(12); crypto.getRandomValues(rand);
  let id = head.join('');
  for (let i = 0; i < 12; i++) id += PUSH_CHARS.charAt(rand[i] % 64);
  return id;
}

// ── the database, as the service account ──────────────────────────────────────────────────
function database(env, token) {
  const base = dbBase(env);
  const auth = { Authorization: `Bearer ${token}` };
  const url = (path, q = '') => `${base}/${path}.json${q}`;
  return {
    token,
    async get(path, { shallow = false, etag = false } = {}) {
      const res = await fetch(url(path, shallow ? '?shallow=true' : ''), {
        headers: etag ? { ...auth, 'X-Firebase-ETag': 'true' } : auth, signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`read ${res.status}`);
      const val = await res.json();
      return etag ? { val, etag: res.headers.get('ETag') || res.headers.get('etag') } : val;
    },
    async put(path, value, ifMatch) {
      return fetch(url(path), {
        method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json', ...(ifMatch ? { 'if-match': ifMatch } : {}) },
        body: JSON.stringify(value), signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
      });
    },
    async patch(updates) {
      const res = await fetch(`${base}/.json`, {
        method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(updates), signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`write ${res.status}`);
    },
  };
}

/** Take the reader's lease, or null if another call of theirs holds it. */
async function lease(db, uid, now) {
  const path = `quiz_locks/${uid}`;
  const cur = await db.get(path, { etag: true });
  if (cur.val && Number(cur.val.until) > now) return null;
  if (!cur.etag) throw new Error('lock read carried no ETag');
  const id = pushId(now);
  const put = await db.put(path, { until: now + LOCK_MS, id }, cur.etag);
  if (put.status === 412) return null;
  if (!put.ok) throw new Error(`lock ${put.status}`);
  return async () => {
    try {
      const mine = await db.get(path, { etag: true });
      if (mine.val?.id === id && mine.etag) await db.put(path, null, mine.etag);
    } catch { /* it expires on its own */ }
  };
}

// ── what one call needs to know ───────────────────────────────────────────────────────────
async function load(db, uid, slug, edition) {
  const reads = {
    story: db.get(`cms_stories_index/${slug}`),
    retired: db.get(`cms_stories_retired/${slug}`, { shallow: true }),
    quiz: db.get(`cms_quizzes/${slug}`),
    answers: db.get(`cms_quiz_answers/${slug}`),
    read: db.get(`storyReads/${slug}/${uid}`),
    ...person(db, uid, slug, edition),
  };
  const keys = Object.keys(reads);
  const vals = await Promise.all(Object.values(reads));
  return Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
}
/** The reader's own records for this quiz: re-read under the lease before anything is written. */
function person(db, uid, slug, edition) {
  const r = {
    submission: db.get(`quiz_submissions/${uid}/${slug}`),
    attempt: db.get(`quiz_attempts/${uid}/${slug}`),
    counted: db.get(`quizAttemptCounted/${uid}/${slug}`),
    reset: db.get(`quiz_resets/${uid}/${slug}`),      // ruling 1: what a founder reset left to replace or keep
  };
  if (edition) {
    r.editionAttempt = db.get(`editions/${edition.id}/attempts/${uid}/${slug}`);
    r.editionReset = db.get(`editions/${edition.id}/resets/${uid}/${slug}`);
    r.editionScore = db.get(`editions/${edition.id}/scores/${uid}`);
  }
  return r;
}
async function reload(db, uid, slug, edition) {
  const r = person(db, uid, slug, edition);
  const keys = Object.keys(r);
  const vals = await Promise.all(Object.values(r));
  return Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
}

/**
 * WIN-3, ruling 87: may this reader take this quiz, and is the story locked to them? The membership and the
 * gift are read, as /api/story reads them, only when nothing already in hand settles it. THROWS if that read
 * fails: the caller answers 502, because "you haven't read it" would be a guess.
 */
async function gate(db, uid, slug, c, now, { wantLocked }) {
  if (inProgress(c.attempt)) return { read: true, locked: false };       // begun: it can always be finished
  const open = (access) => readCounts({ story: c.story, readAt: c.read, access });
  let access = grantFor(c.story, { tier: 'free', now }).access;
  if (access !== 'preview' || open(access)) return { read: open(access), locked: false };
  if (c.read === null && !wantLocked) return { read: false, locked: true };
  const [scalar, detail, gift] = await Promise.all([
    db.get(`users/${uid}/membership`), db.get(`memberships/${uid}`), db.get(giftGrantPath(uid, slug)),
  ]);
  access = isGiftGrant(gift) ? 'full' : grantFor(c.story, { tier: effectiveTier(scalar, detail, now), now }).access;
  return { read: open(access), locked: access === 'preview' };
}

/** The 404 every missing, hidden, retired or quiz-less story gets: there is no difference to tell. */
function servable(c) {
  const q = c.quiz;
  if (!c.story || typeof c.story !== 'object' || c.story.published === false) return false;
  if (c.retired !== null) return false;
  if (isReaderCollection(c.story)) return false;   // a bound book does not stop to be marked (R7.3)
  return !!(q && typeof q === 'object' && q.approvedAt && Array.isArray(asList(q.mcqs)));
}
/** The answer key: the private node, or (until the migration has run) the old public record. */
const answerKey = (c) => (c.answers && typeof c.answers === 'object' ? c.answers : splitQuiz(c.quiz).answers);
/** The public questions, whatever RTDB returned. */
function questions(q) {
  return { mode: q.mode === 'reader' ? 'reader' : 'story', hardball: q.hardball || {}, mcqs: asList(q.mcqs), essays: asList(q.essays) };
}
const inProgress = (a) => !!a && (a.stage === 'hardball' || a.stage === 'main');

/** The edition-score write for an attempt worth `points`, replacing `replaced` (or null). */
function editionScoreUpdate(edition, uid, cur, points, replaced, key, now) {
  const had = Number(cur?.points) || 0;
  const next = had - (Number(replaced?.points) || 0) + points;
  if (next === had && cur) return {};
  if (next === 0 && !cur) return {};
  return { [`editions/${edition.id}/scores/${uid}`]: { points: next, reachedAt: now, rankKey: rankKey(next, now, edition.opensAt), attemptKey: key } };
}

// ── the handler ───────────────────────────────────────────────────────────────────────────
export const onRequestPost = (context) => handleQuiz(context);

/** `opts` is the test seam: `editions` (the edition config) and `now` (the clock). */
export async function handleQuiz(context, { editions = QUIZ_EDITIONS, now: clock = () => Date.now() } = {}) {
  const { request, env } = context;

  const idToken = bearerOf(request);
  if (!idToken) return fail(401, 'unauthorised', 'Sign in to take a quiz.');
  if (!env.NEXT_PUBLIC_FIREBASE_API_KEY) return fail(500, 'misconfigured', 'Server misconfigured.');
  const uid = await verifyIdToken(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null);
  if (!uid || !isId('uid', uid)) return fail(401, 'unauthorised', 'Sign in to take a quiz.');

  let body;
  try { body = await request.json(); } catch { return fail(400, 'bad_request', 'Invalid request body.'); }
  const { action, slug } = body || {};
  if (!ACTIONS.includes(action) || !isId('slug', slug)) return fail(400, 'bad_request', 'action and slug are required.');

  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) return fail(500, 'misconfigured', 'Server misconfigured.');
  let db;
  try { db = database(env, await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, SCOPES)); }
  catch { return fail(502, 'unavailable', 'Quizzes are unavailable just now. Please try again.'); }

  const edition = openEdition(editions, clock());
  let c;
  try { c = await load(db, uid, slug, edition); }
  catch { return fail(502, 'unavailable', 'Quizzes are unavailable just now. Please try again.'); }
  if (!servable(c)) return fail(404, 'not_found', 'There is no quiz for that story.');
  const quiz = questions(c.quiz);
  const key = answerKey(c);
  if (action === 'review') return review(c, quiz, key, edition);
  let may;
  try { may = await gate(db, uid, slug, c, clock(), { wantLocked: action === 'status' }); }
  catch { return fail(502, 'unavailable', 'Quizzes are unavailable just now. Please try again.'); }
  if (action === 'status') return status(c, quiz, edition, may);
  if (!may.read) return fail(403, 'unread', 'Read the story first, then take its quiz.');
  if (action === 'hardball') return hardball({ context, env, db, uid, slug, c, quiz, key, edition, body, clock });
  return submit({ context, env, db, uid, slug, c, quiz, key, edition, body, clock });
}

function status(c, quiz, edition, { read, locked }) {
  const avail = availability({ submission: c.submission, edition, editionAttempt: c.editionAttempt, editionReset: c.editionReset });
  const a = c.attempt;
  return json({
    ok: true,
    mode: quiz.mode,
    read,
    locked,
    submitted: !!c.submission,
    attempt: inProgress(a) ? { stage: a.stage, triesUsed: Number(a.tries) || 0 } : null,
    canBegin: inProgress(a) || canAttempt(avail),
    scores: { allTime: avail.allTime, edition: avail.edition },
    edition: edition ? {
      id: edition.id, opensAt: edition.opensAt, closesAt: edition.closesAt,
      attempted: !!c.editionAttempt, points: Number(c.editionScore?.points) || 0,
    } : null,
  });
}

function review(c, quiz, key, edition) {
  const a = c.attempt;
  if (inProgress(a)) return fail(409, 'in_progress', 'Finish the quiz first.');
  // A reader still holding an edition attempt at this quiz sees no answers until they have used it.
  if (edition && availability({ submission: c.submission, edition, editionAttempt: c.editionAttempt, editionReset: c.editionReset }).edition) {
    return fail(409, 'edition_pending', 'The answers show once you have taken this quiz for the edition.');
  }
  const done = a && (a.stage === 'done' || a.stage === 'failed') ? a : c.submission;
  if (!done) return fail(409, 'not_finished', 'Take the quiz first.');
  if (done.hardballPassed === false) {
    return json({ ok: true, hardballPassed: false, hardball: { question: quiz.hardball.question || null, keywords: asList(key.hardball?.keywords) } });
  }
  const chosen = asList(done.mcqAnswers);
  const k = asList(key.mcqs);
  return json({ ok: true, hardballPassed: true, mcqs: quiz.mcqs.map((_, i) => ({ chosen: Number.isInteger(chosen[i]) ? chosen[i] : null, correct: k[i]?.correctAnswer ?? null })) });
}

/** The limiter said no. Its site-wide cap also tells Ikenna; a reader's own cap is theirs alone. */
function refuse(context, db, verdict) {
  if (verdict.reason === 'limit' && verdict.bucket === 'global') siteCapReached(context, { verdict, token: db.token });
  return limitResponse(verdict);
}

/** Mark with the model; `fallback()` when it fails outside an edition. Null = refuse, nothing written. */
async function mark({ context, env, db, slug, c, edition, clock }, kind, prompt, soft, fallback) {
  try {
    const storyBody = await readStoryBody(env, slug);
    const text = stripHtml(storyBody.content || '');
    if (!text) throw new Error('no story text');
    const out = await callMarker(env, { kind, prompt: prompt(c.story.title || slug, c.story.author || 'Unknown', text), soft });
    return { out, evaluator: MARKER_MODEL, fallback: false, fallbackReason: null };
  } catch (e) {
    console.warn('[quiz] marker unavailable:', kind, e.message);
    // WIN-2: a call that failed for good tells Ikenna. (A story we couldn't read is ours, not Claude's.)
    if (e instanceof MarkerError) markerFailed(context, { error: e, editionOpen: !!edition, now: clock(), token: db.token });
    if (edition) return null;
    return { out: fallback(), evaluator: 'keyword-fallback', fallback: true, fallbackReason: 'api-error' };
  }
}

async function hardball({ context, env, db, uid, slug, c, quiz, key, edition, body, clock }) {
  const answer = typeof body.answer === 'string' ? body.answer : '';
  if (!answer.trim() || answer.length > ANSWER_MAX_CHARS) return fail(400, 'bad_request', 'Write an answer first.');

  const a = c.attempt;
  if (a?.stage === 'main') return fail(409, 'wrong_stage', 'The comprehension check is already passed.');
  const fresh = !(a?.stage === 'hardball');
  const avail = availability({ submission: c.submission, edition, editionAttempt: c.editionAttempt, editionReset: c.editionReset });
  if (fresh && !canAttempt(avail)) return fail(409, 'no_attempt', 'You have taken this quiz.');
  const tries = fresh ? 0 : Number(a.tries) || 0;

  const verdict = await consume(context, EVAL_CAPS(env, uid, { editionOpen: !!edition }));
  if (!verdict.ok) return refuse(context, db, verdict);

  const marked = await mark({ context, env, db, slug, c, edition, clock }, 'hardball',
    (t, au, text) => buildHardballPrompt(t, au, text, { question: quiz.hardball.question || '', keywords: asList(key.hardball?.keywords) }, answer),
    tries >= 1,
    () => ({ hardball: { passed: scoreHardball(answer, { keywords: asList(key.hardball?.keywords), minMatches: key.hardball?.minMatches }), confidence: null, reasoning: null } }));
  if (!marked) return fail(503, 'marker_unavailable', 'We couldn’t check that just now. Your try wasn’t used. Please try again.');
  const passed = marked.out.hardball.passed === true;
  const meta = { evaluator: marked.evaluator, fallback: marked.fallback, fallbackReason: marked.fallbackReason, reasoning: marked.out.hardball.reasoning ?? null, confidence: marked.out.hardball.confidence ?? null };

  const now = clock();
  const release = await lease(db, uid, now).catch(() => null);
  if (!release) return fail(409, 'busy', 'Another answer of yours is being saved. Please try again.');
  try {
    const p = await reload(db, uid, slug, edition);
    // Nothing may have moved while the marker ran.
    const same = fresh ? !inProgress(p.attempt) && (p.attempt?.key || null) === (a?.key || null) : p.attempt?.key === a.key && Number(p.attempt.tries) === tries && p.attempt.stage === 'hardball';
    if (!same) return fail(409, 'stale', 'This quiz changed while it was being marked. Please reload.');
    const attemptKey = fresh ? pushId(now) : a.key;
    const startedAt = fresh ? now : a.startedAt;
    const used = tries + 1;
    const record = { key: attemptKey, startedAt, tries: used, hardball: meta };

    if (passed) {
      await db.patch({ [`quiz_attempts/${uid}/${slug}`]: { ...record, stage: 'main', passedOnTry: used } });
      return json({ ok: true, passed: true, triesUsed: used, triesLeft: 0, stage: 'main' });
    }
    if (used < HARDBALL_TRIES) {
      await db.patch({ [`quiz_attempts/${uid}/${slug}`]: { ...record, stage: 'hardball' } });
      return json({ ok: true, passed: false, triesUsed: used, triesLeft: HARDBALL_TRIES - used, stage: 'hardball' });
    }

    // Two failed tries: the attempt is over, and it scores nothing.
    const av = availability({ submission: p.submission, edition, editionAttempt: p.editionAttempt, editionReset: p.editionReset });
    const updates = {
      [`quiz_attempts/${uid}/${slug}`]: { ...record, stage: 'failed', hardballPassed: false, finishedAt: now, scored: { allTime: av.allTime, edition: av.edition } },
    };
    let change = 0;
    if (av.allTime) {
      const pay = allTimePayment({ prior: p.reset?.prior || null, fault: p.reset?.fault, earned: 0, now });
      change = pay.change;
      updates[`quiz_submissions/${uid}/${slug}`] = {
        hardballPassed: false, attemptIndex: 2, tier: null, pointsAwarded: pay.pointsAwarded,
        evaluator: meta.evaluator, fallback: meta.fallback, fallbackReason: meta.fallbackReason,
        hardballReasoning: meta.reasoning, hardballConfidence: meta.confidence, submittedAt: now,
        ...retakeFields(p.reset, pay),
      };
      payAllTime(updates, uid, slug, pay, p.reset, 'Hardball not passed', now);
      countAttempt(updates, uid, slug, p.counted);
    }
    if (av.edition) {
      updates[`editions/${av.edition}/attempts/${uid}/${slug}`] = { key: attemptKey, at: now, points: 0, tier: null, totalPercent: 0, hardballPassed: false, replaces: av.replaces };
      Object.assign(updates, editionScoreUpdate(edition, uid, p.editionScore, 0, av.replaces ? p.editionAttempt : null, attemptKey, now));
    }
    await db.patch(updates);
    return json({ ok: true, passed: false, triesUsed: used, triesLeft: 0, stage: 'failed', scored: { allTime: av.allTime, allTimePoints: change, edition: av.edition } });
  } catch (e) {
    console.error('[quiz] hardball write failed:', e.message);
    return fail(502, 'unavailable', 'Your answer couldn’t be saved just now. Please try again.');
  } finally {
    await release();
  }
}

/**
 * RULING 1: an all-time attempt's payment. The total moves by `pay.change` with one history line
 * (type 'quiz') saying so; a retake's line says what it replaced. The reset record is used up here.
 */
function payAllTime(updates, uid, slug, pay, reset, label, now) {
  if (pay.change !== 0) {
    updates[`points/${uid}/total`] = { '.sv': { increment: pay.change } };
    updates[`points/${uid}/history/${pushId(now)}`] = {
      type: 'quiz', amount: pay.change, slug, createdAt: now,
      description: reset?.prior ? retakeDescription(slug, label, Number(reset.prior.pointsAwarded) || 0) : historyDescription(slug, label),
    };
  }
  if (reset) updates[`quiz_resets/${uid}/${slug}`] = null;
}
/** A retake's submission says what it replaced (ruling 1); a first attempt keeps its old shape. */
function retakeFields(reset, pay) {
  if (!reset?.prior) return {};
  return { paid: pay.paid, retake: { fault: reset.fault, priorPoints: Number(reset.prior.pointsAwarded) || 0, change: pay.change, resetAt: reset.at ?? null } };
}

/** The attempt count, once per reader per story (what /api/record-attempt did). */
function countAttempt(updates, uid, slug, counted) {
  if (counted === true) return;
  updates[`quizAttemptCounted/${uid}/${slug}`] = true;
  updates[`cms_stories/${slug}/quizMeta/attemptCount`] = { '.sv': { increment: 1 } };
}

async function submit({ context, env, db, uid, slug, c, quiz, key, edition, body, clock }) {
  const a = c.attempt;
  if (!a || a.stage !== 'main') return fail(409, 'wrong_stage', 'Pass the comprehension check first.');
  // RULINGS 103 AND 105: a story's quiz went from two essays to one, and one of them from fifteen questions to
  // ten. A page or an app opened before that sends more answers; the ones beyond the quiz's own number are
  // dropped here, before the check. Too few is refused.
  const upTo = (answers, n) => (Array.isArray(answers) ? answers.slice(0, n) : answers);
  const mcqAnswers = upTo(body.mcqAnswers, quiz.mcqs.length);
  const essayAnswers = upTo(body.essayAnswers, quiz.essays.length);
  const bad = checkMainAnswers(quiz, mcqAnswers, essayAnswers);
  if (bad) return fail(400, 'bad_request', bad);

  const verdict = await consume(context, EVAL_CAPS(env, uid, { editionOpen: !!edition }));
  if (!verdict.ok) return refuse(context, db, verdict);

  const pools = asList(key.essays);
  const essaysForMarker = quiz.essays.map((e, i) => ({ question: e.question || '', keywordPool: asList(pools[i]?.keywordPool) }));
  const marked = await mark({ context, env, db, slug, c, edition, clock }, 'essays',
    (t, au, text) => buildEssaysPrompt(t, au, text, essaysForMarker, essayAnswers), false,
    () => ({ essays: quiz.essays.map((_, i) => ({ score: scoreEssay(essayAnswers[i] || '', { keywordPool: asList(pools[i]?.keywordPool), requiredMatches: pools[i]?.requiredMatches }) ? 1 : 0, reasoning: null, strengths: null, gaps: null })) }));
  if (!marked) return fail(503, 'marker_unavailable', 'We couldn’t mark your answers just now. Nothing was used up. Please submit again.');
  const essayEvals = quiz.essays.map((_, i) => {
    const e = marked.out.essays[i] || {};
    return { score: e.score ? 1 : 0, reasoning: e.reasoning ?? null, strengths: e.strengths ?? null, gaps: e.gaps ?? null };
  });
  const s = scoreMain({ quiz, answers: key, mcqAnswers, essayScores: essayEvals.map((e) => e.score) });

  const now = clock();
  const release = await lease(db, uid, now).catch(() => null);
  if (!release) return fail(409, 'busy', 'Another answer of yours is being saved. Please try again.');
  try {
    const p = await reload(db, uid, slug, edition);
    if (p.attempt?.key !== a.key || p.attempt.stage !== 'main') return fail(409, 'stale', 'This quiz changed while it was being marked. Please reload.');
    const av = availability({ submission: p.submission, edition, editionAttempt: p.editionAttempt, editionReset: p.editionReset });
    const points = s.pointsAwarded;
    // RULING 1: after a founder reset, what the all-time record pays is replaced (ours) or kept (other).
    const pay = av.allTime ? allTimePayment({ prior: p.reset?.prior || null, fault: p.reset?.fault, earned: points, now }) : null;
    const retake = !!(pay && p.reset?.prior);
    const result = {
      // The card's "+N Scribbles": a retake outside an edition shows only what it added to the total.
      tier: s.tier, label: s.label, pointsAwarded: retake && !av.edition ? Math.max(0, pay.change) : points, mcqScore: s.mcqScore, essayScore: s.essayScore, totalPercent: s.totalPercent,
      attemptIndex: Number(a.passedOnTry) || 1, evaluator: marked.evaluator, fallback: marked.fallback, fallbackReason: marked.fallbackReason, essayEvals,
    };
    const updates = {
      [`quiz_attempts/${uid}/${slug}`]: { ...p.attempt, stage: 'done', hardballPassed: true, mcqAnswers, finishedAt: now, points, scored: { allTime: av.allTime, edition: av.edition } },
    };
    if (av.allTime) {
      updates[`quiz_submissions/${uid}/${slug}`] = {
        hardballPassed: true, attemptIndex: result.attemptIndex, mcqAnswers, essayAnswers,
        mcqScore: s.mcqScore, essayScore: s.essayScore, totalPercent: s.totalPercent, tier: s.tier, pointsAwarded: pay.pointsAwarded,
        evaluator: result.evaluator, fallback: result.fallback, fallbackReason: result.fallbackReason, essayEvals, submittedAt: now,
        ...retakeFields(p.reset, pay),
      };
      updates[`userStoryTiers/${uid}/${slug}`] = { tier: s.tier, scorePct: s.totalPercent, completedAt: now };
      payAllTime(updates, uid, slug, pay, p.reset, s.label, now);
      countAttempt(updates, uid, slug, p.counted);
    }
    if (av.edition) {
      updates[`editions/${av.edition}/attempts/${uid}/${slug}`] = { key: a.key, at: now, points, tier: s.tier, totalPercent: s.totalPercent, hardballPassed: true, replaces: av.replaces };
      Object.assign(updates, editionScoreUpdate(edition, uid, p.editionScore, points, av.replaces ? p.editionAttempt : null, a.key, now));
    }
    await db.patch(updates);
    return json({ ok: true, result, scored: { allTime: av.allTime, allTimePoints: av.allTime ? pay.change : 0, edition: av.edition, editionPoints: av.edition ? points : 0 } });
  } catch (e) {
    console.error('[quiz] submit write failed:', e.message);
    return fail(502, 'unavailable', 'Your answers couldn’t be saved just now. Please submit again.');
  } finally {
    await release();
  }
}
