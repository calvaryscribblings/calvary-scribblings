// QUIZ-1 — THE QUIZ NODES, AGAINST THE REAL RULES (emulator). Marking moved to /api/quiz, which writes
// with the service account (rules don't apply to it), so no client writes any of these any more.
//
//   cms_quizzes/{slug}                      public; questions and options only, no answer field, founders included
//   cms_quiz_answers/{slug}                 founders read and write; nobody else reads it
//   quiz_submissions/{uid}, userStoryTiers/{uid}   the reader (and founders) read their own; no client writes
//   quiz_attempts/{uid}                     the reader reads their own; no client writes
//   quiz_locks                              nobody
//   quiz_resets/{uid}                       founders read; no client writes (ruling 1)
//   editions/{id}/scores|attempts/{uid}     the reader (and founders) read their own; no client writes
//   editions/{id}/resets                    founders read; no client writes
//   storyReads/{slug}/{uid}                 no client writes (the read rule is unchanged this round)
//
//   npm run test:rules
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, seed, assertFails, assertSucceeds, OWNER, STRANGER, FOUNDER_A } from './helpers.mjs';

const SLUG = 'probe-quiz-story';
const PUBLIC = { mode: 'story', approvedAt: 1, hardball: { question: 'q', helperText: 'h' }, mcqs: [{ question: 'm', options: ['a', 'b', 'c', 'd'] }], essays: [{ question: 'e' }] };
const ANSWERS = { mcqs: [{ correctAnswer: 1, explanation: 'x' }], hardball: { keywords: ['k'], minMatches: 1 }, essays: [{ keywordPool: ['p'], requiredMatches: 1 }] };
const SUB = { hardballPassed: true, attemptIndex: 1, tier: 'gold', pointsAwarded: 45, submittedAt: 1 };

let env, owner, stranger, founder, anon;
before(async () => {
  env = await makeEnv();
  owner = env.authenticatedContext(OWNER).database();
  stranger = env.authenticatedContext(STRANGER).database();
  founder = env.authenticatedContext(FOUNDER_A).database();
  anon = env.unauthenticatedContext().database();
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearDatabase();
  await seed(env, {
    [`cms_quizzes/${SLUG}`]: PUBLIC,
    [`cms_quiz_answers/${SLUG}`]: ANSWERS,
    [`quiz_submissions/${OWNER}/${SLUG}`]: SUB,
    [`userStoryTiers/${OWNER}/${SLUG}`]: { tier: 'gold', scorePct: 90, completedAt: 1 },
    [`quiz_attempts/${OWNER}/${SLUG}`]: { key: 'k', stage: 'done', tries: 1 },
    [`quiz_locks/${OWNER}`]: { until: 1, id: 'x' },
    [`quiz_resets/${OWNER}/${SLUG}`]: { fault: 'ours', at: 1, by: FOUNDER_A, prior: { pointsAwarded: 25, submittedAt: 1 } },
    [`editions/test-edition/scores/${OWNER}`]: { points: 45, reachedAt: 1, rankKey: 1, attemptKey: 'k' },
    [`editions/test-edition/attempts/${OWNER}/${SLUG}`]: { key: 'k', at: 1, points: 45 },
    [`editions/test-edition/resets/${OWNER}/${SLUG}`]: { fault: 'ours', at: 1, by: FOUNDER_A },
    [`storyReads/${SLUG}/${STRANGER}`]: { at: 1 },
  });
});

const everyone = () => [['signed out', anon], ['the reader', owner], ['another reader', stranger], ['a founder', founder]];

describe('QUIZ-1 · cms_quizzes holds questions, never answers', () => {
  test('anyone still reads a quiz\'s questions', async () => {
    await assertSucceeds(anon.ref(`cms_quizzes/${SLUG}`).get());
  });
  test('a founder writes a quiz without answers', async () => {
    await assertSucceeds(founder.ref('cms_quizzes/new-quiz').set(PUBLIC));
    await assertSucceeds(founder.ref(`cms_quizzes/${SLUG}/approvedAt`).set(2));
  });
  for (const [field, path, value] of [
    ['correctAnswer', 'mcqs/0/correctAnswer', 1], ['explanation', 'mcqs/0/explanation', 'x'],
    ['hardball keywords', 'hardball/keywords', ['k']], ['hardball minMatches', 'hardball/minMatches', 1],
    ['essay keywordPool', 'essays/0/keywordPool', ['p']], ['essay requiredMatches', 'essays/0/requiredMatches', 1],
  ]) {
    test(`no ${field}, founders included, alone or inside a whole quiz`, async () => {
      await assertFails(founder.ref(`cms_quizzes/${SLUG}/${path}`).set(value));
      const whole = JSON.parse(JSON.stringify(PUBLIC));
      const [head, ...rest] = path.split('/');
      let at = whole[head];
      for (const seg of rest.slice(0, -1)) at = at[seg];
      at[rest[rest.length - 1]] = value;
      await assertFails(founder.ref('cms_quizzes/another-quiz').set(whole));
    });
  }
});

