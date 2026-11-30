#!/usr/bin/env node
// QUIZ-2 — THE CLOSE OF A QUIZ EDITION: who could win, settled.
//
//   node scripts/editions/close.mjs            dry run: the counts it would capture
//   node scripts/editions/close.mjs --apply    through the guard: backup, verify, write
//
// Run by .github/workflows/edition.yml on every tick (calvary-clock dispatches it every 5 minutes, so
// it runs within minutes of the close). Before the close it does nothing. At the first run after it,
// in ONE write:
//
//   editions/{id}/close = {
//     at          the close (epoch ms): eligibility is judged at this moment
//     capturedAt  when the states were read; lateByMs = capturedAt − at
//     counts      candidates, eligible, and how many fell out for each reason
//     members     { [uid]: { state, eligible, reason } }   state = membershipState(): tier, interval,
//                 rail, status, period end, cancelling, whether a subscription is named, comp, pass.
//                 No billing identifier.
//     standings   { [uid]: the edition score as it stood }   every reader with an edition score
//   }
//   editions/{id}/board = the final board (as: 'final'), from those standings and those verdicts.
//
// Then it never runs again: a close that exists is left exactly as it is (a second run stands down).
//
// QUIZ-2.1 — TWO RUNS AT ONCE. calvary-clock's dispatch and GitHub's own schedule can start
// edition.yml in the same minute. The workflow's concurrency group queues the second behind the
// first, and the close does not lean on that alone: before it reads anything it CLAIMS the close in a
// transaction (an ETag-conditional write of editions/{id}/close = { claim }, only if nothing is there).
// Exactly one run's claim commits; any other run finds the close taken and stands down. The winner's
// one write then replaces its claim with the capture. A claim that never became a capture (the run
// died between the two) is never taken over automatically: after CLAIM_STALE_MS the job fails, every
// tick, until a founder looks (docs/QUIZZES.md §7a).
//
// ⚠ THE STATES ARE READ WHEN IT RUNS, NOT AT THE CLOSE ITSELF. A membership record holds no history,
// so a payment that fails, or a renewal that lands, between the close and the capture is read as it
// is now. That is why the clock runs it every 5 minutes, why lateByMs is kept, and why a capture more
// than LATE_MS after the close says LATE in the log (scripts/leaderboard-audit.mjs reports it too).
//
// Founders are excluded because the data says so (FOUNDER_UIDS); comped memberships by their record;
// test accounts by the private list (scripts/editions/data.mjs testAccountSet). Counts only on screen.
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { openGuard } from '../safety/guard.mjs';
import { editionEligibility, membershipState } from '../../app/lib/editionEligibility.js';
import { rankEligible, projectBoard, BOARD_PATH, BOARD_MAX_ROWS } from '../../app/lib/editionBoard.js';
import { datedEditions, testAccountSet, memberships, namesFor } from './data.mjs';

export const LATE_MS = 30 * 60 * 1000;
export const CLAIM_STALE_MS = 15 * 60 * 1000;
export const CLOSE_PATH = (id) => `editions/${id}/close`;

export async function runClose(g, { edition, now = Date.now(), log = console.log }) {
  if (!edition) { log('edition-close: no edition is dated; nothing to do.'); return { action: 'none' }; }
  if (now < edition.closesAt) { log('edition-close: the edition has not closed; nothing to do.'); return { action: 'not-closed' }; }
  const standDown = (close) => {
    if (close && Number.isFinite(close.capturedAt)) { log('edition-close: already captured; nothing to do.'); return { action: 'already' }; }
    const age = now - Number(close?.claim?.at);
    if (Number.isFinite(age) && age > CLAIM_STALE_MS) {
      log(`edition-close: STALE CLAIM: a run claimed the close ${Math.round(age / 60000)} minute(s) ago and never captured it. Nothing written; a founder must look (docs/QUIZZES.md §7a).`);
      return { action: 'stale-claim' };
    }
    log('edition-close: another run has claimed the close; standing down.');
    return { action: 'claimed-elsewhere' };
  };
  if ((await g.get(CLOSE_PATH(edition.id), { shallow: true })) !== null) return standDown(await g.get(CLOSE_PATH(edition.id)));
  // The claim: one run's transaction commits; every other run finds it and stands down. (Dry runs
  // claim nothing: the guard writes nothing without --apply.)
  const claim = { at: now, run: randomBytes(6).toString('hex') };
  if (g.apply) {
    const [won] = await g.transact([CLOSE_PATH(edition.id)], (cur) => (cur === null || cur === undefined ? { claim } : undefined), { label: 'close-claim' });
    if (!won.committed) return standDown(won.value);
  }

  const at = edition.closesAt;
  const [scoresNode, members, testAccounts] = await Promise.all([g.get(`editions/${edition.id}/scores`), memberships(g), testAccountSet(g)]);
  const standings = scoresNode || {};
  const verdicts = {};
  const states = {};
  const counts = { candidates: 0, eligible: 0, eligibleWithoutPoints: 0 };
  for (const [uid, score] of Object.entries(standings)) {
    const state = membershipState(members[uid] ?? null);
    const v = editionEligibility(uid, state, { at, testAccounts });
    states[uid] = state;
    verdicts[uid] = { ...(state ? { state } : {}), eligible: v.eligible, reason: v.reason };
    counts.candidates++;
    if (v.eligible) { counts.eligible++; if (!(Number(score?.points) > 0)) counts.eligibleWithoutPoints++; }
    else counts[v.reason] = (counts[v.reason] || 0) + 1;
  }

  const standing = rankEligible({ scores: standings, memberships: states, testAccounts, at });
  const names = await namesFor(g, standing.slice(0, BOARD_MAX_ROWS).map((r) => r.uid));
  const { rows, eligible } = projectBoard({ scores: standings, memberships: states, names, testAccounts, at });
  const lateByMs = now - at;

  log(`edition-close: ${counts.candidates} reader(s) with an edition score; ${counts.eligible} could win at the close; `
    + `out: ${Object.entries(counts).filter(([k]) => !['candidates', 'eligible', 'eligibleWithoutPoints'].includes(k)).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}; `
    + `${rows.length} row(s) on the final board.`);
  if (lateByMs > LATE_MS) log(`edition-close: LATE: captured ${Math.round(lateByMs / 60000)} minute(s) after the close; membership states are as of the capture.`);

  await g.update({
    [CLOSE_PATH(edition.id)]: { at, capturedAt: now, lateByMs, counts, members: verdicts, standings, ...(g.apply ? { claim } : {}) },
    [BOARD_PATH(edition.id)]: { as: 'final', at, updatedAt: now, eligible, rows },
  }, { label: 'close' });
  return { action: g.apply ? 'captured' : 'dry', counts };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const editions = datedEditions();
  if (!editions.length) {
    console.log('edition-close: no edition is dated; nothing to do.');
  } else {
    const g = await openGuard('edition-close');
    let stale = 0;
    for (const edition of editions) if ((await runClose(g, { edition })).action === 'stale-claim') stale++;
    g.summary();
    if (stale) process.exitCode = 1;
  }
}
