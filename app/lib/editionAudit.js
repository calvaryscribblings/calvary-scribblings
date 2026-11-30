// QUIZ-2 — THE AUDIT OF A QUIZ EDITION. Pure; scripts/leaderboard-audit.mjs feeds it the edition's
// nodes and prints what it returns.
//
// Every score is rebuilt from the server-written edition attempts (editions/{id}/attempts/{uid}/{slug},
// one per quiz: an our-fault retake overwrites the attempt it replaces), and the close's capture is
// checked against the scores and against the eligibility rule applied to the state it captured.
//
// It reports CHECKS AND COUNTS, never a uid: a problem is { check, count }.
import { rankKey } from './quizEditions.js';
import { editionEligibility } from './editionEligibility.js';
import { projectBoard } from './editionBoard.js';

const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));

/**
 * @param edition       { id, opensAt, closesAt }   closesAt exclusive
 * @param attempts      editions/{id}/attempts
 * @param scores        editions/{id}/scores
 * @param close         editions/{id}/close, or null before the close
 * @param board         editions/{id}/board, or null
 * @param names, testAccounts   as projectBoard takes them
 * @returns {{ problems: Array<{check, count}>, counts }}
 */
export function auditEdition({ edition, attempts = {}, scores = {}, close = null, board = null, names = {}, testAccounts = {} }) {
  const tally = new Map();
  const flag = (check) => tally.set(check, (tally.get(check) || 0) + 1);
  const inWindow = (t) => Number.isFinite(t) && t >= edition.opensAt && t < edition.closesAt;
  let attemptCount = 0;

  const readers = new Set([...Object.keys(attempts || {}), ...Object.keys(scores || {})]);
  for (const uid of readers) {
    const mine = Object.values((attempts || {})[uid] || {}).filter((a) => a && typeof a === 'object');
    attemptCount += mine.length;
    for (const a of mine) if (!inWindow(Number(a.at))) flag('window');
    const sum = mine.reduce((s, a) => s + (Number(a.points) || 0), 0);
    const sc = (scores || {})[uid] || null;
    if (!sc) { if (sum !== 0) flag('points'); continue; }
    if (Number(sc.points) !== sum) flag('points');
    if (!inWindow(Number(sc.reachedAt))) flag('window');
    // The score was last moved by one attempt, at its own server time, under its own key. An
    // our-fault retake that scored the same left the score alone and overwrote that attempt: it names
    // the key it replaced, and must have come later.
    const by = mine.find((a) => a.key === sc.attemptKey);
    const replacedBy = mine.find((a) => a.replaces && a.replaces === sc.attemptKey);
    if (by) { if (Number(by.at) !== Number(sc.reachedAt)) flag('reachedAt'); }
    else if (!(replacedBy && Number(replacedBy.at) >= Number(sc.reachedAt))) flag('attemptKey');
    if (Number(sc.rankKey) !== rankKey(Number(sc.points), Number(sc.reachedAt), edition.opensAt)) flag('rankKey');
  }

  let eligible = null;
  if (close) {
    if (Number(close.at) !== edition.closesAt) flag('close-at');
    if (canon(close.standings || {}) !== canon(scores || {})) flag('close-standings');
    const members = close.members || {};
    eligible = 0;
    for (const uid of Object.keys(close.standings || {})) {
      const m = members[uid];
      if (!m) { flag('close-missing-member'); continue; }
      const v = editionEligibility(uid, m.state ?? null, { at: Number(close.at), testAccounts });
      if (v.eligible !== m.eligible || v.reason !== m.reason) flag('close-eligibility');
      if (m.eligible) eligible++;
    }
    const states = Object.fromEntries(Object.entries(members).map(([u, m]) => [u, m?.state ?? null]));
    const want = projectBoard({ scores: close.standings || {}, memberships: states, names, testAccounts, at: Number(close.at) }).rows;
    const strip = (rows) => (rows || []).map(({ rank, points, reachedAt }) => ({ rank, points, reachedAt }));
    if (!board || board.as !== 'final' || canon(strip(board.rows)) !== canon(strip(want))) flag('close-board');
  }

  return {
    problems: [...tally].map(([check, count]) => ({ check, count })),
    counts: { readers: readers.size, attempts: attemptCount, eligible, boardRows: board?.rows?.length ?? 0 },
  };
}
