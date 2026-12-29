// QUIZ-1 — /api/quiz against the RTDB emulator, the marker stood in for (tests/quiz/harness.mjs).
// Nothing here reaches production or Anthropic. The fixture quiz is invented placeholder text.
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { install, uninstall, wipe, get, set, patch, request, context, tokenFor, marker, resetMarker, counters } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';
import { handleReset } from '../../functions/api/admin/reset-attempt.js';
import { EVAL_CAPS } from '../../functions/api/_quizMarker.js';
import { SYSTEM_PROMPT_SOFT, SYSTEM_PROMPT_STRICT } from '../../functions/api/_quizMarker.js';
import { compareStanding, rankKey, quizEditionsFrom } from '../../app/lib/quizEditions.js';
import { WINTER_2026 } from '../../app/lib/leaderboards.js';
import { quizPointsInWindow } from '../../app/lib/quizAttempt.js';

const SLUG = 'quiz1-fixture-story';
const UID = 'quiz1ReaderUid00000000000001';
const OTHER = 'quiz1ReaderUid00000000000002';
const FOUNDER = 'quiz1FounderUid0000000000001';
const DAY = 86400000;

const PUBLIC = {
  mode: 'story', approvedAt: 1, approvedBy: FOUNDER, maxPoints: 50,
  hardball: { question: 'Fixture hardball question?', helperText: 'A fixture hint.' },
  mcqs: [0, 1, 2].map((i) => ({ question: `Fixture question ${i}`, options: ['w', 'x', 'y', 'z'] })),
  essays: [0, 1].map((i) => ({ question: `Fixture essay ${i}` })),
};
const ANSWERS = {
  mcqs: [{ correctAnswer: 1, explanation: 'e0' }, { correctAnswer: 2, explanation: 'e1' }, { correctAnswer: 0, explanation: 'e2' }],
  hardball: { keywords: ['lantern', 'harbour'], minMatches: 2 },
  essays: [{ keywordPool: ['tide', 'stone'], requiredMatches: 2 }, { keywordPool: ['salt', 'gull'], requiredMatches: 2 }],
};
const RIGHT = [1, 2, 0];
const ESSAYS = ['An answer long enough for the fixture, about the tide and the stone.', 'Another answer long enough for the fixture, salt and a gull.'];

async function call(action, body = {}, { token = tokenFor(UID), editions = [], now } = {}) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token }));
  const res = await handleQuiz(ctx, { editions, ...(now ? { now } : {}) });
  await settle();
  return { status: res.status, ...(await res.json()) };
}
async function reset(uid, fault, { editions = [], action = 'reset' } = {}) {
  const { ctx } = context(request('/api/admin/reset-attempt', { body: { uid, slug: SLUG, action, fault, reason: 'fixture' }, token: tokenFor(FOUNDER) }));
  const res = await handleReset(ctx, { admin: (c) => c?.uid === FOUNDER, now: Date.now(), editions });
  return { status: res.status, ...(await res.json()) };
}
/** A whole attempt: the hardball passed first time, then every answer right. */
async function take(opts = {}, { mcq = RIGHT } = {}) {
  const h = await call('hardball', { answer: 'by the lantern at the harbour' }, opts);
  assert.equal(h.passed, true, JSON.stringify(h));
  return call('submit', { mcqAnswers: mcq, essayAnswers: ESSAYS }, opts);
}
const openNow = () => [{ id: 'test-edition', opensAt: Date.now() - DAY, closesAt: Date.now() + DAY }];

before(install);
after(uninstall);
beforeEach(async () => {
  resetMarker();
  await wipe();
  await patch({
    [`cms_stories_index/${SLUG}`]: { title: 'Fixture Story', author: 'Ada Fixture', published: true },
    [`cms_stories/${SLUG}/quizMeta`]: { hasQuiz: true, attemptCount: 4 },
    [`story_bodies/${SLUG}`]: { content: '<p>Invented fixture text.</p>' },
    [`cms_quizzes/${SLUG}`]: PUBLIC,
    [`cms_quiz_answers/${SLUG}`]: ANSWERS,
    [`storyReads/${SLUG}/${UID}`]: 1_790_000_000_000,
    [`storyReads/${SLUG}/${OTHER}`]: 1_790_000_000_000,
  });
});

