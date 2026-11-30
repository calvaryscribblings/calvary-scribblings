#!/usr/bin/env node
// QUIZ-2 — THE PUBLIC BOARD OF A QUIZ EDITION, rebuilt while it is open.
//
//   node scripts/editions/board.mjs            dry run: what it would write, counted
//   node scripts/editions/board.mjs --apply    through the guard: backup, verify, write
//
// Run by .github/workflows/edition.yml every 5 minutes (dispatched by calvary-clock, CLOCK-1). While
// no edition is dated it reads NOTHING and exits: the config says so (app/lib/leaderboards.js).
//
// During an edition it reads the edition's scores (private; every reader with an edition score),
// the membership records, the private test-account list, and display names for the rows it will show,
// then writes editions/{id}/board (app/lib/editionBoard.js): eligible readers only, judged as things
// stand, at most BOARD_MAX_ROWS rows. It writes only when the board has changed, so a quiet hour costs
// reads and no writes. After the close it writes nothing: scripts/editions/close.mjs settles the board.
//
// QUIZ-2.1 — TWO RUNS AT ONCE. The workflow's concurrency group queues a second run behind the first,
// and the write does not lean on that alone: it is an ETag-conditional transaction that writes only
// over a board that is not final (the close's board always wins, even when this run began before the
// close) and not newer than this one (a slow run never puts the board back in time).
//
// Counts only on screen (W12): never a uid, a name or a score.
import { pathToFileURL } from 'node:url';
import { openGuard } from '../safety/guard.mjs';
import { rankEligible, projectBoard, BOARD_PATH, BOARD_MAX_ROWS } from '../../app/lib/editionBoard.js';
import { datedEditions, testAccountSet, memberships, namesFor } from './data.mjs';

// Key order is not content: the database hands keys back sorted.
const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
const same = (a, b) => !!a && !!b && a.as === b.as && a.eligible === b.eligible && canon(a.rows || []) === canon(b.rows || []);

/**
 * Whether this run's board may replace what is there: never over the final board, never over a newer
 * one, and not when nothing has changed. Pure; the transaction calls it with the value it read.
 */
export function boardWrite(current, next) {
  if (current && current.as === 'final') return 'final';
  if (current && Number(current.at) > Number(next.at)) return 'newer';
  if (same(current, next)) return 'unchanged';
  return 'write';
}

/** One edition, one tick. Returns { action, rows?, eligible? }. */
export async function runBoard(g, { edition, now = Date.now(), log = console.log }) {
  if (!edition) { log('edition-board: no edition is dated; nothing to do.'); return { action: 'none' }; }
  if (now < edition.opensAt) { log('edition-board: the edition is not open yet; nothing to do.'); return { action: 'not-open' }; }
  if (now >= edition.closesAt) { log('edition-board: the edition has closed; the close settles the board.'); return { action: 'closed' }; }

  const [scoresNode, members, testAccounts, current] = await Promise.all([
    g.get(`editions/${edition.id}/scores`), memberships(g), testAccountSet(g), g.get(BOARD_PATH(edition.id)),
  ]);
  const scores = scoresNode || {};
  const standing = rankEligible({ scores, memberships: members, testAccounts, at: now });
  const names = await namesFor(g, standing.slice(0, BOARD_MAX_ROWS).map((r) => r.uid));
  const { rows, eligible } = projectBoard({ scores, memberships: members, names, testAccounts, at: now });
  const board = { as: 'live', at: now, updatedAt: now, eligible, rows };

  log(`edition-board: ${Object.keys(scores).length} reader(s) with an edition score; ${eligible} can win and have scored; ${rows.length} row(s) on the board.`);
  const say = { final: 'the close has settled the board; nothing written.', newer: 'a newer board is already there; nothing written.', unchanged: 'unchanged; nothing written.' };
  const first = boardWrite(current, board);
  if (first === 'final') { log(`edition-board: ${say.final}`); return { action: 'closed', rows: rows.length, eligible }; }
  if (first !== 'write') { log(`edition-board: ${say[first]}`); return { action: first, rows: rows.length, eligible }; }
  if (!g.apply) {
    await g.update({ [BOARD_PATH(edition.id)]: board }, { label: 'board' });
    return { action: 'dry', rows: rows.length, eligible };
  }
  // The write itself: conditional on what is there at that moment, not on what was read above.
  let why = 'write';
  const [r] = await g.transact([BOARD_PATH(edition.id)], (cur) => { why = boardWrite(cur, board); return why === 'write' ? board : undefined; }, { label: 'board' });
  if (!r.committed) { log(`edition-board: ${say[why] || 'nothing written.'}`); return { action: why === 'final' ? 'closed' : why, rows: rows.length, eligible }; }
  return { action: 'written', rows: rows.length, eligible };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const editions = datedEditions();
  if (!editions.length) {
    console.log('edition-board: no edition is dated; nothing to do.');
  } else {
    const g = await openGuard('edition-board');
    for (const edition of editions) await runBoard(g, { edition });
    g.summary();
  }
}
