// FTO-2.5 — what the Functions do for the Fifty to One's housekeeping (docs/FIFTY-TO-ONE.md):
//
//   · clearTestEntries   'Clear test entries' (founders), and the tick from 00:00 London on 5 Jan 2027
//   · withdrawForDeletion  an account deletion withdraws the writer's entry and deletes it AT ONCE (F5)
//   · withdrawEntry      one entry, by number: the account deletion's step, and the team's Withdraw (FTO-2.6)
//   · checkBucket        testIamPermissions on the entries bucket, as the Functions' own account
//   · houseForAdmin      what the admin page shows of all of it
//
// The 8 May deletion and the staging sweep are NOT here: they run in scripts/fifty-to-one/
// housekeeping.mjs, through the guard's manifest mode. Logs carry outcome codes only.

import { isId } from '../../../app/lib/ids.js';
import { isFounder } from '../../../app/lib/founders.js';
import { FTO_PATHS, FTO_ROOT } from '../../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS, COPY_OBJECTS } from '../../../app/lib/fiftyToOneJudging.js';
import {
  HOUSE_PATHS, WINNER_ANNOUNCED_MS, TEST_MODE_ENDS_MS, PLAN_AT_MS, DELETE_AT_MS, BUCKET_PERMISSIONS,
  judgePermissions, planForPage, winnerChangeable, REFUSALS,
} from '../../../app/lib/fiftyToOneHousekeeping.js';
import {
  readPath, readKeys, patchRoot, removePath, incrementPath, listObjects, deleteObjectOrThrow,
  serviceTokenWithStorage, testBucketPermissions,
} from './_fto.js';
import { logAccess } from './_team.js';

/** How many objects one call deletes before it answers more: true (a Function has ~50 subrequests). */
export const CLEAR_BATCH = 30;

// ── 'Clear test entries' (F10) ──────────────────────────────────────────────────────────────
/**
 * Every test entry goes: its files under test/, its record, its identity, its claim and its mail
 * ledger. The T- tally stays, so a number is never given twice (Resend remembers a confirmation's
 * idempotency key for a day). The real tally is never read or touched. Files first: the records go
 * only once no file is left, so a call that stops part way leaves everything findable for the next.
 * → { entries, files, more }
 */
export async function clearTestEntries(env, token) {
  const objects = await listObjects(token, 'test/');
  const batch = objects.slice(0, CLEAR_BATCH);
  for (const o of batch) await deleteObjectOrThrow(token, o.name);
  if (objects.length > batch.length) return { entries: 0, files: batch.length, more: true };
  const entries = (await readKeys(env, token, `${HOUSE_PATHS.testRoot}/entries`)).length;
  await patchRoot(env, token, {
    [`${HOUSE_PATHS.testRoot}/entries`]: null,
    [`${HOUSE_PATHS.testRoot}/identities`]: null,
    [`${HOUSE_PATHS.testRoot}/claims`]: null,
    [FTO_PATHS.testMailRoot]: null,
    [`${HOUSE_PATHS.testRoot}/ineligible_mail`]: null,   // FTO-2.7
    [COPY_PATHS.copiesRoot(true)]: null, [COPY_PATHS.checksRoot(true)]: null,   // FTO-3.1 (their objects are under test/)
    [`${HOUSE_PATHS.testRoot}/rounds`]: null,   // FTO-3.2: the test round goes with its entries (the test judges stay)
  });
  return { entries, files: batch.length, more: false };
}

/** From 00:00 London on 5 January 2027 test mode is off: every founder's flag goes, then the tests. */
export async function closeTestMode(env, token, now) {
  if (now < TEST_MODE_ENDS_MS) return { closed: false, entries: 0, files: 0, more: false };
  await patchRoot(env, token, { [`${HOUSE_PATHS.testRoot}/founders`]: null });
  return { closed: true, ...(await clearTestEntries(env, token)) };
}