describe('QUIZ-1 · who may call, and for what', () => {
  test('no token, or one that does not verify: 401; the uid is the token\'s, never the body\'s', async () => {
    assert.equal((await call('status', {}, { token: null })).status, 401);
    assert.equal((await call('status', {}, { token: 'nonsense' })).status, 401);
    const r = await take();
    assert.equal(r.status, 200);
    await call('status', { uid: OTHER });
    assert.notEqual(await get(`quiz_submissions/${UID}/${SLUG}`), null);
    assert.equal(await get(`quiz_submissions/${OTHER}/${SLUG}`), null);
  });
  test('a bad action or slug is 400, before anything is read', async () => {
    assert.equal((await call('nope')).status, 400);
    const { ctx } = context(request('/api/quiz', { body: { action: 'status', slug: '../users' }, token: tokenFor(UID) }));
    assert.equal((await handleQuiz(ctx, { editions: [] })).status, 400);
  });
  test('THE GATE: no storyReads entry, no quiz (403 unread); status says read:false', async () => {
    await set(`storyReads/${SLUG}/${UID}`, null);
    const s = await call('status');
    assert.deepEqual([s.status, s.read], [200, false]);
    const h = await call('hardball', { answer: 'anything' });
    assert.deepEqual([h.status, h.code], [403, 'unread']);
    assert.equal(marker.calls.length, 0, 'the marker is never called for an unread story');
  });
  for (const [what, fixture] of [
    ['not in the index (not live)', { [`cms_stories_index/${SLUG}`]: null }],
    // W27 §4, carried over from the retired /api/evaluate-quiz: a hidden story's body never reaches the marker.
    ['hidden (published: false)', { [`cms_stories_index/${SLUG}/published`]: false }],
    ['retired', { [`cms_stories_retired/${SLUG}`]: { at: 1 } }],
    ['in the Book Reader collection', { [`cms_stories_index/${SLUG}/readerMode`]: true }],
    ['a quiz not yet approved', { [`cms_quizzes/${SLUG}/approvedAt`]: null }],
    ['no quiz at all', { [`cms_quizzes/${SLUG}`]: null }],
  ]) {
    test(`404 for a story ${what}`, async () => {
      await patch(fixture);
      const r = await call('status');
      assert.deepEqual([r.status, r.code], [404, 'not_found']);
    });
  }
});

