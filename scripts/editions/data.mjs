// QUIZ-2 — what the edition jobs read, shared by board.mjs, close.mjs and the audit. Read-only: every
// function takes the guard (or a read-only handle) and only calls get().
//
// It prints nothing. The callers print counts only (W12: Actions logs are public).
import { QUIZ_EDITIONS, quizEditionsFrom } from '../../app/lib/quizEditions.js';
import { WINTER_2026, quizEdition } from '../../app/lib/leaderboards.js';
import { isId } from '../../app/lib/ids.js';

/** The private list of test accounts kept off the board. */
export const TEST_ACCOUNTS_PATH = 'ops/edition_test_accounts';
/** The W17 live test reader (tests/live/test-reader.mjs) is a test account by definition. */
export const LIVE_TEST_READER_PATH = 'ops/live_test_reader';
/** Test buyers (functions/api/_money.js TEST_BUYERS_PATH) are test accounts too. */
export const TEST_BUYERS_PATH = 'ops/test_buyers';

/**
 * QUIZ-2.1 — THE TESTS' WAY TO RUN THE REAL JOBS. The shipped config has no dates, so the jobs run as
 * whole processes (tests/quiz/edition-logs.emulator.test.mjs: what reaches a public log) would have
 * nothing to do. EDITION_TEST_OPENS_AT (epoch ms, 00:00 London) dates Winter 2026 for that run, and
 * ONLY when the database emulator is the target: with FIREBASE_DATABASE_EMULATOR_HOST unset (every
 * production run) it is ignored. Null when not in force.
 */
export function testEditionBoard(env = process.env) {
  if (!env.FIREBASE_DATABASE_EMULATOR_HOST || !env.EDITION_TEST_OPENS_AT) return null;
  // A test that dates the edition means it to be ON (QUIZ-2.2: dated AND approved).
  return quizEdition({ ...WINTER_2026, opensAt: Number(env.EDITION_TEST_OPENS_AT), termsApproved: true });
}

/** The LIVE quiz editions (dated AND approved), from the config (app/lib/leaderboards.js → QUIZ_EDITIONS). */
export const datedEditions = (env = process.env) => {
  const t = testEditionBoard(env);
  // Through the same gate as the config's own list (QUIZ-2.2), even for a test's edition.
  return t ? quizEditionsFrom([t]) : QUIZ_EDITIONS;
};

/** { [uid]: true } for every test account: the private list, the live test reader, the test buyers. */
export async function testAccountSet(g) {
  const [list, reader, buyers] = await Promise.all([g.get(TEST_ACCOUNTS_PATH), g.get(LIVE_TEST_READER_PATH), g.get(TEST_BUYERS_PATH)]);
  const out = {};
  for (const [uid, v] of Object.entries(list && typeof list === 'object' ? list : {})) if (v === true && isId('uid', uid)) out[uid] = true;
  if (reader && typeof reader === 'object' && isId('uid', reader.uid)) out[reader.uid] = true;
  for (const uid of Object.keys(buyers && typeof buyers === 'object' ? buyers : {})) if (isId('uid', uid)) out[uid] = true;
  return out;
}

/** The edition's own nodes. */
export async function editionNodes(g, id) {
  const [scores, attempts, board, close] = await Promise.all([
    g.get(`editions/${id}/scores`), g.get(`editions/${id}/attempts`), g.get(`editions/${id}/board`), g.get(`editions/${id}/close`),
  ]);
  return { scores: scores || {}, attempts: attempts || {}, board: board || null, close: close || null };
}

/** Every membership detail record. Small: one per member who has ever subscribed or bought a pass. */
export async function memberships(g) {
  return (await g.get('memberships')) || {};
}

/**
 * Display names for the readers about to be shown, and only them: leaderboard/{uid} (public, where the
 * reader's leaderboardVisible choice lives), then users/{uid}/displayName. Keyed reads, at most one
 * board's worth.
 */
export async function namesFor(g, uids) {
  const out = {};
  await Promise.all(uids.filter((u) => isId('uid', u)).map(async (uid) => {
    const [lb, dn] = await Promise.all([g.get(`leaderboard/${uid}`), g.get(`users/${uid}/displayName`)]);
    const name = (lb && typeof lb.displayName === 'string' && lb.displayName.trim()) || (typeof dn === 'string' && dn.trim()) || null;
    out[uid] = { displayName: name, optedOut: !!(lb && lb.leaderboardVisible === false) };
  }));
  return out;
}

/** Counts by key, for printing. */
export const countBy = (items, key) => items.reduce((m, x) => ({ ...m, [x[key]]: (m[x[key]] || 0) + 1 }), {});
