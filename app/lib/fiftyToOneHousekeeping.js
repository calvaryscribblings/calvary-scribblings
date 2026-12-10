// FTO-2.5 — the Fifty to One's housekeeping: the winner, the 8 May deletion, the staging sweep, test
// mode's end and the bucket check. Pure: no I/O. The Functions (functions/api/fifty-to-one/_house.js,
// tick.js, admin.js), the scheduled script (scripts/fifty-to-one/housekeeping.mjs) and the admin page
// all decide from here, so the dates and the refusals exist once. Contract: docs/FIFTY-TO-ONE.md.
//
// Every date is London wall-clock time, converted with the page's own londonWallToUtcMs.

import { OPENS_MS } from './fiftyToOne.js';
import { londonWallToUtcMs } from './londonTime.js';
import { FTO_ROOT } from './fiftyToOneEntry.js';

// ── the dates (Ikenna's rulings F10, F5, F11) ───────────────────────────────────────────────
/** Test mode is off from the moment entries open, 00:00 London on Tuesday 5 January 2027 (F10). */
export const TEST_MODE_ENDS_MS = OPENS_MS;
/** The winner is announced on Thursday 8 April 2027: from then their writing survives an account deletion (F5). */
export const WINNER_ANNOUNCED_MS = londonWallToUtcMs('2027-04-08T00:00');
/** The dry run: from 09:00 London on Monday 3 May 2027 the plan is written. Nothing is deleted. */
export const PLAN_AT_MS = londonWallToUtcMs('2027-05-03T09:00');
/** The deletion: from 09:00 London on Saturday 8 May 2027, exactly the plan, once (F11). */
export const DELETE_AT_MS = londonWallToUtcMs('2027-05-08T09:00');
/** A staged upload older than this is swept: a finished entry has already moved its file. */
export const STAGING_MAX_AGE_MS = 24 * 3_600_000;

export const testModeOpen = (now) => now < TEST_MODE_ENDS_MS;

// ── where ───────────────────────────────────────────────────────────────────────────────────
// All under fifty_to_one, which is closed to every client: only the Functions and the script,
// with the service account, read or write here.
export const HOUSE_PATHS = Object.freeze({
  winner: `${FTO_ROOT}/winner`,                         // { entryNo, at, by, manuscript: {object, generation, md5}, synopsis: {object, generation, md5} }
  hold: `${FTO_ROOT}/housekeeping/hold`,                // { at, by } while a founder holds the deletion
  plan: `${FTO_ROOT}/housekeeping/plan`,                // the dry run's plan (below)
  deletion: `${FTO_ROOT}/housekeeping/deletion`,        // { state: 'waiting'|'refused'|'done', reason?, at, ... }
  sweep: `${FTO_ROOT}/housekeeping/sweep`,              // { at, swept } the last staging sweep
  bucketCheck: (who) => `${FTO_ROOT}/housekeeping/bucket_check/${who}`, // { at, granted: [..], missing: [..] }
  bucketCheckRoot: `${FTO_ROOT}/housekeeping/bucket_check`,
  testRoot: `${FTO_ROOT}/test`,
  leftover: `${FTO_ROOT}/housekeeping/leftover`,        // FTO-2.6: what the bucket holds after the run
  backstop: `${FTO_ROOT}/housekeeping/backstop`,        // FTO-3.4: { look, at } the backstop's first look
});

// ── the bucket check ────────────────────────────────────────────────────────────────────────
// What each account needs on calvary-scribblings-fifty-to-one-entries. Asked of Google with
// testIamPermissions, which only ever answers which of these the caller holds.
export const BUCKET_PERMISSIONS = Object.freeze([
  'storage.objects.list', 'storage.objects.get', 'storage.objects.create', 'storage.objects.delete',
]);
export const NEEDS = Object.freeze({
  // the entry Function stages, copies and writes; downloads are signed as it; clearing tests and an
  // account deletion list and delete
  functions: BUCKET_PERMISSIONS,
  // the scheduled script: lists, reads metadata, deletes (the plan, the 8 May run, the sweep)
  workflow: Object.freeze(['storage.objects.list', 'storage.objects.get', 'storage.objects.delete']),
});
/** Google's answer, reduced to what we asked about: { granted, missing }. Never anything else. */
export function judgePermissions(answer, who) {
  const asked = new Set(BUCKET_PERMISSIONS);
  const granted = (Array.isArray(answer?.permissions) ? answer.permissions : []).filter((p) => asked.has(p)).sort();
  const missing = (NEEDS[who] || BUCKET_PERMISSIONS).filter((p) => !granted.includes(p));
  return { granted, missing };
}