describe('QUIZ-1 · one attempt, marked here, written in one update in the shapes the card wrote', () => {
  test('a full attempt: the submission, tier, points, history and attempt count exactly as before', async () => {
    const r = await take();
    assert.equal(r.status, 200);
    assert.deepEqual([r.result.tier, r.result.pointsAwarded, r.result.mcqScore, r.result.essayScore, r.result.totalPercent], ['platinum', 50, 3, 2, 100]);
    assert.deepEqual(r.scored, { allTime: true, allTimePoints: 50, edition: null, editionPoints: 0 });
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.deepEqual(Object.keys(sub).sort(), ['attemptIndex', 'essayAnswers', 'essayEvals', 'essayScore', 'evaluator', 'fallback', 'hardballPassed',
      'mcqAnswers', 'mcqScore', 'pointsAwarded', 'submittedAt', 'tier', 'totalPercent'].sort(), 'fallbackReason is null, so RTDB omits it, as before');
    assert.equal(sub.hardballPassed, true);
    assert.equal(sub.attemptIndex, 1);
    assert.equal(typeof sub.submittedAt, 'number');
    assert.equal(sub.evaluator, 'claude-sonnet-4-6');
    assert.deepEqual(await get(`userStoryTiers/${UID}/${SLUG}`), { tier: 'platinum', scorePct: 100, completedAt: sub.submittedAt });
    assert.equal(await get(`points/${UID}/total`), 50);
    const hist = Object.values(await get(`points/${UID}/history`));
    assert.deepEqual(hist, [{ type: 'quiz', amount: 50, description: 'Quiz1 Fixture Story — Platinum', slug: SLUG, createdAt: sub.submittedAt }]);
    assert.equal(await get(`quizAttemptCounted/${UID}/${SLUG}`), true);
    assert.equal(await get(`cms_stories/${SLUG}/quizMeta/attemptCount`), 5);
  });
  test('multiple choice is marked against the answer key here: two wrong is 60%, Bronze, 25', async () => {
    const r = await take({}, { mcq: [0, 0, 0] });
    assert.deepEqual([r.result.mcqScore, r.result.totalPercent, r.result.tier, r.result.pointsAwarded], [1, 60, 'bronze', 25]);
  });
  test('the marker gets THIS endpoint\'s question and keywords; anything the client sends is ignored', async () => {
    await call('hardball', { answer: 'by the lantern', hardball: { question: 'forged', keywords: ['forged-kw'] }, attemptIndex: 1 });
    assert.equal(marker.calls.length, 1);
    assert.match(marker.calls[0].prompt, /Fixture hardball question\?/);
    assert.match(marker.calls[0].prompt, /lantern, harbour/);
    assert.doesNotMatch(marker.calls[0].prompt, /forged/);
    assert.equal(marker.calls[0].system, SYSTEM_PROMPT_STRICT, 'a client attemptIndex does not pick the soft prompt');
    await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS, essays: [{ question: 'forged', keywordPool: ['forged-kw'] }] });
    assert.match(marker.calls[1].prompt, /Fixture essay 0/);
    assert.match(marker.calls[1].prompt, /tide, stone/);
    assert.doesNotMatch(marker.calls[1].prompt, /forged/);
  });
  test('the hardball: the server counts the tries; the second uses the soft prompt; two fails end it with no points', async () => {
    marker.hardball = false;
    const one = await call('hardball', { answer: 'wrong' });
    assert.deepEqual([one.passed, one.triesUsed, one.triesLeft], [false, 1, 1]);
    const two = await call('hardball', { answer: 'wrong again' });
    assert.deepEqual([two.passed, two.triesUsed, two.triesLeft, two.stage], [false, 2, 0, 'failed']);
    assert.equal(marker.calls[1].system, SYSTEM_PROMPT_SOFT);
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.deepEqual([sub.hardballPassed, sub.attemptIndex, sub.pointsAwarded, sub.evaluator], [false, 2, 0, 'claude-sonnet-4-6']);
    assert.deepEqual(Object.keys(sub).sort(), ['attemptIndex', 'evaluator', 'fallback', 'hardballConfidence', 'hardballPassed', 'hardballReasoning', 'pointsAwarded', 'submittedAt'].sort());
    assert.equal(await get(`points/${UID}`), null);
    assert.equal(await get(`cms_stories/${SLUG}/quizMeta/attemptCount`), 5);
    assert.equal((await call('hardball', { answer: 'third' })).code, 'no_attempt');
  });
  test('one attempt per story: once done, no second; submit before the hardball is refused', async () => {
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS })).code, 'wrong_stage');
    await take();
    assert.equal((await call('hardball', { answer: 'again' })).code, 'no_attempt');
    assert.equal((await call('status')).canBegin, false);
    assert.equal(await get(`points/${UID}/total`), 50);
  });
  test('answers are checked: every question answered, each essay at least 30 characters', async () => {
    await call('hardball', { answer: 'by the lantern' });
    for (const bad of [{ mcqAnswers: [1, 2], essayAnswers: ESSAYS }, { mcqAnswers: [1, 2, 9], essayAnswers: ESSAYS }, { mcqAnswers: RIGHT, essayAnswers: ['short', ESSAYS[1]] }]) {
      assert.equal((await call('submit', bad)).status, 400);
    }
    assert.equal(await get(`quiz_submissions/${UID}/${SLUG}`), null);
  });
  test('outside an edition the marker failing falls back to keywords, as it always has (fallback: true)', async () => {
    marker.mode = 'down';
    const h = await call('hardball', { answer: 'the lantern and the harbour' });
    assert.equal(h.passed, true, 'two keywords matched');
    const s = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS });
    assert.equal(s.status, 200);
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.deepEqual([sub.evaluator, sub.fallback, sub.fallbackReason, sub.essayScore], ['keyword-fallback', true, 'api-error', 2]);
  });
  test('two submits at once: one is saved, the points land once', async () => {
    await call('hardball', { answer: 'by the lantern' });
    const both = await Promise.all([0, 1].map(() => call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS })));
    assert.equal(both.filter((r) => r.status === 200).length, 1, JSON.stringify(both.map((r) => r.code || r.status)));
    assert.equal(await get(`points/${UID}/total`), 50);
  });
});

describe('QUIZ-1 · the review: the reader\'s own finished attempt only', () => {
  test('nothing before the attempt is finished; then the chosen and correct option for each question', async () => {
    assert.equal((await call('review')).code, 'not_finished');
    await call('hardball', { answer: 'by the lantern' });
    assert.equal((await call('review')).code, 'in_progress');
    await call('submit', { mcqAnswers: [1, 0, 0], essayAnswers: ESSAYS });
    const r = await call('review');
    assert.deepEqual(r.mcqs, [{ chosen: 1, correct: 1 }, { chosen: 0, correct: 2 }, { chosen: 0, correct: 0 }]);
    const other = await call('review', {}, { token: tokenFor(OTHER) });
    assert.equal(other.code, 'not_finished', 'another reader gets nothing');
  });
  test('a failed hardball reviews the question and its keywords', async () => {
    marker.hardball = false;
    await call('hardball', { answer: 'x' }); await call('hardball', { answer: 'y' });
    const r = await call('review');
    assert.deepEqual(r.hardball, { question: 'Fixture hardball question?', keywords: ['lantern', 'harbour'] });
  });
  test('a submission from before QUIZ-1 (no attempt record) still reviews', async () => {
    await set(`quiz_submissions/${UID}/${SLUG}`, { hardballPassed: true, mcqAnswers: [1, 1, 1], pointsAwarded: 25, submittedAt: 1 });
    assert.deepEqual((await call('review')).mcqs.map((m) => m.correct), [1, 2, 0]);
  });
  test('before the answers are migrated, the key is read from the old public record', async () => {
    await patch({ [`cms_quiz_answers/${SLUG}`]: null, [`cms_quizzes/${SLUG}/mcqs/0/correctAnswer`]: 1, [`cms_quizzes/${SLUG}/mcqs/1/correctAnswer`]: 2, [`cms_quizzes/${SLUG}/mcqs/2/correctAnswer`]: 0, [`cms_quizzes/${SLUG}/hardball/keywords`]: ['lantern', 'harbour'] });
    const r = await take();
    assert.equal(r.result.mcqScore, 3);
  });
});

