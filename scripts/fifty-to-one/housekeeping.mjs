// FTO-2.5 — the Fifty to One's scheduled housekeeping (docs/FIFTY-TO-ONE.md, "Housekeeping").
//
//   node scripts/fifty-to-one/housekeeping.mjs            a dry run: says what it would do, writes nothing
//   node scripts/fifty-to-one/housekeeping.mjs --apply    what .github/workflows/proofs-mail.yml runs, every 15 minutes
//
// Each tick, in this order:
//   1. THE FUNCTIONS' HALF: POST /api/fifty-to-one/tick with the ops token (functions/api/fifty-to-one/
//      tick.js): from 00:00 London on 5 January 2027 test mode is off and every test entry is cleared;
//      and the bucket check as the Functions' own account.
//   2. THE BUCKET CHECK, as this workflow's account: testIamPermissions on the entries bucket.
//      Read-only. Its only output is the permissions granted (and any missing), here and on the
//      admin page. It never prints or records any part of the service account, its address included.
//   3. THE STAGING SWEEP: any staging/ object OLDER than 24 hours is deleted.
//   4. THE DRY RUN, from 09:00 London on Monday 3 May 2027: the plan (every object that goes, and the
//      winner's two that stay) is written for the admin page. Nothing is deleted.
//   5. THE DELETION, from 09:00 London on Saturday 8 May 2027: exactly the plan, once. It refuses,
//      and the admin page says why, if a founder holds it, no winner is recorded, there is no plan,
//      the plan includes the winner's files, or any object changed since the plan.
//      FTO-2.6 (ruled 10 Dec 2026): it then deletes, for every entry but the winner's, the identity
//      record, the claim, the mail ledger and every detail of the entry record except its number,
//      its outcome and its title if the results published it (planDatabase). The plan counts these
//      too. They go through the guard's ordinary update, with its usual backups. The plan is then
//      rewritten without the entrants' account ids (a staged upload's name carries one).
//   6. AFTER THE RUN (FTO-2.6): the bucket is listed again and what's left recorded for the admin
//      page: the winner's two files, and anything else, by count and entry number (leftoverOf).
//
// 3 and 5 delete through the guard in MANIFEST MODE (Ikenna's ruling, 9 Dec 2026): the guard keeps
// names, generations and MD5s, never a manuscript's bytes, and deletes each object only at the
// generation recorded. That is why this file is named in EXEMPT in scripts/safety/check.mjs.
// Prints counts and permission names only: Actions logs are public (W12).

