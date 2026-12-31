// WIN-4.3, ruling 108 — the sheet tells a reader that Claude is sent their answers and the story, "never your name
// or account". This holds it to that: every request the endpoint makes to Anthropic, whole (the address, the
// headers and the body), carries nothing of who is asking. The real /api/quiz, on the database emulator, with the
// marker stood in for. Invented records only.
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { install, uninstall, wipe, patch, request, context, tokenFor, marker, resetMarker } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';

const SLUG = 'quiz1-privacy-fixture';
const UID = 'quiz1ReaderUid00000000000001';
const DAY = 86400000;
// Each is a word found nowhere else in the fixture.
const READER = { uid: UID, name: 'Marisol Quillfeather', username: 'quillfeather_m', email: 'marisol.q@reader.example' };
const EDITION = () => [{ id: 'test-edition', opensAt: Date.now() - DAY, closesAt: Date.now() + DAY }];
const ANSWER = 'By the lantern on the sill.';
const ESSAYS = ['The first essay, long enough, about the tide coming in.', 'The second essay, long enough, about the gull on the wall.', 'The third essay, long enough, about the rope by the door.'];
async function call(action, body, editions) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token: tokenFor(UID) }));
  const res = await handleQuiz(ctx, { editions });
  await settle();
  return { status: res.status, ...(await res.json()) };
}
async function seed(essays, mode, extra = {}) {
  await patch({
    [`cms_stories_index/${SLUG}`]: { title: 'The Fixture Lamp', author: 'Ada Fixture', published: true },
    [`cms_stories/${SLUG}/quizMeta`]: { hasQuiz: true, attemptCount: 0 },
    [`story_bodies/${SLUG}`]: { content: '<p>Invented fixture text.</p>' },
    [`cms_quizzes/${SLUG}`]: { mode, approvedAt: 1, hardball: { question: 'Fixture hardball?' }, mcqs: [{ question: 'q', options: ['w', 'x'] }], essays: Array.from({ length: essays }, (_, i) => ({ question: `Essay question ${i}?` })) },
    [`cms_quiz_answers/${SLUG}`]: { mcqs: [{ correctAnswer: 1 }], hardball: { keywords: ['lantern'], minMatches: 1 }, essays: Array.from({ length: essays }, () => ({ keywordPool: ['tide'], requiredMatches: 1 })) },
    [`storyReads/${SLUG}/${UID}`]: 1_790_000_000_000,
    [`users/${UID}`]: { displayName: READER.name, username: READER.username, email: READER.email, createdAt: 5 },
    [`users_private/${UID}`]: { email: READER.email },
    ...extra,
  });
}
/** What went out, and that none of it says who is asking. */
function nobody(calls) {
  assert.equal(marker.calls.length, calls);
  for (const { sent } of marker.calls) {
    for (const [what, value] of Object.entries(READER)) for (const part of [value, ...value.split(/[ @]/)]) assert.ok(!sent.toLowerCase().includes(part.toLowerCase()), `the request carries the reader's ${what}`);
    assert.ok(!sent.includes(tokenFor('')), 'or their sign-in');
    assert.deepEqual(Object.keys(JSON.parse(sent.slice(sent.indexOf('\n', sent.indexOf('\n') + 1) + 1))).sort(), ['max_tokens', 'messages', 'model', 'system', 'tool_choice', 'tools'], 'no field for who is asking');
  }
}

before(install);
after(uninstall);
beforeEach(async () => { resetMarker(); await wipe(); });

describe('ruling 108 · what Claude is sent never says whose answers they are', () => {
  for (const [name, mode, essays, editions] of [['a story’s quiz', 'story', 1, []], ['a long read’s quiz', 'reader', 3, []], ['an attempt while an edition is open', 'story', 1, EDITION()]]) {
    test(`${name}: both tries at the check, then the essays`, async () => {
      await seed(essays, mode);
      marker.essays = Array(essays).fill(1);
      marker.hardball = false;
      assert.equal((await call('hardball', { answer: ANSWER }, editions)).passed, false);
      marker.hardball = true;
      assert.equal((await call('hardball', { answer: ANSWER }, editions)).passed, true);
      const mine = ESSAYS.slice(0, essays);
      assert.equal((await call('submit', { mcqAnswers: [1], essayAnswers: mine }, editions)).status, 200);
      nobody(3);
      // And it does carry what the sheet says it carries.
      for (const c of marker.calls) assert.ok(c.prompt.includes('Invented fixture text.') && c.prompt.includes('"The Fixture Lamp" by Ada Fixture'));
      assert.ok(marker.calls[0].prompt.includes(ANSWER) && mine.every((e) => marker.calls[2].prompt.includes(e)));
    });
  }
  test('an attempt for the edition only, by a reader with an old result; and a call asked twice', async () => {
    await seed(1, 'story', { [`quiz_submissions/${UID}/${SLUG}`]: { hardballPassed: true, attemptIndex: 1, mcqAnswers: [1], essayAnswers: [ESSAYS[0]], tier: 'gold', pointsAwarded: 45, submittedAt: 5 } });
    const down = marker.mode; let n = 0;
    marker.mode = () => (n++ ? new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input: { hardball: { passed: true, confidence: 'high', reasoning: 'r' } } }] })) : new Response('{}', { status: 529, headers: { 'retry-after': '0' } }));
    assert.equal((await call('hardball', { answer: ANSWER }, EDITION())).passed, true);
    marker.mode = down; marker.essays = [1];
    assert.equal((await call('submit', { mcqAnswers: [1], essayAnswers: [ESSAYS[0]] }, EDITION())).scored.edition, 'test-edition');
    nobody(3);
  });
});