describe('QUIZ-1 · an edition: one fresh attempt each, scored on the server clock', () => {
  test('a first-ever attempt scores all-time AND the edition; the score carries points, reachedAt, rankKey, attemptKey', async () => {
    const editions = openNow();
    const r = await take({ editions });
    assert.deepEqual(r.scored, { allTime: true, allTimePoints: 50, edition: 'test-edition', editionPoints: 50 });
    const score = await get(`editions/test-edition/scores/${UID}`);
    assert.equal(score.points, 50);
    assert.equal(score.rankKey, rankKey(50, score.reachedAt, editions[0].opensAt));
    const att = await get(`editions/test-edition/attempts/${UID}/${SLUG}`);
    assert.equal(att.key, score.attemptKey);
    assert.equal(att.points, 50);
  });
  test('a quiz taken before the edition: a fresh edition attempt that scores for the edition ONLY', async () => {
    await take();
    assert.equal(await get(`points/${UID}/total`), 50);
    const editions = openNow();
    assert.equal((await call('status', {}, { editions })).canBegin, true);
    const r = await take({ editions }, { mcq: [0, 0, 0] });
    assert.deepEqual(r.scored, { allTime: false, allTimePoints: 0, edition: 'test-edition', editionPoints: 25 });
    assert.equal(await get(`points/${UID}/total`), 50, 'all-time points are not paid twice');
    assert.equal((await get(`quiz_submissions/${UID}/${SLUG}`)).pointsAwarded, 50, 'the all-time submission is untouched');
    assert.equal((await get(`editions/test-edition/scores/${UID}`)).points, 25);
    assert.equal((await call('hardball', { answer: 'again' }, { editions })).code, 'no_attempt', 'one edition attempt per quiz');
  });
  test('while an edition is open the marker never falls back: nothing written, the try not used', async () => {
    const editions = openNow();
    marker.mode = 'down';
    const h = await call('hardball', { answer: 'the lantern and the harbour' }, { editions });
    assert.deepEqual([h.status, h.code], [503, 'marker_unavailable']);
    assert.equal(await get(`quiz_attempts/${UID}/${SLUG}`), null, 'the try was not used');
    marker.mode = 'ok';
    await call('hardball', { answer: 'by the lantern' }, { editions });
    marker.mode = 'down';
    const s = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions });
    assert.deepEqual([s.status, s.code], [503, 'marker_unavailable']);
    assert.equal(await get(`quiz_submissions/${UID}/${SLUG}`), null);
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).stage, 'main', 'the attempt is still there to submit');
    marker.mode = 'ok';
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions })).status, 200);
  });
  test('the review waits while the reader still holds an edition attempt at the quiz', async () => {
    await take();
    const editions = openNow();
    assert.equal((await call('review', {}, { editions })).code, 'edition_pending');
    await take({ editions });
    assert.equal((await call('review', {}, { editions })).status, 200);
  });
  test('an our-fault reset: the retake REPLACES the broken attempt\'s edition score; logged with who, when and why', async () => {
    const editions = openNow();
    await take({ editions }, { mcq: [0, 0, 0] });                              // 25
    assert.equal((await reset(UID, 'ours', { editions })).wasReset, true);
    const log = Object.values(await get('quizResetLog'));
    assert.deepEqual([log[0].fault, log[0].adminUid, log[0].targetUid, log[0].edition, typeof log[0].timestamp], ['ours', FOUNDER, UID, 'test-edition', 'number']);
    assert.equal((await get(`editions/test-edition/resets/${UID}/${SLUG}`)).fault, 'ours');
    const r = await take({ editions });                                        // 50, replacing 25
    assert.equal(r.scored.edition, 'test-edition');
    assert.equal((await get(`editions/test-edition/scores/${UID}`)).points, 50, 'replaced, not added');
  });
  test('any other reset: the retake gets no second edition score', async () => {
    const editions = openNow();
    await take({ editions }, { mcq: [0, 0, 0] });                              // 25
    assert.equal((await reset(UID, 'other', { editions })).wasReset, true);
    const r = await take({ editions });
    assert.equal(r.scored.edition, null);
    assert.equal((await get(`editions/test-edition/scores/${UID}`)).points, 25);
  });
  test('a reset needs a fault', async () => {
    await take();
    assert.equal((await reset(UID, undefined)).status, 400);
    assert.equal((await reset(UID, 'mine')).status, 400);
  });
  test('the site-wide marker cap is 2,000 a day while an edition is open, 1,000 otherwise; the per-reader caps stay', () => {
    const limits = (o) => EVAL_CAPS({}, UID, o).map((c) => c.limit);
    assert.deepEqual(limits({ editionOpen: false }), [12, 200, 1000]);
    assert.deepEqual(limits({ editionOpen: true }), [12, 200, 2000]);
  });
  test('a same-millisecond tie goes to the earlier attempt', () => {
    const a = { rankKey: rankKey(50, 1000, 0), attemptKey: '-Oaaaaaa' };
    const b = { rankKey: rankKey(50, 1000, 0), attemptKey: '-Obbbbbb' };
    const c = { rankKey: rankKey(50, 999, 0), attemptKey: '-Ozzzzzz' };
    assert.deepEqual([b, a, c].sort(compareStanding), [c, a, b]);
  });
});