// ── the winner ──────────────────────────────────────────────────────────────────────────────
/** The winner's two objects, which survive the deletion. */
export function winnerKeeps(winner) {
  return [winner?.manuscript?.object, winner?.synopsis?.object].filter((n) => typeof n === 'string' && n);
}
/**
 * May a founder record or change the winner now? Until the dry run has written its plan: from then
 * the winner is fixed, because the plan was made around them.
 */
export function winnerChangeable({ plan }) {
  return !plan;
}

// ── the plan (the dry run, from 09:00 on 3 May) ─────────────────────────────────────────────
/**
 * objects: every object in the bucket, as listed: [{ name, generation, md5Hash, size }].
 * → { ok: true, plan } or { ok: false, reason }. The plan deletes everything except the winner's two
 * objects, and records each object's generation and MD5 so the run can see what changed since.
 */
export function buildPlan({ objects, winner, now }) {
  if (!winner?.entryNo) return { ok: false, reason: 'no_winner' };
  const keepNames = winnerKeeps(winner);
  if (keepNames.length !== 2) return { ok: false, reason: 'winner_files_unknown' };
  const byName = new Map(objects.map((o) => [o.name, o]));
  const keeps = [];
  for (const name of keepNames) {
    const o = byName.get(name);
    if (!o) return { ok: false, reason: 'winner_files_missing' };
    keeps.push(shape(o));
  }
  const deletes = objects.filter((o) => !keepNames.includes(o.name)).map(shape).sort((a, b) => a.name.localeCompare(b.name));
  return {
    ok: true,
    plan: {
      at: now, winner: winner.entryNo, keeps, deletes,
      count: deletes.length, bytes: deletes.reduce((s, o) => s + (o.size || 0), 0),
    },
  };
}
const shape = (o) => ({ name: o.name, generation: String(o.generation ?? ''), md5: o.md5Hash ?? o.md5 ?? null, size: Number(o.size) || 0 });

// ── the run (from 09:00 on 8 May) ───────────────────────────────────────────────────────────
export const REFUSALS = Object.freeze({
  held: 'A founder has held the deletion.',
  no_winner: 'No winner is recorded.',
  no_plan: 'There is no plan: the dry run hasn’t written one.',
  plan_has_winner: 'The plan includes the winner’s files.',
  changed: 'An object has changed since the plan was written.',
  winner_files_unknown: 'The winner’s record doesn’t name both files.',
  winner_files_missing: 'The winner’s files aren’t in the bucket.',
});

// ── FTO-2.6: the run's reach into the database (ruled 10 Dec 2026) ─────────────────────────
// Besides the files, the run deletes, for every entry EXCEPT the winner's: its identity record, its
// claim, its mail ledger, and every detail of its entry record except its number (the key), its
// result and its title IF the results published it (longlist and beyond). The winner's records stay.
//
// THE JUDGING BUILD'S FIELD (docs/FIFTY-TO-ONE.md, "For the judging build"):
//   fifty_to_one/entries/{no}/result = { stage: 'longlist'|'shortlist'|'final'|'winner', published: boolean }
// `published` is true once the results naming that stage are public. Until the judging build
// writes it, every title counts as unpublished, so none is kept.
export const RESULT_STAGES = Object.freeze(['longlist', 'shortlist', 'final', 'winner']);
export const OUTCOMES = Object.freeze(['entered', 'ineligible', 'withdrawn', 'void', ...RESULT_STAGES]);