describe('QUIZ-1 · cms_quiz_answers: founders and the server only', () => {
  test('a founder reads and writes it', async () => {
    await assertSucceeds(founder.ref(`cms_quiz_answers/${SLUG}`).get());
    await assertSucceeds(founder.ref('cms_quiz_answers/new-quiz').set(ANSWERS));
  });
  for (const [who, db] of [['signed out', () => anon], ['a reader', () => owner]]) {
    test(`${who} can neither read nor write it`, async () => {
      await assertFails(db().ref(`cms_quiz_answers/${SLUG}`).get());
      await assertFails(db().ref('cms_quiz_answers').get());
      await assertFails(db().ref(`cms_quiz_answers/${SLUG}`).set(null));
    });
  }
});

describe('QUIZ-1 · the reader\'s quiz records: read your own, write none', () => {
  test('the reader reads their own submission, tier, attempt and edition records', async () => {
    await assertSucceeds(owner.ref(`quiz_submissions/${OWNER}/${SLUG}`).get());
    await assertSucceeds(owner.ref(`userStoryTiers/${OWNER}/${SLUG}`).get());
    await assertSucceeds(owner.ref(`quiz_attempts/${OWNER}/${SLUG}`).get());
    await assertSucceeds(owner.ref(`editions/test-edition/scores/${OWNER}`).get());
    await assertSucceeds(owner.ref(`editions/test-edition/attempts/${OWNER}/${SLUG}`).get());
  });
  test('another reader reads none of them', async () => {
    for (const p of [`quiz_submissions/${OWNER}`, `userStoryTiers/${OWNER}`, `quiz_attempts/${OWNER}`, `editions/test-edition/scores/${OWNER}`, `editions/test-edition/attempts/${OWNER}`, `editions/test-edition/resets/${OWNER}`]) {
      await assertFails(stranger.ref(p).get());
    }
  });
  test('a founder reads the resets; a reader does not', async () => {
    await assertSucceeds(founder.ref(`editions/test-edition/resets/${OWNER}/${SLUG}`).get());
    await assertFails(owner.ref(`editions/test-edition/resets/${OWNER}/${SLUG}`).get());
    await assertSucceeds(founder.ref(`quiz_resets/${OWNER}/${SLUG}`).get());
    await assertFails(owner.ref(`quiz_resets/${OWNER}/${SLUG}`).get());
  });
  for (const [who, dbf] of [['the reader', () => owner], ['a founder', () => founder]]) {
    test(`${who} cannot write, overwrite or delete a submission, a tier or an attempt`, async () => {
      const db = dbf();
      await assertFails(db.ref(`quiz_submissions/${OWNER}/${SLUG}`).set({ ...SUB, pointsAwarded: 50 }));
      await assertFails(db.ref(`quiz_submissions/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`quiz_submissions/${OWNER}/another-story`).set(SUB));
      await assertFails(db.ref(`userStoryTiers/${OWNER}/${SLUG}`).set({ tier: 'platinum', scorePct: 100, completedAt: 2 }));
      await assertFails(db.ref(`userStoryTiers/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`quiz_attempts/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`quiz_attempts/${OWNER}/${SLUG}`).set({ key: 'k', stage: 'main', tries: 0 }));
    });
  }
  test('the multi-path write a cached quiz card makes is refused whole', async () => {
    await assertFails(owner.ref().update({
      [`quiz_submissions/${OWNER}/another-story`]: SUB,
      [`userStoryTiers/${OWNER}/another-story`]: { tier: 'gold', scorePct: 90, completedAt: 2 },
    }));
  });
  test('nobody writes an edition record, or reads or takes a lease', async () => {
    for (const [, db] of everyone()) {
      await assertFails(db.ref(`editions/test-edition/scores/${OWNER}`).set({ points: 9999, reachedAt: 1, rankKey: 1, attemptKey: 'k' }));
      await assertFails(db.ref(`editions/test-edition/attempts/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`editions/test-edition/resets/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`quiz_locks/${OWNER}`).get());
      await assertFails(db.ref(`quiz_locks/${OWNER}`).set(null));
      await assertFails(db.ref(`quiz_resets/${OWNER}/${SLUG}`).set(null));
      await assertFails(db.ref(`quiz_resets/${OWNER}/${SLUG}`).set({ fault: 'ours', at: 2, by: FOUNDER_A, prior: { pointsAwarded: 0 } }));
    }
  });
});

describe('QUIZ-1 · storyReads: the read counter writes it, and nobody else', () => {
  test('a reader cannot create their own ledger entry (it unlocks a quiz)', async () => {
    await assertFails(owner.ref(`storyReads/${SLUG}/${OWNER}`).set({ at: Date.now() - 1000 }));
    await assertFails(founder.ref(`storyReads/${SLUG}/${FOUNDER_A}`).set({ at: Date.now() - 1000 }));
  });
  test('nor delete one', async () => {
    await assertFails(stranger.ref(`storyReads/${SLUG}/${STRANGER}`).set(null));
  });
  test('its read rule is unchanged this round', async () => {
    assert.ok((await assertSucceeds(anon.ref(`storyReads/${SLUG}`).get())).exists());
  });
});