// ── QUIZ-1.1 ──────────────────────────────────────────────────────────────────────────────────────
// Each test below was written for a mutation of the endpoint the 29 above let through, and was
// watched failing against that mutation before it was kept (the table is in docs/QUIZZES.md §9).
describe('QUIZ-1.1 · what the client sends is never trusted', () => {
  test('a uid in the body is ignored on every action: the attempt, the points and the review are the token\'s reader\'s', async () => {
    const h = await call('hardball', { answer: 'by the lantern', uid: OTHER });
    assert.equal(h.passed, true);
    assert.equal(await get(`quiz_attempts/${OTHER}/${SLUG}`), null);
    const s = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS, uid: OTHER });
    assert.equal(s.status, 200);
    assert.notEqual(await get(`quiz_submissions/${UID}/${SLUG}`), null);
    assert.equal(await get(`quiz_submissions/${OTHER}/${SLUG}`), null);
    assert.equal(await get(`points/${OTHER}`), null);
    assert.equal((await call('status', {}, { token: tokenFor(OTHER) })).canBegin, true, 'the other reader still has their attempt');
  });
  test('someone else\'s finished attempt is never reviewed, whatever uid the body names', async () => {
    await take();
    const r = await call('review', { uid: UID }, { token: tokenFor(OTHER) });
    assert.equal(r.code, 'not_finished');
    assert.equal(r.mcqs, undefined);
  });
  test('the attemptIndex written is the try the server counted, not the client\'s', async () => {
    marker.hardball = false;
    await call('hardball', { answer: 'wrong' });
    marker.hardball = true;
    await call('hardball', { answer: 'by the lantern', tries: 0 });
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS, attemptIndex: 1, tries: 0 });
    assert.equal(r.result.attemptIndex, 2);
    assert.equal((await get(`quiz_submissions/${UID}/${SLUG}`)).attemptIndex, 2);
  });
  test('a try count in the body does not buy a third try', async () => {
    marker.hardball = false;
    await call('hardball', { answer: 'wrong', tries: 0 });
    const two = await call('hardball', { answer: 'wrong again', tries: 0 });
    assert.equal(two.stage, 'failed');
    assert.equal((await call('hardball', { answer: 'third', tries: 0 })).code, 'no_attempt');
  });
  test('multiple choice is marked against the server\'s key even when the body carries one', async () => {
    await call('hardball', { answer: 'by the lantern' });
    const forged = { mcqs: [{ correctAnswer: 0 }, { correctAnswer: 0 }, { correctAnswer: 0 }] };
    const r = await call('submit', { mcqAnswers: [0, 0, 0], essayAnswers: ESSAYS, answerKey: forged, answers: forged, mcqs: forged.mcqs });
    assert.deepEqual([r.result.mcqScore, r.result.totalPercent], [1, 60]);
  });
  test('submittedAt, completedAt and reachedAt are the server clock\'s, never the body\'s', async () => {
    const at = Date.now();
    const opts = { editions: openNow(), now: () => at };
    await call('hardball', { answer: 'by the lantern', submittedAt: 5, reachedAt: 5, at: 5 }, opts);
    await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS, submittedAt: 5, reachedAt: 5, completedAt: 5, at: 5 }, opts);
    assert.equal((await get(`quiz_submissions/${UID}/${SLUG}`)).submittedAt, at);
    assert.equal((await get(`userStoryTiers/${UID}/${SLUG}`)).completedAt, at);
    const score = await get(`editions/test-edition/scores/${UID}`);
    assert.deepEqual([score.reachedAt, score.rankKey], [at, rankKey(50, at, opts.editions[0].opensAt)]);
    assert.equal((await get(`editions/test-edition/attempts/${UID}/${SLUG}`)).at, at);
  });
});