import { pathToFileURL } from 'node:url';
import { openGuard, endpoints } from '../safety/guard.mjs';
import { ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import {
  HOUSE_PATHS, PLAN_AT_MS, BUCKET_PERMISSIONS, judgePermissions, buildPlan, judgeDeletion, sweepable,
  planDatabase, touchesWinner, stripAccountIds, leftoverOf,
} from '../../app/lib/fiftyToOneHousekeeping.js';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';

export const NAME = 'fifty-to-one-housekeeping';
const enc = encodeURIComponent;

/** Every object under `prefix` in the entries bucket, by REST (read-only). */
export async function listBucket(gcs, token, prefix = '') {
  const out = [];
  let pageToken = '';
  do {
    const r = await fetch(`${gcs}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o?prefix=${enc(prefix)}${pageToken ? `&pageToken=${enc(pageToken)}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`listing the entries bucket failed (HTTP ${r.status})`);
    const body = await r.json();
    for (const it of body.items || []) out.push({ name: it.name, generation: String(it.generation ?? ''), md5Hash: it.md5Hash ?? null, size: Number(it.size) || 0, timeCreated: it.timeCreated ?? null });
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** testIamPermissions as this account. Read-only. → Google's answer, { permissions: [...] } */
export async function askPermissions(gcs, token) {
  const q = BUCKET_PERMISSIONS.map((p) => `permissions=${enc(p)}`).join('&');
  const r = await fetch(`${gcs}/storage/v1/b/${enc(ENTRIES_BUCKET)}/iam/testPermissions?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`the permission check failed (HTTP ${r.status})`);
  return r.json();
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * One tick of steps 2–5. Everything outside is handed in, so the tests run it on the emulators with
 * an injected clock. → counts: { granted, missing, swept, plan, deletion, deleted, gone }
 */
export async function runHousekeeping({ guard, now, list, permissions, log = console.log }) {
  const out = { granted: [], missing: [], swept: 0, plan: 'none', deletion: 'waiting', deleted: 0, gone: 0 };
  const del = (objs, label) => guard.storage(
    { deletes: objs.map((o) => ({ bucket: ENTRIES_BUCKET, name: o.name, generation: o.generation })) },
    { label, manifestOnly: true },
  );

  // 2. the bucket check, as this account
  let check;
  try { check = judgePermissions(await permissions(), 'workflow'); } catch { check = { granted: [], missing: null, error: 'failed' }; }
  out.granted = check.granted; out.missing = check.missing;
  const recorded = await guard.get(HOUSE_PATHS.bucketCheck('workflow'));
  // The database stores no empty list, so a recorded `missing: []` comes back absent: compare
  // normalised, or every tick rewrites an unchanged record (it did, from FTO-2.5 until FTO-2.6).
  const norm = (r) => ({ granted: r?.granted ?? [], missing: r?.error ? null : (r?.missing ?? []), error: r?.error ?? null });
  if (!same(norm(recorded), norm(check))) {
    await guard.update({ [HOUSE_PATHS.bucketCheck('workflow')]: { at: now, ...check } });
  }

  // 3. the staging sweep
  const stale = sweepable(await list('staging/'), now);
  if (stale.length) {
    await del(stale, 'staging sweep');
    await guard.update({ [HOUSE_PATHS.sweep]: { at: now, swept: stale.length } });
    out.swept = stale.length;
  }

  // 4 and 5 read the same state
  if (now < PLAN_AT_MS) return out;
  const [winner, hold, plan, deletion] = await Promise.all([
    guard.get(HOUSE_PATHS.winner), guard.get(HOUSE_PATHS.hold), guard.get(HOUSE_PATHS.plan), guard.get(HOUSE_PATHS.deletion),
  ]);
  // 6. after the run: what's left, recorded when it changes
  const recordLeftover = async () => {
    const left = leftoverOf(await list(''), winner);
    const before = await guard.get(HOUSE_PATHS.leftover);
    const cmp = (l) => ({ winnerFiles: l?.winnerFiles ?? null, others: l?.others ?? null, entries: l?.entries ?? [], staging: l?.staging ?? null, unknown: l?.unknown ?? null });
    if (!same(cmp(before), cmp(left))) await guard.update({ [HOUSE_PATHS.leftover]: { at: now, ...left } });
    out.leftover = left.others;
  };
  if (deletion?.state === 'done') { out.plan = 'written'; out.deletion = 'done'; await recordLeftover(); return out; }
  const setDeletion = async (next) => {
    const cmp = (d) => ({ state: d?.state, reason: d?.reason ?? null, changed: d?.changed ?? null });
    if (!same(cmp(deletion), cmp(next))) await guard.update({ [HOUSE_PATHS.deletion]: { ...next, at: now } });
  };
  const readRecords = async () => {
    const [entries, identities, claims, mail, ineligibleMail] = await Promise.all([
      guard.get('fifty_to_one/entries'), guard.get('fifty_to_one_identities'), guard.get('fifty_to_one/claims'), guard.get(FTO_PATHS.mailRoot),
      guard.get('fifty_to_one/ineligible_mail'),
    ]);
    return { entries, identities, claims, mail, ineligibleMail };
  };

  // 4. the dry run: the plan, once there is a winner. Nothing is deleted here.
  let thePlan = plan;
  if (!thePlan) {
    const built = buildPlan({ objects: await list(''), winner, now });
    if (!built.ok) {
      out.plan = 'refused'; out.deletion = 'refused';
      await setDeletion({ state: 'refused', reason: built.reason });
      return out;
    }
    thePlan = { ...built.plan, records: planDatabase({ ...(await readRecords()), winnerNo: winner.entryNo }).counts };
    await guard.update({ [HOUSE_PATHS.plan]: thePlan });
    log(`[fifty-to-one-housekeeping] plan written: ${thePlan.count} object(s) go, ${thePlan.keeps.length} stay; records ${recordsLine(thePlan.records)}`);
  }
  out.plan = 'written';

  // 5. the deletion: the files, then the records. A run that stops between the two is marked
  // 'files_done' and the next tick finishes the records without judging the files again.
  let files = deletion?.state === 'files_done' ? { deleted: deletion.deleted ?? 0, gone: deletion.gone ?? 0 } : null;
  if (!files) {
    const verdict = judgeDeletion({ now, plan: thePlan, winner, hold, current: await list(''), done: false });
    if (verdict.action === 'wait') { await setDeletion({ state: 'waiting' }); return out; }
    if (verdict.action === 'refuse') {
      out.deletion = 'refused';
      await setDeletion({ state: 'refused', reason: verdict.reason, ...(verdict.changed ? { changed: verdict.changed } : {}) });
      return out;
    }
    if (verdict.deletes.length) await del(verdict.deletes, 'the 8 May deletion');
    files = { deleted: verdict.deletes.length, gone: verdict.gone };
  } else if (hold) {
    out.deletion = 'refused';
    await setDeletion({ state: 'refused', reason: 'held' });
    return out;
  }
  const records = await readRecords();
  const winnerClaim = Object.entries(records.claims || {}).find(([, c]) => c?.entryNo === winner?.entryNo)?.[0] || null;
  const db = planDatabase({ ...records, winnerNo: winner.entryNo });
  if (touchesWinner(db.updates, winner.entryNo, winnerClaim)) {
    out.deletion = 'refused';
    await setDeletion({ state: 'refused', reason: 'plan_has_winner' });
    return out;
  }
  out.deleted = files.deleted; out.gone = files.gone; out.records = db.counts;
  if (!guard.apply) { out.deletion = 'would_delete'; return out; }
  await guard.update({ [HOUSE_PATHS.deletion]: { state: 'files_done', at: now, ...files } });
  if (Object.keys(db.updates).length) await guard.update(db.updates, { label: 'the 8 May deletion: the records' });
  await guard.update({
    [HOUSE_PATHS.plan]: stripAccountIds(thePlan),
    [HOUSE_PATHS.deletion]: { state: 'done', at: now, ...files, records: db.counts },
  });
  out.deletion = 'done';
  await recordLeftover();
  return out;
}

const recordsLine = (r) => (r ? `entries=${r.entries} identities=${r.identities} claims=${r.claims} mail=${r.mail}` : 'none');

export const countsLine = (o) => [
  `granted=${o.granted.length ? o.granted.join(',') : 'none'}`,
  `missing=${o.missing === null ? 'unknown' : o.missing.length ? o.missing.join(',') : 'none'}`,
  `swept=${o.swept}`, `plan=${o.plan}`, `deletion=${o.deletion}`, `deleted=${o.deleted}`, `gone=${o.gone}`,
  ...(o.records ? [`records: ${recordsLine(o.records)}`] : []),
  ...(o.leftover !== undefined ? [`left=${o.leftover}`] : []),
].join(' ');

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { loadServiceAccount, readServiceAccountFile } = await import('../security/service-account.mjs');
  const { mintToken } = await import('../rules-pull.mjs');
  const { opsToken } = await import('../launch-check.mjs');
  const SITE = process.env.SITE_URL || 'https://calvaryscribblings.co.uk';
  const ep = endpoints();
  let ok = true;

  // 1. the Functions' half
  if (!ep.emulator) {
    const sa = process.env.GUARD_SERVICE_ACCOUNT ? readServiceAccountFile(process.env.GUARD_SERVICE_ACCOUNT) : loadServiceAccount({ env: process.env });
    for (let call = 1; call <= 10; call++) {
      const res = await fetch(`${SITE}/api/fifty-to-one/tick`, {
        method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${opsToken(sa)}` }, body: '{}',
      }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      const list = (a) => (Array.isArray(a) ? (a.length ? a.join(',') : 'none') : 'unknown');
      console.log(`[fifty-to-one-tick] call ${call} HTTP ${res ? res.status : 'unreachable'} testMode=${j.testMode ?? '?'} cleared=${j.cleared?.entries ?? '?'}/${j.cleared?.files ?? '?'} functions.granted=${list(j.granted)} functions.missing=${list(j.missing)}`);
      if (!res || !res.ok) { ok = false; break; }
      if (j.more !== true) break;
    }
  }

  // 2–5, through the guard
  try {
    const guard = await openGuard(NAME);
    const token = ep.emulator ? 'owner' : await mintToken(process.env.GUARD_SERVICE_ACCOUNT ? readServiceAccountFile(process.env.GUARD_SERVICE_ACCOUNT) : loadServiceAccount({ env: process.env }));
    const o = await runHousekeeping({
      guard, now: Date.now(),
      list: (prefix) => listBucket(ep.gcs, token, prefix),
      permissions: () => askPermissions(ep.gcs, token),
    });
    console.log(`[fifty-to-one-housekeeping] ${guard.apply ? 'APPLY' : 'DRY RUN'} workflow.${countsLine(o)}`);
  } catch (e) {
    console.log(`[fifty-to-one-housekeeping] failed: ${String(e?.name || 'Error')} ${String(e?.message || '').slice(0, 120)}`);
    ok = false;
  }
  if (!ok) process.exit(1);
}