// ── an account deletion (F5) ────────────────────────────────────────────────────────────────
// What the account-deletion step spends (functions/api/account/_deletion.js, LIMITS-1). Charged as it
// goes, through `charge`, so an account with no claim (nearly every one) costs WITHDRAW_BASE alone:
// the claim read. Today's largest deletion already uses 41 of its 45 subrequests, so every one counts.
// A claim adds 1 (its removal); an entry adds ENTRY_COST: the entry and the winner read, the listing,
// two deletes, three writes and two log lines; FTO-3.1 adds the reading copy's listing and its (up to
// four) deletes. A founder's second (test) claim adds 1 to read it.
// A staged upload is not looked for here: one exists only if a Function died mid-entry, and the
// tick's sweep deletes any older than 24 hours.
export const WITHDRAW_BASE = 1;
export const ENTRY_COST = 15;

/**
 * The site's account deletion withdraws the writer's entry and deletes it at once: its files, its
 * identity record, its claim and its mail ledger, leaving only a void marker under its number. A
 * standing entry gives its place back; the latch is not touched. From 8 April 2027, when the winner
 * is announced, the winner's manuscript and synopsis are kept for the publishing deal (the rest
 * still goes). Before then, withdrawing the winner clears the winner's record, and that is logged.
 *
 * Safe to run twice: the void marker carries `place: 'owed'` until the place is given back, and the
 * claim goes last, so a retry after any failure finishes the job without freeing a place twice.
 * → { entries, files, placesReturned, winnerKept, winnerCleared }
 */
export async function withdrawForDeletion(env, token, uid, { now = Date.now(), charge = () => {} } = {}) {
  const out = { entries: 0, files: 0, placesReturned: 0, winnerKept: false, winnerCleared: false };
  const logs = [];
  for (const test of isFounder(uid) ? [false, true] : [false]) {
    if (test) charge(1);
    const claimPath = test ? FTO_PATHS.testClaim(uid) : FTO_PATHS.claim(uid);
    const claim = (await readPath(env, token, claimPath)).value;
    if (!claim) continue;
    charge(1);   // its removal, below
    const no = claim.entryNo;
    if (claim.state === 'entered' && (test ? isId('testEntryNo', no) : isId('entryNo', no))) {
      charge(ENTRY_COST);   // before anything is written: a pause here leaves nothing half done
      add(out, await withdrawEntry(env, token, { no, test, now, logs }));
    }
    await removePath(env, token, claimPath);
  }
  for (const l of logs) await logAccess(env, token, { by: 'system', ...l, at: now }).catch(() => {});
  return out;
}

function add(out, r) {
  out.entries += r.entries; out.files += r.files; out.placesReturned += r.placesReturned;
  out.winnerKept = out.winnerKept || r.winnerKept; out.winnerCleared = out.winnerCleared || r.winnerCleared;
}

/**
 * One entry, withdrawn and deleted at once: what an account deletion does to it (F5), and what the
 * team's Withdraw does (FTO-2.6, rules 4.4 and 11.3). Its files, identity and mail ledger go; a void
 * marker stays under the number; a standing entry gives its place back, once; the latch is not
 * touched. The winner: cleared before 8 April 2027, its files kept from then. The CLAIM is the
 * caller's to remove (it goes last). `logs` collects the lines; the caller writes them.
 */