describe('QUIZ-1.1 · an edition counts only inside its window, on the server clock', () => {
  const window = (opensAt, closesAt) => [{ id: 'test-edition', opensAt, closesAt }];
  for (const [what, editions] of [
    ['closed (its closesAt has passed)', () => window(Date.now() - 2 * DAY, Date.now() - 1)],
    ['not yet open (its opensAt is ahead)', () => window(Date.now() + DAY, Date.now() + 2 * DAY)],
  ]) {
    test(`an edition ${what}: the attempt scores all-time only and nothing is written under editions/`, async () => {
      const r = await take({ editions: editions() });
      assert.deepEqual(r.scored, { allTime: true, allTimePoints: 50, edition: null, editionPoints: 0 });
      assert.equal(await get('editions'), null);
    });
  }
  test('closesAt itself is outside the window; opensAt itself is inside', async () => {
    const at = Date.now();
    const closed = await call('status', {}, { editions: window(at - DAY, at), now: () => at });
    assert.equal(closed.edition, null);
    const open = await call('status', {}, { editions: window(at, at + DAY), now: () => at });
    assert.equal(open.edition?.id, 'test-edition');
  });
  test('a clock in the body does not open an edition the server clock has closed', async () => {
    const at = Date.now();
    const editions = window(at - 2 * DAY, at - DAY);
    const inside = at - 1.5 * DAY;
    await call('hardball', { answer: 'by the lantern', now: inside, clock: inside }, { editions });
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS, now: inside, clock: inside }, { editions });
    assert.equal(r.scored.edition, null);
    assert.equal(await get('editions'), null);
  });
  test('the site cap the endpoint charges: 1,500 marked today refuses outside an edition, passes inside one; 2,000 refuses inside', async () => {
    const all = `rate_limits/evalq/day/d${Math.floor(Date.now() / DAY)}/_all`;
    await set(all, 1500);
    const out = await call('hardball', { answer: 'by the lantern' });
    assert.deepEqual([out.status, out.code], [429, 'rate_limited'], 'outside an edition the cap is 1,000');
    assert.equal(marker.calls.length, 0);
    const inside = await call('hardball', { answer: 'by the lantern' }, { editions: openNow() });
    assert.deepEqual([inside.status, inside.passed], [200, true], 'while an edition is open the cap is 2,000');
    await set(all, 2000);
    const full = await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions: openNow() });
    assert.deepEqual([full.status, full.code], [429, 'rate_limited']);
  });
});

describe('WIN-1 · the shipped config: Winter is dated and approved, so it scores from its opening (19 Dec 2026)', () => {
  // The endpoint's OWN default list (no `editions` passed), at a server clock inside 2 – 16 January 2027.
  const IN_WINTER = Date.UTC(2027, 0, 5, 12);
  const BEFORE = Date.UTC(2027, 0, 1, 23, 59);   // 23:59 London on 1 January: not open yet
  async function run(action, body = {}, { now = IN_WINTER, editions } = {}) {
    const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token: tokenFor(UID) }));
    const res = await handleQuiz(ctx, { now: () => now, ...(editions ? { editions } : {}) });
    await settle();
    return { status: res.status, ...(await res.json()) };
  }
  test('the shipped list opens Winter at that clock, and not a minute before 2 January', async () => {
    const st = await run('status');
    assert.equal(st.status, 200);
    assert.equal(st.edition?.id, 'winter-2026', 'the shipped config does not open the approved edition');
    assert.equal((await run('status', {}, { now: BEFORE })).edition, null, 'open before 00:00 London on 2 January');
  });
  test('TWIN, the gate still holds: the same config UNAPPROVED opens nothing, and an attempt scores all-time only, writing nothing under editions/', async () => {
    const unapproved = quizEditionsFrom([{ ...WINTER_2026, termsApproved: false }]);
    assert.deepEqual(unapproved, []);
    const st = await run('status', {}, { editions: unapproved });
    assert.equal(st.edition, null, 'the endpoint opened an unapproved edition');
    const h = await run('hardball', { answer: 'by the lantern at the harbour' }, { editions: unapproved });
    assert.equal(h.passed, true, JSON.stringify(h));
    const r = await run('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions: unapproved });
    assert.equal(r.scored?.edition ?? null, null);
    assert.equal(await get('editions'), null);
  });
});

