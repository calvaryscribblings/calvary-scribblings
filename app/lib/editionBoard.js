// QUIZ-2 — THE PUBLIC BOARD OF A QUIZ EDITION, as a projection. Pure.
//
// The scores node (editions/{id}/scores/{uid}) stays private: each reader reads their own. The board
// is built on the server by scripts/editions/board.mjs (during the edition, every 5 minutes) and by
// scripts/editions/close.mjs (once, at the close), and written to editions/{id}/board, which anyone
// may read. So the board page makes ONE bounded read, of at most BOARD_MAX_ROWS rows.
//
//   editions/{id}/board = {
//     as: 'live' | 'final',    live: judged as things stand; final: settled by the close
//     at,                      the moment eligibility was judged (epoch ms)
//     updatedAt,               when it was built
//     eligible,                how many readers who can win have scored (may exceed the rows)
//     rows: [{ rank, name, points, reachedAt }]   rank 1…n, no shared ranks; name '' = withheld
//   }
//
// Only readers who can win are on it (app/lib/editionEligibility.js). Order is the edition's own
// (compareStanding): more points first, then whoever reached the score first, then, on the same
// millisecond, the earlier attempt. A reader who hid themselves from leaderboards
// (leaderboard/{uid}.leaderboardVisible === false) is still ranked, because they can still win, but
// unnamed.
import { compareStanding } from './quizEditions.js';
import { editionEligibility } from './editionEligibility.js';

export const BOARD_MAX_ROWS = 50;
export const BOARD_PATH = (editionId) => `editions/${editionId}/board`;

/**
 * @param scores        { [uid]: { points, reachedAt, rankKey, attemptKey } }
 * @param memberships   { [uid]: memberships record or captured state }
 * @param names         { [uid]: { displayName, optedOut } }
 * @param testAccounts  the private list
 * @param at            the moment eligibility is judged
 * @returns {{ rows, eligible }}
 */
export function projectBoard({ scores = {}, memberships = {}, names = {}, testAccounts = {}, at }) {
  const standing = rankEligible({ scores, memberships, testAccounts, at });
  const rows = standing.slice(0, BOARD_MAX_ROWS).map((r, i) => {
    const n = names[r.uid] || {};
    // '' (not null: the database drops a null field) = the reader hid their name; the page prints "A member" (QUIZ-2.2).
    return { rank: i + 1, name: n.optedOut ? '' : (n.displayName || 'Reader'), points: r.points, reachedAt: r.reachedAt };
  });
  return { rows, eligible: standing.length };
}

/**
 * Every eligible scorer, in board order, with their uid: for the server only (the jobs read display
 * names for the rows they will show, and the close counts). Never written anywhere public.
 */
export function rankEligible({ scores = {}, memberships = {}, testAccounts = {}, at }) {
  const standing = [];
  for (const [uid, s] of Object.entries(scores || {})) {
    if (!s || !(Number(s.points) > 0)) continue;
    if (!editionEligibility(uid, memberships[uid] ?? null, { at, testAccounts }).eligible) continue;
    standing.push({ uid, points: Number(s.points), reachedAt: Number(s.reachedAt), rankKey: Number(s.rankKey), attemptKey: String(s.attemptKey ?? '') });
  }
  // A full tie (same rankKey, same attempt key) can't happen (push ids are unique); the uid makes the
  // order total anyway, so two runs over the same data always print the same board.
  return standing.sort((a, b) => compareStanding(a, b) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0));
}
