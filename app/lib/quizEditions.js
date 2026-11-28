// QUIZ-1 — THE SEASONAL READING PROGRAM'S QUIZ EDITIONS. Pure, no imports: the quiz endpoint
// (functions/api/quiz.js), the founders' reset (functions/api/admin/reset-attempt.js) and the tests
// all read it.
//
// An edition is one window, [opensAt, closesAt), in ms. While one is open (Ikenna's rulings, 28 Nov):
//   · every reader gets ONE edition attempt at each approved quiz, including quizzes they took
//     before; a quiz they had already taken scores for the edition only, so all-time points are
//     never paid twice;
//   · the marker has no keyword fallback: if it fails, nothing is written and the try isn't used;
//   · the marker's site-wide cap is EDITION_MARKER_DAY_CAP a day instead of MARKER_DAY_CAP;
//   · a founder reset gives a scored edition retake only when the first attempt broke on our side.
//
// NOTHING IS OPEN. QUIZ-2 sets the Winter 2026 Edition's dates here, after Ikenna walks the app's
// quizzes and announces them. The tests pass their own edition through the endpoint's test seam.

/** @typedef {{ id: string, opensAt: number, closesAt: number }} QuizEdition */

/** @type {ReadonlyArray<QuizEdition>} */
export const QUIZ_EDITIONS = Object.freeze([]);

export const MARKER_DAY_CAP = 1000;
export const EDITION_MARKER_DAY_CAP = 2000;

/** An edition id becomes a database key: lowercase words and digits, joined by hyphens. */
export const EDITION_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The edition open at `now`, or null. Opens at opensAt, closed from closesAt. */
export function openEdition(editions, now) {
  for (const e of editions || []) {
    if (e && EDITION_ID.test(e.id) && Number.isFinite(e.opensAt) && Number.isFinite(e.closesAt) && now >= e.opensAt && now < e.closesAt) return e;
  }
  return null;
}

/**
 * The board's single sort key: more points first, then whoever reached the score first.
 *   rankKey = points × 10¹⁰ + (10¹⁰ − 1 − (reachedAt − opensAt))
 * An edition runs two weeks (1.21 × 10⁹ ms), well inside 10¹⁰, and 900,000 points still fit a
 * double exactly. Two readers on the same points at the same millisecond share a rankKey; the
 * earlier attempt key wins (compareStanding), so there is never a draw.
 */
export const RANK_SPAN = 1e10;
export function rankKey(points, reachedAt, opensAt) {
  const since = Math.min(RANK_SPAN - 1, Math.max(0, reachedAt - opensAt));
  return points * RANK_SPAN + (RANK_SPAN - 1 - since);
}

/** Board order for two score records: rankKey high first, then the earlier attempt key. */
export function compareStanding(a, b) {
  if (a.rankKey !== b.rankKey) return b.rankKey - a.rankKey;
  return a.attemptKey < b.attemptKey ? -1 : a.attemptKey > b.attemptKey ? 1 : 0;
}