describe('QUIZ-1.1 · a marker failure while an edition is open writes NOTHING', () => {
  // The whole database, less the limiter's own counters (charged before the marker, as always) and the
  // record of the email that tells Ikenna (WIN-2, marker-alerts.emulator.test.mjs).
  const snapshot = async () => { const d = (await get('')) || {}; delete d.rate_limits; delete d.quiz_locks; delete d.ops; return d; };
  test('a failed hardball mark: the database is byte-for-byte what it was', async () => {
    const editions = openNow();
    marker.hardball = false;
    await call('hardball', { answer: 'wrong' }, { editions });               // one try used, on purpose
    const before = await snapshot();
    marker.mode = 'down';
    assert.equal((await call('hardball', { answer: 'again' }, { editions })).code, 'marker_unavailable');
    assert.deepEqual(await snapshot(), before);
  });
  test('a failed essay mark: the database is byte-for-byte what it was', async () => {
    const editions = openNow();
    await call('hardball', { answer: 'by the lantern' }, { editions });
    const before = await snapshot();
    marker.mode = 'down';
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions })).code, 'marker_unavailable');
    assert.deepEqual(await snapshot(), before);
  });
});

describe('QUIZ-1.1 · one write, and no lock across the marker', () => {
  const writes = () => counters.writes.filter((w) => w.method === 'PATCH');
  test('a finished attempt lands in ONE update carrying every path', async () => {
    const editions = openNow();
    await call('hardball', { answer: 'by the lantern' }, { editions });
    counters.writes = [];
    await call('submit', { mcqAnswers: RIGHT, essayAnswers: ESSAYS }, { editions });
    const w = writes();
    assert.equal(w.length, 1, `${w.length} PATCHes`);
    assert.deepEqual(w[0].keys.map((k) => (k.startsWith(`points/${UID}/history/`) ? `points/${UID}/history/<push>` : k)).sort(), [
      `cms_stories/${SLUG}/quizMeta/attemptCount`, `editions/test-edition/attempts/${UID}/${SLUG}`, `editions/test-edition/scores/${UID}`,
      `points/${UID}/history/<push>`, `points/${UID}/total`, `quizAttemptCounted/${UID}/${SLUG}`, `quiz_attempts/${UID}/${SLUG}`,
      `quiz_submissions/${UID}/${SLUG}`, `userStoryTiers/${UID}/${SLUG}`,
    ].sort());
  });
  test('a failed hardball lands in ONE update carrying every path', async () => {
    const editions = openNow();
    marker.hardball = false;
    await call('hardball', { answer: 'wrong' }, { editions });
    counters.writes = [];
    await call('hardball', { answer: 'wrong again' }, { editions });
    const w = writes();
    assert.equal(w.length, 1, `${w.length} PATCHes`);
    assert.deepEqual(w[0].keys.sort(), [
      `cms_stories/${SLUG}/quizMeta/attemptCount`, `editions/test-edition/attempts/${UID}/${SLUG}`, `quizAttemptCounted/${UID}/${SLUG}`,
      `quiz_attempts/${UID}/${SLUG}`, `quiz_submissions/${UID}/${SLUG}`,
    ].sort());
  });
  test('the reader\'s lock is not held while the marker runs (hardball and essays)', async () => {
    const seen = [];
    marker.before = async () => { seen.push(await get(`quiz_locks/${UID}`)); };
    await take();
    assert.deepEqual(seen, [null, null]);
  });
});

describe('QUIZ-1.1 · resets during an edition', () => {
  test('an our-fault retake that fails the hardball REPLACES the old edition score with 0', async () => {
    const editions = openNow();
    await take({ editions }, { mcq: [0, 0, 0] });                              // 25
    await reset(UID, 'ours', { editions });
    marker.hardball = false;
    await call('hardball', { answer: 'x' }, { editions });
    const r = await call('hardball', { answer: 'y' }, { editions });
    assert.equal(r.scored.edition, 'test-edition');
    assert.equal((await get(`editions/test-edition/scores/${UID}`)).points, 0, 'replaced, not kept');
  });
  test('the reset records the fault it was given', async () => {
    const editions = openNow();
    await take({ editions });
    await reset(UID, 'other', { editions });
    assert.equal((await get(`editions/test-edition/resets/${UID}/${SLUG}`)).fault, 'other');
  });
});

