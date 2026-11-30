// QUIZ-2 — THE EDITION'S NEW NODES, AGAINST THE REAL RULES (emulator). Every one is written by the
// server (the board job and the close, through the guard, as the service account), so no client writes
// any of them, founders included.
//
//   editions/{id}/board            anyone reads (the public board: eligible readers only, bounded)
//   editions/{id}/close            founders read (who was eligible at the close, and the final standings)
//   ops/edition_test_accounts      nobody (the private list of test accounts kept off the board)
//
// The scores stay as QUIZ-1 left them: each reader reads their own, nobody reads the whole node.
//
//   npm run test:rules
import { test, before, after, beforeEach, describe } from 'node:test';
import { makeEnv, seed, assertFails, assertSucceeds, OWNER, STRANGER, FOUNDER_A } from './helpers.mjs';

const ED = 'winter-2026';
const BOARD = { as: 'live', at: 1, updatedAt: 1, eligible: 1, rows: [{ rank: 1, name: 'Ada', points: 50, reachedAt: 1 }] };
const CLOSE = { at: 2, capturedAt: 3, members: { [OWNER]: { tier: 'gold', eligible: true, reason: 'eligible' } }, standings: { [OWNER]: { points: 50, reachedAt: 1, rankKey: 1, attemptKey: 'k' } } };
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
    [`editions/${ED}/board`]: BOARD,
    [`editions/${ED}/close`]: CLOSE,
    [`editions/${ED}/scores/${OWNER}`]: { points: 50, reachedAt: 1, rankKey: 1, attemptKey: 'k' },
    [`ops/edition_test_accounts/${STRANGER}`]: true,
  });
});
const everyone = () => [['anyone', anon], ['a reader', owner], ['another reader', stranger], ['a founder', founder]];

describe('QUIZ-2 · the public board', () => {
  for (const [who, db] of [['signed out', () => anon], ['a reader', () => owner]]) {
    test(`${who} reads editions/{id}/board`, async () => { await assertSucceeds(db().ref(`editions/${ED}/board`).get()); });
  }
  test('nobody writes it, founders included', async () => {
    for (const [, db] of everyone()) {
      await assertFails(db.ref(`editions/${ED}/board`).set(BOARD));
      await assertFails(db.ref(`editions/${ED}/board/rows/0/points`).set(9999));
      await assertFails(db.ref(`editions/${ED}/board`).remove());
    }
  });
  test('the scores stay private: nobody reads the whole node, a reader reads only their own', async () => {
    for (const [, db] of everyone()) await assertFails(db.ref(`editions/${ED}/scores`).get());
    await assertSucceeds(owner.ref(`editions/${ED}/scores/${OWNER}`).get());
    await assertFails(stranger.ref(`editions/${ED}/scores/${OWNER}`).get());
  });
});

describe('QUIZ-2 · the close', () => {
  test('founders read it; readers and the signed-out do not', async () => {
    await assertSucceeds(founder.ref(`editions/${ED}/close`).get());
    for (const db of [anon, owner, stranger]) await assertFails(db.ref(`editions/${ED}/close`).get());
    await assertFails(owner.ref(`editions/${ED}/close/members/${OWNER}`).get());
  });
  test('nobody writes it, founders included', async () => {
    for (const [, db] of everyone()) {
      await assertFails(db.ref(`editions/${ED}/close`).set(CLOSE));
      await assertFails(db.ref(`editions/${ED}/close/members/${OWNER}/eligible`).set(false));
    }
  });
});

describe('QUIZ-2 · the private test-account list', () => {
  test('nobody reads it or writes it, founders included', async () => {
    for (const [, db] of everyone()) {
      await assertFails(db.ref('ops/edition_test_accounts').get());
      await assertFails(db.ref(`ops/edition_test_accounts/${STRANGER}`).get());
      await assertFails(db.ref(`ops/edition_test_accounts/${OWNER}`).set(true));
    }
  });
});