export async function withdrawEntry(env, token, { no, test, now = Date.now(), logs = [] }) {
  const out = { entries: 0, files: 0, placesReturned: 0, winnerKept: false, winnerCleared: false };
  const entryPath = test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no);
  let rec = (await readPath(env, token, entryPath)).value || {};
  if (rec.state !== 'void') {
    const updates = {};
    let keep = false;
    if (!test) {
      const winner = (await readPath(env, token, HOUSE_PATHS.winner)).value;
      if (winner?.entryNo === no) {
        if (now >= WINNER_ANNOUNCED_MS) keep = true;
        else { updates[HOUSE_PATHS.winner] = null; out.winnerCleared = true; logs.push({ action: 'winner:cleared', target: no }); }
      }
    }
    if (!keep) {
      for (const o of await listObjects(token, `${test ? 'test' : 'entries'}/${no}/`)) { await deleteObjectOrThrow(token, o.name); out.files++; }
      // FTO-3.1: its reading copy, the names check's hits and any judges' copy go too
      for (const o of await listObjects(token, COPY_OBJECTS.prefix(no, test))) { await deleteObjectOrThrow(token, o.name); out.files++; }
    }
    out.winnerKept = keep;
    const owed = !test && rec.state === 'standing';
    rec = { state: 'void', at: now, why: 'withdrawn', ...(keep ? { kept: 'winner' } : {}), ...(owed ? { place: 'owed' } : {}) };
    Object.assign(updates, {
      [entryPath]: rec,
      [test ? FTO_PATHS.testIdentity(no) : FTO_PATHS.identity(no)]: null,
      [test ? `${FTO_PATHS.testMailRoot}/${no}` : FTO_PATHS.mail(no)]: null,
      [`${FTO_ROOT}/${test ? 'test/' : ''}ineligible_mail/${no}`]: null,   // FTO-2.7
      ...(keep ? {} : { [COPY_PATHS.copy(no, test)]: null, [COPY_PATHS.check(no, test)]: null }),   // FTO-3.1
    });
    await patchRoot(env, token, updates);
    out.entries++;
    logs.push({ action: 'withdrawn', target: no });
  }
  if (rec.place === 'owed') {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1);
    await patchRoot(env, token, { [`${entryPath}/place`]: 'returned' });
    out.placesReturned++;
  }
  return out;
}

// ── the bucket check ────────────────────────────────────────────────────────────────────────
/** testIamPermissions as the Functions' account; recorded for the admin page. → { granted, missing } */
export async function checkBucket(env, token, now) {
  let result;
  try {
    const storageToken = await serviceTokenWithStorage(env);
    result = judgePermissions(await testBucketPermissions(storageToken, BUCKET_PERMISSIONS), 'functions');
  } catch (e) {
    result = { granted: [], missing: null, error: String(e?.message || 'failed').slice(0, 30) };
  }
  await patchRoot(env, token, { [HOUSE_PATHS.bucketCheck('functions')]: { at: now, ...result } });
  return result;
}

// ── what the admin page shows ───────────────────────────────────────────────────────────────
export async function houseForAdmin(env, token, now) {
  const read = async (p) => (await readPath(env, token, p)).value;
  const [winner, hold, plan, deletion, sweep, checks, leftover] = await Promise.all([
    read(HOUSE_PATHS.winner), read(HOUSE_PATHS.hold), read(HOUSE_PATHS.plan), read(HOUSE_PATHS.deletion),
    read(HOUSE_PATHS.sweep), read(HOUSE_PATHS.bucketCheckRoot), read(HOUSE_PATHS.leftover),
  ]);
  return {
    dates: { testModeEnds: TEST_MODE_ENDS_MS, winnerAnnounced: WINNER_ANNOUNCED_MS, planAt: PLAN_AT_MS, deleteAt: DELETE_AT_MS },
    winner: winner?.entryNo ? { entryNo: winner.entryNo, at: winner.at || null } : null,
    winnerChangeable: winnerChangeable({ plan }),
    hold: hold ? { at: hold.at || null } : null,
    plan: planForPage(plan),
    deletion: deletion ? {
      state: deletion.state, at: deletion.at || null, reason: deletion.reason || null,
      words: deletion.reason ? REFUSALS[deletion.reason] || null : null,
      deleted: deletion.deleted ?? null, gone: deletion.gone ?? null, changed: deletion.changed ?? null,
      records: deletion.records || null,
    } : null,
    // FTO-2.6: what the bucket holds after the run, by count and entry number, never an account id
    leftover: leftover ? {
      at: leftover.at || null, winnerFiles: leftover.winnerFiles ?? 0, others: leftover.others ?? 0,
      entries: Array.isArray(leftover.entries) ? leftover.entries : [], staging: leftover.staging ?? 0, unknown: leftover.unknown ?? 0,
    } : null,
    sweep: sweep ? { at: sweep.at || null, swept: sweep.swept ?? 0 } : null,
    bucketCheck: {
      functions: checks?.functions || null,
      workflow: checks?.workflow || null,
    },
    now,
  };
}