// ── RULING 1 (Ikenna, 29 Nov): all-time points after a founder reset ─────────────────────────────
// Our fault: the retake's points REPLACE the earlier attempt's. Any other reason: the retake earns no
// all-time points. Never paid twice. Whatever a retake changes, its history line (type 'quiz') says
// so, and the audit's quiz term (scripts/leaderboard-audit.mjs, quizPointsInWindow) still certifies.
describe('RULING 1 · all-time points after a reset: replaced (ours) or kept (other), never paid twice', () => {
  /** The three numbers that must agree: the total, the audit's quiz term, the 'quiz' history lines. */
  async function books(uid = UID) {
    const total = (await get(`points/${uid}/total`)) || 0;
    const subs = (await get(`quiz_submissions/${uid}`)) || {};
    const audit = Object.values(subs).reduce((s, r) => s + quizPointsInWindow(r, (t) => typeof t === 'number'), 0);
    const lines = Object.values((await get(`points/${uid}/history`)) || {}).filter((h) => h.type === 'quiz');
    return { total, audit, history: lines.reduce((s, h) => s + h.amount, 0), lines };
  }
  const certified = async (n) => {
    const b = await books();
    assert.deepEqual([b.total, b.audit, b.history], [n, n, n], `total / audit quiz term / history: ${JSON.stringify(b)}`);
    return b;
  };
  const failHardball = async (opts) => { marker.hardball = false; await call('hardball', { answer: 'x' }, opts); const r = await call('hardball', { answer: 'y' }, opts); marker.hardball = true; return r; };

  test('our fault, retake scores higher: 25 is REPLACED by 50; one history line of +25 says it was a retake', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    await reset(UID, 'ours');
    const r = await take();                                                   // 50
    assert.equal(r.scored.allTimePoints, 25, 'the total moved by the difference');
    const b = await certified(50);
    assert.equal(b.lines.length, 2);
    const line = b.lines.find((l) => l.amount === 25 && /retake/.test(l.description));
    assert.ok(line, JSON.stringify(b.lines));
    assert.equal(line.slug, SLUG);
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.deepEqual([sub.pointsAwarded, sub.tier, sub.retake.fault, sub.retake.priorPoints, sub.retake.change], [50, 'platinum', 'ours', 25, 25]);
  });
  test('our fault, retake scores lower: 50 is REPLACED by 25; the line is −25', async () => {
    await take();                                                             // 50
    await reset(UID, 'ours');
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    const b = await certified(25);
    assert.ok(b.lines.some((l) => l.amount === -25 && /retake/.test(l.description)), JSON.stringify(b.lines));
  });
  test('our fault, retake fails the hardball: the 25 is replaced by 0', async () => {
    await take({}, { mcq: [0, 0, 0] });
    await reset(UID, 'ours');
    await failHardball();
    await certified(0);
    assert.equal((await get(`quiz_submissions/${UID}/${SLUG}`)).pointsAwarded, 0);
  });
  test('any other reason: the retake earns NO all-time points; the 25 already paid stands; no new line', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    await reset(UID, 'other');
    const r = await take();                                                   // would be 50
    assert.deepEqual([r.scored.allTimePoints, r.result.pointsAwarded], [0, 0], 'the card shows no Scribbles earned');
    const b = await certified(25);
    assert.equal(b.lines.length, 1);
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.deepEqual([sub.pointsAwarded, sub.tier, sub.retake.fault, sub.retake.change], [25, 'platinum', 'other', 0]);
  });
  test('any other reason, retake fails the hardball: the 25 still stands', async () => {
    await take({}, { mcq: [0, 0, 0] });
    await reset(UID, 'other');
    await failHardball();
    await certified(25);
  });
  test('two resets before the retake: what was paid is kept, and the LAST fault rules', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    await reset(UID, 'ours');
    await call('hardball', { answer: 'by the lantern' });                     // a retake begun, not finished
    await reset(UID, 'other');
    await take();
    await certified(25);
  });
  test('a bulk reset keeps what each reader was paid', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    assert.equal((await reset(undefined, 'ours', { action: 'bulk' })).resetCount, 1);
    await take();
    await certified(50);
  });
  test('the reset record is used up by the retake: a later reset starts from the retake', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25
    await reset(UID, 'ours');
    await take();                                                             // 50
    assert.equal(await get(`quiz_resets/${UID}/${SLUG}`), null);
    await reset(UID, 'ours');
    await take({}, { mcq: [0, 0, 0] });                                       // back to 25
    await certified(25);
  });
  test('a reset of an attempt never finished (nothing paid): the retake pays in full, whatever the fault', async () => {
    await call('hardball', { answer: 'by the lantern' });
    await reset(UID, 'other');
    await take();
    await certified(50);
  });
  test('the audit counts each payment at its own date: a window holding only the retake certifies only its change', async () => {
    await take({}, { mcq: [0, 0, 0] });                                       // 25, before the split
    const split = Date.now() + 1;
    while (Date.now() <= split) { /* the next millisecond */ }
    await reset(UID, 'ours');
    await take();                                                             // +25, after it
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.equal(quizPointsInWindow(sub, (t) => t > split), 25);
    assert.equal(quizPointsInWindow(sub, (t) => t <= split), 25);
    assert.equal(quizPointsInWindow(sub, () => true), 50);
  });
  test('a first attempt keeps the shape it always had: no paid, no retake', async () => {
    await take();
    const sub = await get(`quiz_submissions/${UID}/${SLUG}`);
    assert.equal(sub.paid, undefined);
    assert.equal(sub.retake, undefined);
    await certified(50);
  });
});