/** How far an entry got: a judged stage, or 'ineligible', 'withdrawn', 'void' or 'entered'. */
export function outcomeOf(rec) {
  const r = rec && typeof rec === 'object' ? rec : {};
  if (OUTCOMES.includes(r.outcome)) return r.outcome;                 // already stripped
  if (RESULT_STAGES.includes(r.result?.stage)) return r.result.stage;
  if (r.state === 'void') return r.why === 'withdrawn' ? 'withdrawn' : 'void';
  if (r.state === 'ineligible' || r.eligibility?.status === 'ineligible') return 'ineligible';
  return 'entered';
}

/** What is left of an entry record after the run: { outcome, title? }. Nothing else. */
export function strippedRecord(rec) {
  const r = rec && typeof rec === 'object' ? rec : {};
  const outcome = outcomeOf(r);
  const published = RESULT_STAGES.includes(outcome)
    && (r.outcome ? typeof r.title === 'string' : r.result?.published === true);
  return published && typeof r.title === 'string' ? { outcome, title: r.title } : { outcome };
}

/**
 * The database half of the run, from the four nodes as they stand. → { updates, counts }, where
 * `updates` is ONE multi-path update for the guard and never names the winner's records.
 *   entries     fifty_to_one/entries          every record but the winner's is stripped
 *   identities  fifty_to_one_identities       every one but the winner's goes
 *   claims      fifty_to_one/claims           every one but the winner's claim goes
 *   mail        fifty_to_one/mail             every ledger but the winner's goes
 *               fifty_to_one/ineligible_mail  (FTO-2.7) likewise, counted under `mail`
 */
export function planDatabase({ entries, identities, claims, mail, ineligibleMail = {}, copies = {}, checks = {}, winnerNo }) {
  const updates = {};
  const counts = { entries: 0, identities: 0, claims: 0, mail: 0, copies: 0 };
  const isNo = (k) => /^F2O-\d{3}$/.test(k);
  for (const [no, rec] of Object.entries(entries || {})) {
    if (!isNo(no) || no === winnerNo) continue;
    const next = strippedRecord(rec);
    if (JSON.stringify(next) === JSON.stringify(rec)) continue;
    updates[`${FTO_ROOT}/entries/${no}`] = next; counts.entries++;
  }
  for (const no of Object.keys(identities || {})) {
    if (!isNo(no) || no === winnerNo) continue;
    updates[`fifty_to_one_identities/${no}`] = null; counts.identities++;
  }
  for (const [uid, c] of Object.entries(claims || {})) {
    if (!/^[A-Za-z0-9]{1,128}$/.test(uid) || c?.entryNo === winnerNo) continue;
    updates[`${FTO_ROOT}/claims/${uid}`] = null; counts.claims++;
  }
  for (const no of Object.keys(mail || {})) {
    if (!isNo(no) || no === winnerNo) continue;
    updates[`${FTO_ROOT}/mail/${no}`] = null; counts.mail++;
  }
  // FTO-2.7: the ineligibility emails' ledger is a mail ledger too, counted with the confirmations'
  for (const no of Object.keys(ineligibleMail || {})) {
    if (!isNo(no) || no === winnerNo) continue;
    updates[`${FTO_ROOT}/ineligible_mail/${no}`] = null; counts.mail++;
  }
  // FTO-3.1: the reading copies' records and the names check's decisions (their files are in the plan)
  for (const [root, map] of [['copies', copies], ['names_check', checks]]) {
    for (const no of Object.keys(map || {})) {
      if (!isNo(no) || no === winnerNo) continue;
      updates[`${FTO_ROOT}/${root}/${no}`] = null;
      if (root === 'copies') counts.copies++;
    }
  }
  return { updates, counts };
}

/** Does a database update touch the winner's records? (The run refuses if so: plan_has_winner.) */
export function touchesWinner(updates, winnerNo, winnerClaimUid = null) {
  return Object.keys(updates).some((p) => p.split('/').includes(winnerNo)
    || (winnerClaimUid && p === `${FTO_ROOT}/claims/${winnerClaimUid}`));
}

