// WIN-4.1, ruling 103 — a ten-question, one-essay quiz through the real /api/quiz, on the database emulator
// with the marker stood in for. Invented records only.
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { install, uninstall, wipe, get, set, patch, request, context, tokenFor, marker, resetMarker } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const SLUG = 'quiz1-one-essay-fixture';
const UID = 'quiz1ReaderUid00000000000001';
const DAY = 86400000;
const RIGHT = Array(10).fill(1);
const FIRST = 'The first answer, long enough for the fixture, about the tide.';
const SECOND = 'The second answer, long enough for the fixture, about the gull.';
const openNow = () => [{ id: 'test-edition', opensAt: Date.now() - DAY, closesAt: Date.now() + DAY }];
async function call(action, body = {}, editions = []) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token: tokenFor(UID) }));
  const res = await handleQuiz(ctx, { editions });
  await settle();
  return { status: res.status, ...(await res.json()) };
}
const check = (editions) => call('hardball', { answer: 'by the lantern' }, editions);

before(install);
after(uninstall);
beforeEach(async () => {
  resetMarker();
  marker.essays = [1];
  await wipe();
  await patch({
    [`cms_stories_index/${SLUG}`]: { title: 'Fixture Story', author: 'Ada Fixture', published: true },
    [`cms_stories/${SLUG}/quizMeta`]: { hasQuiz: true, attemptCount: 0 },
    [`story_bodies/${SLUG}`]: { content: '<p>Invented fixture text.</p>' },
    [`cms_quizzes/${SLUG}`]: { mode: 'story', approvedAt: 1, hardball: { question: 'Fixture hardball?' }, mcqs: Array.from({ length: 10 }, (_, i) => ({ question: `q${i}`, options: ['w', 'x', 'y', 'z'] })), essays: [{ question: 'The essay that stays?' }] },
    [`cms_quiz_answers/${SLUG}`]: { mcqs: Array.from({ length: 10 }, () => ({ correctAnswer: 1 })), hardball: { keywords: ['lantern'], minMatches: 1 }, essays: [{ keywordPool: ['tide'], requiredMatches: 1 }], setAsideEssays: [{ question: 'The essay set aside?', keywordPool: ['set-aside-kw'], requiredMatches: 1 }] },
    [`storyReads/${SLUG}/${UID}`]: 1_790_000_000_000,
  });
});

describe('ruling 103 · a one-essay quiz, from the check to the result', () => {
  test('a first attempt: eleven marks, Platinum, both scores', async () => {
    const editions = openNow();
    assert.equal((await check(editions)).passed, true);
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST] }, editions);
    assert.deepEqual([r.status, r.result.tier, r.result.mcqScore, r.result.essayScore, r.result.totalPercent, r.result.essayEvals.length], [200, 'platinum', 10, 1, 100, 1]);
    assert.deepEqual(r.scored, { allTime: true, allTimePoints: 50, edition: 'test-edition', editionPoints: 50 });
  });
  test('the essay missed is one mark: Gold', async () => {
    marker.essays = [0];
    await check();
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST] });
    assert.deepEqual([r.result.tier, r.result.pointsAwarded], ['gold', 45]);
  });
  test('an attempt for the edition only, and an old result with two essays left as it was', async () => {
    const old = { hardballPassed: true, attemptIndex: 1, mcqAnswers: Array(10).fill(0), essayAnswers: [FIRST, SECOND], mcqScore: 8, essayScore: 2, totalPercent: 83.33, tier: 'silver', pointsAwarded: 40, submittedAt: 5 };
    await patch({ [`quiz_submissions/${UID}/${SLUG}`]: old, [`points/${UID}/total`]: 40 });
    assert.equal((await call('review')).mcqs.length, 10, 'the old result still reviews');
    const editions = openNow();
    await check(editions);
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST] }, editions);
    assert.deepEqual(r.scored, { allTime: false, allTimePoints: 0, edition: 'test-edition', editionPoints: 50 });
    assert.deepEqual(await get(`quiz_submissions/${UID}/${SLUG}`), old);
    assert.equal(await get(`points/${UID}/total`), 40);
  });
});

describe('ruling 103 · a page or an app opened before the change', () => {
  test('two answers: the first is marked and kept, the second is ignored', async () => {
    await check();
    const r = await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST, SECOND] });
    assert.deepEqual([r.status, r.result?.tier, r.result?.essayEvals.length], [200, 'platinum', 1]);
    const { prompt } = marker.calls.at(-1);
    assert.ok(prompt.includes(FIRST) && !prompt.includes(SECOND), 'the marker saw the first answer only');
    assert.ok(!prompt.includes('set aside') && !prompt.includes('set-aside-kw'), 'and nothing that was set aside');
    assert.deepEqual((await get(`quiz_submissions/${UID}/${SLUG}`)).essayAnswers, [FIRST]);
  });
  test('an extra answer too short to pass does not matter; the one that counts still does', async () => {
    await check();
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: ['short', SECOND] })).status, 400);
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST, ''] })).status, 200);
  });
  test('too few, or not a list, is still refused, and nothing is used up', async () => {
    await check();
    for (const essayAnswers of [[], undefined, FIRST, { 0: FIRST }]) assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers })).code, 'bad_request');
    assert.equal(marker.calls.length, 1);
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).stage, 'main');
  });
  test('a quiz that still has two essays wants two', async () => {
    await set(`cms_quizzes/${SLUG}/essays`, [{ question: 'a' }, { question: 'b' }]);
    marker.essays = [1, 1];
    await check();
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST] })).code, 'bad_request');
    assert.equal((await call('submit', { mcqAnswers: RIGHT, essayAnswers: [FIRST, SECOND] })).result.essayScore, 2);
  });
});
