// WIN-4.2, ruling 105 — a quiz cut from fifteen questions to ten, through the real /api/quiz, on the database
// emulator with the marker stood in for. Invented records only.
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { install, uninstall, wipe, get, patch, request, context, tokenFor, marker, resetMarker } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const SLUG = 'quiz1-ten-fixture';
const UID = 'quiz1ReaderUid00000000000001';
const RIGHT = Array(10).fill(1);
const ESSAY = ['The answer, long enough for the fixture, about the tide.'];
async function call(action, body = {}) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token: tokenFor(UID) }));
  const res = await handleQuiz(ctx, { editions: [] });
  await settle();
  return { status: res.status, ...(await res.json()) };
}
const submit = (mcqAnswers) => call('submit', { mcqAnswers, essayAnswers: ESSAY });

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
    [`cms_quizzes/${SLUG}`]: { mode: 'story', approvedAt: 1, hardball: { question: 'Fixture hardball?' }, mcqs: Array.from({ length: 10 }, (_, i) => ({ question: `q${i}`, options: ['w', 'x', 'y', 'z'] })), essays: [{ question: 'The essay?' }] },
    [`cms_quiz_answers/${SLUG}`]: { mcqs: Array.from({ length: 10 }, () => ({ correctAnswer: 1 })), hardball: { keywords: ['lantern'], minMatches: 1 }, essays: [{ keywordPool: ['tide'], requiredMatches: 1 }], setAsideQuestions: [{ question: 'Set aside?', options: ['w', 'x'], correctAnswer: 0 }] },
    [`storyReads/${SLUG}/${UID}`]: 1_790_000_000_000,
  });
});

describe('ruling 105 · a page opened while the quiz had fifteen questions', () => {
  test('fifteen answers: the first ten are marked and kept, out of eleven', async () => {
    await call('hardball', { answer: 'by the lantern' });
    // The five that went are wrong, and one is no option at all: none of it counts.
    const r = await submit([...RIGHT, 0, 0, 0, 9, null]);
    assert.deepEqual([r.status, r.result?.tier, r.result?.mcqScore, r.result?.totalPercent], [200, 'platinum', 10, 100]);
    assert.deepEqual((await get(`quiz_submissions/${UID}/${SLUG}`)).mcqAnswers, RIGHT);
    assert.deepEqual((await get(`quiz_attempts/${UID}/${SLUG}`)).mcqAnswers, RIGHT);
  });
  test('a wrong answer among the first ten still counts', async () => {
    await call('hardball', { answer: 'by the lantern' });
    const r = await submit([...RIGHT.slice(0, 9), 0, 1, 1, 1, 1, 1]);
    assert.deepEqual([r.result.tier, r.result.mcqScore], ['gold', 9]);
  });
  test('too few, or not a list, is still refused, and nothing is used up', async () => {
    await call('hardball', { answer: 'by the lantern' });
    for (const bad of [RIGHT.slice(1), [], undefined, { ...RIGHT }, [...RIGHT.slice(1), null, 1, 1]]) assert.equal((await submit(bad)).code, 'bad_request');
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).stage, 'main');
  });
  test('a result of fifteen answers earned before stays as it was, and its review has the ten that are left', async () => {
    const old = { hardballPassed: true, attemptIndex: 1, mcqAnswers: [0, ...Array(14).fill(1)], essayAnswers: ESSAY, mcqScore: 14, essayScore: 1, totalPercent: 93.75, tier: 'gold', pointsAwarded: 45, submittedAt: 5 };
    await patch({ [`quiz_submissions/${UID}/${SLUG}`]: old });
    const r = await call('review');
    assert.deepEqual([r.mcqs.length, r.mcqs[0], r.mcqs[9]], [10, { chosen: 0, correct: 1 }, { chosen: 1, correct: 1 }]);
    assert.deepEqual(await get(`quiz_submissions/${UID}/${SLUG}`), old);
  });
});