/** The plan with the entrants' account ids taken out (a staged upload's name carries one). */
export function stripAccountIds(plan) {
  if (!plan) return plan;
  const strip = (o) => (o.name.startsWith('staging/') ? { ...o, name: `staging/-/${o.name.split('/').slice(2).join('/')}` } : o);
  return { ...plan, deletes: (plan.deletes || []).map(strip), keeps: (plan.keeps || []).map(strip) };
}

/**
 * FTO-2.6 — what the bucket holds after the run, for the admin page: the winner's two files, and
 * anything else flagged as left behind (an object that arrived after the plan, say), by count and
 * entry number, never an account id.
 */
export function leftoverOf(objects, winner) {
  const keep = new Set(winnerKeeps(winner));
  const out = { winnerFiles: 0, others: 0, entries: [], staging: 0, unknown: 0 };
  const nos = new Set();
  for (const o of objects) {
    if (keep.has(o.name)) { out.winnerFiles++; continue; }
    out.others++;
    const m = /^(?:entries|test)\/((?:F2O|T)-\d{3})\//.exec(o.name);
    if (m) nos.add(m[1]);
    else if (o.name.startsWith('staging/')) out.staging++;
    else out.unknown++;
  }
  out.entries = [...nos].sort();
  return out;
}

/**
 * Decide the run. `current` is the bucket as listed now. → one of
 *   { action: 'wait' }                       before 8 May 09:00
 *   { action: 'done' }                       it has run (once)
 *   { action: 'refuse', reason, changed? }   nothing is deleted, and the admin page says why
 *   { action: 'delete', deletes, gone }      exactly the plan's objects still there, at the plan's generations
 * An object in the plan that is already gone (an account deletion took it, or the sweep did) is not
 * a refusal: it is counted as gone. One that is there at another generation or MD5 is.
 */
export function judgeDeletion({ now, plan, winner, hold, current, done }) {
  if (done) return { action: 'done' };
  if (now < DELETE_AT_MS) return { action: 'wait' };
  if (hold) return { action: 'refuse', reason: 'held' };
  if (!winner?.entryNo) return { action: 'refuse', reason: 'no_winner' };
  if (!plan || !Array.isArray(plan.deletes)) return { action: 'refuse', reason: 'no_plan' };
  const keep = new Set(winnerKeeps(winner));
  if (plan.winner !== winner.entryNo || plan.deletes.some((o) => keep.has(o.name))) return { action: 'refuse', reason: 'plan_has_winner' };
  const now_ = new Map(current.map((o) => [o.name, o]));
  const changed = [], deletes = [];
  let gone = 0;
  for (const o of plan.deletes) {
    const c = now_.get(o.name);
    if (!c) { gone++; continue; }
    if (String(c.generation) !== String(o.generation) || (o.md5 && c.md5Hash !== o.md5)) changed.push(o.name);
    else deletes.push(o);
  }
  if (changed.length) return { action: 'refuse', reason: 'changed', changed: changed.length };
  return { action: 'delete', deletes, gone };
}

// ── the staging sweep ───────────────────────────────────────────────────────────────────────
/** Staged uploads OLDER than 24 hours (exactly 24 hours is not yet older). */
export function sweepable(objects, now) {
  return objects.filter((o) => o.name.startsWith('staging/') && now - Date.parse(o.timeCreated) > STAGING_MAX_AGE_MS);
}

// ── what the admin page may show of a plan ──────────────────────────────────────────────────
// A staged upload's name carries the uploader's uid, so the page names it only as staging.
export function planForPage(plan) {
  if (!plan) return null;
  const label = (n) => (n.startsWith('staging/') ? 'staging (an upload that never finished)' : n);
  return {
    at: plan.at, winner: plan.winner, count: plan.count, bytes: plan.bytes, records: plan.records || null,
    deletes: (plan.deletes || []).map((o) => label(o.name)),
    keeps: (plan.keeps || []).map((o) => o.name),
  };
}
