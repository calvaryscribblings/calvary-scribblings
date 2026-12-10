// FTO-2.5 — the Fifty to One's housekeeping, run FOR REAL against the Auth, database and Storage
// emulators (demo-calvary-fto), Resend stubbed, the clock injected around 5 January, 8 April, 3 May
// and 8 May 2027. Nothing reaches production.
//
//   · 'Clear test entries', and test mode closing at 00:00 on 5 January (the tick clears what's left)
//   · an account deletion withdrawing the entry at once (F5), before and after 8 April
//   · the winner: recorded, changed, fixed once the plan exists; every change logged
//   · the dry run, the 8 May deletion through the guard's MANIFEST mode, and every refusal
//   · the staging sweep's 24-hour edge; the bucket check; test entries never touching the tally
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { handleTick } from '../../functions/api/fifty-to-one/tick.js';
import { handleMe } from '../../functions/api/fifty-to-one/me.js';
import { withdrawForDeletion } from '../../functions/api/fifty-to-one/_house.js';
import { FTO_PATHS, KEEPER_PATHS, ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import {
  HOUSE_PATHS, TEST_MODE_ENDS_MS, WINNER_ANNOUNCED_MS, PLAN_AT_MS, DELETE_AT_MS, STAGING_MAX_AGE_MS, BUCKET_PERMISSIONS,
} from '../../app/lib/fiftyToOneHousekeeping.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { openGuard, BACKUP_BUCKET, GuardRefusal } from '../../scripts/safety/guard.mjs';
import { runHousekeeping, listBucket, NAME } from '../../scripts/fifty-to-one/housekeeping.mjs';
import { ENV, NS, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, listObjects, iam, readObject } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const DECEMBER = OPENS_MS - 10 * 86_400_000;
const OWNER = { Authorization: 'Bearer owner' };
let founder, writers;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  iam.granted = null;
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  writers = [await tokenFor(), await tokenFor(), await tokenFor()];
});
after(() => clearAccounts());

const admin = async (token, body, now) => {
  const res = await handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
  return { status: res.status, body: await res.json() };
};
async function enter(w, now = IN_WINDOW) {
  const form = new FormData();
  form.set('entry', JSON.stringify(goodFields()));
  form.set('manuscript', new File([docx()], 'novel.docx', { type: DOCX }));
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now, rulesVersion: '2026-12-20' });
  return { status: res.status, body: await res.json() };
}
const tick = async (now) => {
  const res = await handleTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) });
  return { status: res.status, body: await res.json() };
};
const logActions = async () => Object.values((await get(KEEPER_PATHS.log)) || {}).map((l) => `${l.action}${l.target ? ` ${l.target}` : ''}`);

// The scheduled script's half, through the REAL guard on the emulators.
const lines = [];
async function house(now, { apply = true, granted = BUCKET_PERMISSIONS } = {}) {
  const guard = await openGuard(NAME, { apply, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: (s) => lines.push(s) });
  return runHousekeeping({
    guard, now, log: (s) => lines.push(s),
    list: (prefix) => listBucket(STORAGE, 'owner', prefix),
    permissions: async () => ({ permissions: granted }),
  });
}
async function upload(name, text) {
  const r = await fetch(`${STORAGE}/upload/storage/v1/b/${ENTRIES_BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...OWNER, 'Content-Type': 'text/plain' }, body: text });
  assert.ok(r.ok, `upload ${r.status}`);
  return r.json();
}
async function backups() {
  const r = await fetch(`${STORAGE}/storage/v1/b/${BACKUP_BUCKET}/o?prefix=${encodeURIComponent(`guard/${NAME}/`)}`, { headers: OWNER });
  return r.ok ? ((await r.json()).items || []).map((i) => i.name) : [];
}
const readBackup = async (name) => JSON.parse(Buffer.from(await (await fetch(`${STORAGE}/storage/v1/b/${BACKUP_BUCKET}/o/${encodeURIComponent(name)}?alt=media`, { headers: OWNER })).arrayBuffer()).toString('utf8'));

/** Three real entries, F2O-001…003, and the winner recorded as F2O-002. */
async function threeEntriesAndAWinner() {
  for (const w of writers) assert.equal((await enter(w)).status, 200);
  const r = await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-002' }, IN_WINDOW + 1000);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r;
}

// ── test entries (F10) ──────────────────────────────────────────────────────────────────────
async function twoTestEntries() {
  await admin(founder.idToken, { action: 'testMode', on: true }, DECEMBER);
  assert.equal((await enter(founder, DECEMBER)).body.entryNo, 'T-001');
  await admin(founder.idToken, { action: 'clearMyTest' }, DECEMBER);
  assert.equal((await enter(founder, DECEMBER)).body.entryNo, 'T-002');
}

test('‘Clear test entries’ removes every test entry’s records, files, claim and mail ledger, and is logged; the tallies stay', async () => {
  await twoTestEntries();
  assert.ok((await listObjects('test/')).length >= 4);
  assert.ok(await get(FTO_PATHS.testMailRoot));
  const r = await admin(founder.idToken, { action: 'clearTests' }, DECEMBER);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.cleared, { entries: 2, files: 4, more: false });
  assert.deepEqual(await listObjects('test/'), []);
  for (const p of ['entries', 'identities', 'claims', 'mail']) assert.equal(await get(`${HOUSE_PATHS.testRoot}/${p}`), null, p);
  assert.equal((await get(FTO_PATHS.testTally)).issued, 2, 'the T- numbers are never given twice');
  assert.equal(await get(FTO_PATHS.tally), null, 'the real tally was never touched');
  assert.ok((await logActions()).includes('clear_tests'));
  assert.equal((await enter(founder, DECEMBER)).body.entryNo, 'T-003', 'test mode still works afterwards');
});

test('test mode closes at 00:00 on 5 January: off for the form, refused for the switch, and the tick clears what was left', async () => {
  await twoTestEntries();
  const at = (now) => handleMe({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/me', { method: 'POST', headers: { authorization: `Bearer ${founder.idToken}` } }) }, { now }).then((r) => r.json());
  assert.equal((await at(TEST_MODE_ENDS_MS - 1)).test, true);
  assert.equal((await at(TEST_MODE_ENDS_MS)).test, false);
  assert.equal((await admin(founder.idToken, { action: 'read' }, TEST_MODE_ENDS_MS)).body.testMode, false);
  const refusedOn = await admin(founder.idToken, { action: 'testMode', on: true }, TEST_MODE_ENDS_MS);
  assert.equal(refusedOn.status, 409);
  assert.equal(refusedOn.body.code, 'test_closed');
  // a founder's entry from 00:00 is a real one: the rules aren't published in this test, so it is closed
  const form = new FormData();
  form.set('entry', JSON.stringify(goodFields()));
  form.set('manuscript', new File([docx()], 'n.docx', { type: DOCX }));
  const real = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${founder.idToken}` }, body: form }) }, { now: TEST_MODE_ENDS_MS, rulesVersion: null });
  assert.equal((await real.json()).code, 'closed');

  const early = await tick(TEST_MODE_ENDS_MS - 1);
  assert.deepEqual([early.body.testMode, early.body.cleared], ['open', { entries: 0, files: 0 }]);
  assert.ok(await get(`${HOUSE_PATHS.testRoot}/entries`), 'nothing cleared before 00:00');
  const t = await tick(TEST_MODE_ENDS_MS);
  assert.equal(t.status, 200);
  assert.deepEqual([t.body.testMode, t.body.cleared], ['closed', { entries: 2, files: 4 }]);
  assert.equal(await get(`${HOUSE_PATHS.testRoot}/founders`), null, 'every founder’s flag is gone');
  assert.equal(await get(`${HOUSE_PATHS.testRoot}/entries`), null);
  assert.deepEqual(await listObjects('test/'), []);
  assert.equal(await get(FTO_PATHS.tally), null, 'the real tally untouched');
});

test('test entries never touch the tally: entered, marked ineligible, withdrawn on an account deletion', async () => {
  assert.equal((await enter(writers[0])).status, 200);
  const before = await get(FTO_PATHS.tally);
  await admin(founder.idToken, { action: 'testMode', on: true }, DECEMBER);
  assert.equal((await enter(founder, DECEMBER)).body.entryNo, 'T-001');
  const el = await handleEligibility({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/eligibility', { method: 'POST', headers: { authorization: `Bearer ${founder.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entryNo: 'T-001', status: 'ineligible', reason: 'has_agent' }) }) }, { now: DECEMBER });
  assert.equal(el.status, 200);
  const out = await withdrawForDeletion(ENV, 'owner', founder.uid, { now: DECEMBER });
  assert.equal(out.placesReturned, 0);
  assert.deepEqual(await get(FTO_PATHS.tally), before);
});

// ── an account deletion (F5) ────────────────────────────────────────────────────────────────
test('F5 before 8 April: the entry goes at once — files, identity, claim, mail — leaving a void marker; its place is freed and the latch stays', async () => {
  await threeEntriesAndAWinner();
  await put(`${FTO_PATHS.control}/latched`, true);
  const standing = (await get(FTO_PATHS.tally)).standing;
  const out = await withdrawForDeletion(ENV, 'owner', writers[0].uid, { now: WINNER_ANNOUNCED_MS - 1 });
  assert.deepEqual(out, { entries: 1, files: 2, placesReturned: 1, winnerKept: false, winnerCleared: false });
  assert.deepEqual(await listObjects('entries/F2O-001/'), []);
  assert.equal(await get(FTO_PATHS.identity('F2O-001')), null);
  assert.equal(await get(FTO_PATHS.claim(writers[0].uid)), null);
  assert.equal(await get(FTO_PATHS.mail('F2O-001')), null);
  assert.deepEqual(await get(FTO_PATHS.entry('F2O-001')), { state: 'void', at: WINNER_ANNOUNCED_MS - 1, why: 'withdrawn', place: 'returned' });
  assert.equal((await get(FTO_PATHS.tally)).standing, standing - 1);
  assert.equal((await get(FTO_PATHS.control)).latched, true, 'reopening stays by hand');
  assert.ok((await logActions()).includes('withdrawn F2O-001'));
  // run again (a retried deletion): nothing more is freed
  await withdrawForDeletion(ENV, 'owner', writers[0].uid, { now: WINNER_ANNOUNCED_MS });
  assert.equal((await get(FTO_PATHS.tally)).standing, standing - 1);
});

test('F5 before 8 April for the winner: everything goes and the winner’s record is cleared, logged', async () => {
  await threeEntriesAndAWinner();
  const out = await withdrawForDeletion(ENV, 'owner', writers[1].uid, { now: WINNER_ANNOUNCED_MS - 1 });
  assert.equal(out.winnerCleared, true);
  assert.deepEqual(await listObjects('entries/F2O-002/'), []);
  assert.equal(await get(HOUSE_PATHS.winner), null);
  assert.ok((await logActions()).includes('winner:cleared F2O-002'));
});

test('F5 from 8 April: still at once, except the winner’s manuscript and synopsis, which stay', async () => {
  await threeEntriesAndAWinner();
  const w = await withdrawForDeletion(ENV, 'owner', writers[1].uid, { now: WINNER_ANNOUNCED_MS });
  assert.equal(w.winnerKept, true);
  assert.equal((await listObjects('entries/F2O-002/')).length, 2, 'the publishing deal’s files');
  assert.equal(await get(FTO_PATHS.identity('F2O-002')), null);
  assert.equal(await get(FTO_PATHS.claim(writers[1].uid)), null);
  assert.equal((await get(FTO_PATHS.entry('F2O-002'))).kept, 'winner');
  assert.equal((await get(HOUSE_PATHS.winner)).entryNo, 'F2O-002', 'the winner stands');
  await withdrawForDeletion(ENV, 'owner', writers[2].uid, { now: WINNER_ANNOUNCED_MS + 1 });
  assert.deepEqual(await listObjects('entries/F2O-003/'), [], 'anyone else’s still goes at once');
});

test('an account with no entry: nothing happens', async () => {
  assert.deepEqual(await withdrawForDeletion(ENV, 'owner', writers[0].uid, { now: IN_WINDOW }), { entries: 0, files: 0, placesReturned: 0, winnerKept: false, winnerCleared: false });
});

// ── the winner ──────────────────────────────────────────────────────────────────────────────
test('the winner: founders only, a standing entry only, changeable, every change logged', async () => {
  for (const w of writers) await enter(w);
  const keeperTry = await admin(writers[0].idToken, { action: 'setWinner', entryNo: 'F2O-001' }, IN_WINDOW);
  assert.equal(keeperTry.status, 403);
  assert.equal((await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-009' }, IN_WINDOW)).body.code, 'not_standing');
  assert.equal((await admin(founder.idToken, { action: 'setWinner', entryNo: 'nope' }, IN_WINDOW)).status, 400);
  await handleEligibility({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/eligibility', { method: 'POST', headers: { authorization: `Bearer ${founder.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entryNo: 'F2O-003', status: 'ineligible', reason: 'has_agent' }) }) }, { now: IN_WINDOW });
  assert.equal((await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-003' }, IN_WINDOW)).body.code, 'not_standing');
  const a = await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-001' }, IN_WINDOW);
  assert.equal(a.body.house.winner.entryNo, 'F2O-001');
  const b = await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-002' }, IN_WINDOW + 1);
  assert.equal(b.body.house.winner.entryNo, 'F2O-002');
  const rec = await get(HOUSE_PATHS.winner);
  assert.deepEqual(Object.keys(rec).sort(), ['at', 'by', 'entryNo', 'manuscript', 'synopsis']);
  assert.equal(rec.manuscript.object, 'entries/F2O-002/manuscript.docx');
  assert.deepEqual((await logActions()).sort(), ['eligibility:ineligible F2O-003', 'winner F2O-001', 'winner:changed F2O-002']);
});

test('the winner is fixed once the dry run has written its plan', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  assert.ok(await get(HOUSE_PATHS.plan));
  const r = await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-001' }, PLAN_AT_MS + 1);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'fixed');
  assert.equal((await admin(founder.idToken, { action: 'read' }, PLAN_AT_MS + 1)).body.house.winnerChangeable, false);
});

// ── the dry run and the 8 May deletion ──────────────────────────────────────────────────────
test('before 3 May nothing is planned; from 09:00 on 3 May the plan is written and NOTHING is deleted', async () => {
  await threeEntriesAndAWinner();
  const before = await listObjects('');
  assert.equal((await house(PLAN_AT_MS - 1)).plan, 'none');
  assert.equal(await get(HOUSE_PATHS.plan), null);
  const o = await house(PLAN_AT_MS);
  assert.equal(o.plan, 'written');
  const plan = await get(HOUSE_PATHS.plan);
  assert.equal(plan.winner, 'F2O-002');
  assert.equal(plan.count, 4);
  assert.deepEqual(plan.keeps.map((k) => k.name), ['entries/F2O-002/manuscript.docx', 'entries/F2O-002/synopsis.txt']);
  assert.deepEqual(await listObjects(''), before, 'the dry run deletes nothing');
  const shown = (await admin(founder.idToken, { action: 'read' }, PLAN_AT_MS + 1)).body.house;
  assert.equal(shown.plan.count, 4);
  assert.equal(shown.deletion.state, 'waiting');
  assert.equal((await house(DELETE_AT_MS - 1)).deletion, 'waiting');
  assert.deepEqual(await listObjects(''), before, 'still nothing, a minute before 09:00 on 8 May');
});

test('at 09:00 on 8 May exactly the plan is deleted, once, through the guard’s manifest mode: no bytes kept anywhere', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  const late = await upload('entries/F2O-004/synopsis.txt', 'arrived after the plan');
  assert.ok(late.generation);
  const prior = new Set(await backups());   // FTO-3.1: other suites' backups share the bucket
  const o = await house(DELETE_AT_MS);
  assert.deepEqual([o.deletion, o.deleted, o.gone], ['done', 4, 0]);
  assert.deepEqual(await listObjects(''), ['entries/F2O-002/manuscript.docx', 'entries/F2O-002/synopsis.txt', 'entries/F2O-004/synopsis.txt'],
    'the winner’s two stay, and an object outside the plan is left alone');
  assert.equal((await get(HOUSE_PATHS.deletion)).state, 'done');
  // the guard's backup: a manifest only — no object copies
  const names = (await backups()).filter((n) => !prior.has(n));
  assert.ok(names.length >= 1);
  assert.ok(!names.some((n) => n.includes('/objects/')), 'no copy of any manuscript in the backup bucket');
  const manifests = (await Promise.all(names.filter((n) => /batch-\d+\.json$/.test(n)).map(readBackup))).filter((m) => m.kind === 'storage-manifest' && m.label === 'the 8 May deletion');
  assert.equal(manifests.length, 1);
  assert.equal(manifests[0].objects.length, 4);
  assert.deepEqual(Object.keys(manifests[0].objects[0]).sort(), ['bucket', 'existed', 'generation', 'md5', 'name', 'op', 'size']);
  // once
  const again = await house(DELETE_AT_MS + 15 * 60_000);
  assert.equal(again.deletion, 'done');
  assert.equal(again.deleted, 0);
  assert.equal((await listObjects('')).length, 3);
});

test('the run refuses, and says why, when a founder has pressed ‘Hold the deletion’ (logged); released, it runs', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  assert.equal((await admin(founder.idToken, { action: 'hold', on: true }, PLAN_AT_MS + 1)).status, 200);
  const before = await listObjects('');
  const o = await house(DELETE_AT_MS);
  assert.equal(o.deletion, 'refused');
  assert.deepEqual(await listObjects(''), before);
  const shown = (await admin(founder.idToken, { action: 'read' }, DELETE_AT_MS + 1)).body.house;
  assert.deepEqual([shown.deletion.state, shown.deletion.reason, shown.deletion.words], ['refused', 'held', 'A founder has held the deletion.']);
  await admin(founder.idToken, { action: 'hold', on: false }, DELETE_AT_MS + 2);
  assert.ok((await logActions()).includes('hold') && (await logActions()).includes('hold:released'));
  assert.equal((await house(DELETE_AT_MS + 3)).deletion, 'done');
});

test('the run refuses when no winner is recorded (and so no plan was written)', async () => {
  for (const w of writers) await enter(w);
  const before = await listObjects('');
  assert.equal((await house(PLAN_AT_MS)).plan, 'refused');
  assert.equal(await get(HOUSE_PATHS.plan), null);
  assert.equal((await house(DELETE_AT_MS)).deletion, 'refused');
  assert.equal((await get(HOUSE_PATHS.deletion)).reason, 'no_winner');
  assert.deepEqual(await listObjects(''), before);
});

test('the run refuses when the plan includes the winner’s files', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  const plan = await get(HOUSE_PATHS.plan);
  plan.deletes.push({ ...plan.keeps[0] });
  await put(HOUSE_PATHS.plan, plan);
  const before = await listObjects('');
  assert.equal((await house(DELETE_AT_MS)).deletion, 'refused');
  assert.equal((await get(HOUSE_PATHS.deletion)).reason, 'plan_has_winner');
  assert.deepEqual(await listObjects(''), before);
});

test('the run refuses when any object has changed since the plan — and deletes none of the others', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  await upload('entries/F2O-003/synopsis.txt', 'replaced after the plan');
  const before = await listObjects('');
  assert.equal((await house(DELETE_AT_MS)).deletion, 'refused');
  const d = await get(HOUSE_PATHS.deletion);
  assert.deepEqual([d.reason, d.changed], ['changed', 1]);
  assert.deepEqual(await listObjects(''), before);
});

test('an object the plan names that is already gone (an account deletion took it) is counted, not refused', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  await withdrawForDeletion(ENV, 'owner', writers[0].uid, { now: PLAN_AT_MS + 60_000 });
  const o = await house(DELETE_AT_MS);
  assert.deepEqual([o.deletion, o.deleted, o.gone], ['done', 2, 2]);
  assert.deepEqual(await listObjects(''), ['entries/F2O-002/manuscript.docx', 'entries/F2O-002/synopsis.txt']);
});

// ── FTO-2.6: the run's reach into the database, and what's left after it (ruled 10 Dec 2026) ──
const markIneligible = (no, now) => handleEligibility({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/eligibility', { method: 'POST', headers: { authorization: `Bearer ${founder.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entryNo: no, status: 'ineligible', reason: 'has_agent' }) }) }, { now });
const recordsOf = async (no, w) => ({ entry: await get(FTO_PATHS.entry(no)), identity: await get(FTO_PATHS.identity(no)), claim: await get(FTO_PATHS.claim(w.uid)), mail: await get(FTO_PATHS.mail(no)) });

test('FTO-2.6: the run deletes every entrant’s identity, claim and mail ledger and cuts each record to number, outcome and published title — except the winner’s', async () => {
  await threeEntriesAndAWinner();
  assert.equal((await markIneligible('F2O-003', IN_WINDOW + 2000)).status, 200);
  // the judging build's field: F2O-001 reached the longlist, and the results named it
  await put(`${FTO_PATHS.entry('F2O-001')}/result`, { stage: 'longlist', published: true });
  const title = goodFields().title;
  const winnerBefore = await recordsOf('F2O-002', writers[1]);
  assert.ok(winnerBefore.identity && winnerBefore.claim && winnerBefore.entry.title);

  await house(PLAN_AT_MS);
  const plan = await get(HOUSE_PATHS.plan);
  assert.deepEqual(Object.keys(plan.records).sort(), ['claims', 'copies', 'entries', 'identities', 'mail']);
  assert.equal(plan.records.entries, 2);
  assert.equal(plan.records.identities, 2);
  assert.equal(plan.records.claims, 2);
  const shown = (await admin(founder.idToken, { action: 'read' }, PLAN_AT_MS + 1)).body.house;
  assert.deepEqual(shown.plan.records, plan.records, 'the admin page lists the database deletions as counts');
  // the dry run deleted no record either
  assert.ok(await get(FTO_PATHS.identity('F2O-001')));
  // as if a staged upload had been planned: its name carries an account id
  plan.deletes.push({ name: `staging/${writers[0].uid}/abc`, generation: '1', md5: null, size: 1 });
  await put(HOUSE_PATHS.plan, plan);
  await upload('entries/F2O-004/synopsis.txt', 'arrived after the plan');

  const o = await house(DELETE_AT_MS);
  assert.equal(o.deletion, 'done');
  assert.deepEqual(o.records, plan.records);
  assert.deepEqual(await get(FTO_PATHS.entry('F2O-001')), { outcome: 'longlist', title });
  assert.deepEqual(await get(FTO_PATHS.entry('F2O-003')), { outcome: 'ineligible' });
  for (const [no, w] of [['F2O-001', writers[0]], ['F2O-003', writers[2]]]) {
    assert.equal(await get(FTO_PATHS.identity(no)), null, no);
    assert.equal(await get(FTO_PATHS.claim(w.uid)), null, no);
    assert.equal(await get(FTO_PATHS.mail(no)), null, no);
  }
  assert.deepEqual(await recordsOf('F2O-002', writers[1]), winnerBefore, 'the winner’s records stay, untouched');
  assert.ok(await get(HOUSE_PATHS.winner));
  assert.deepEqual((await get(HOUSE_PATHS.deletion)).records, plan.records);

  // no entrant's account id is left in the plan or the housekeeping records
  const flat = JSON.stringify(await get('fifty_to_one/housekeeping'));
  for (const w of writers) assert.equal(flat.includes(w.uid), false, 'an account id survived');

  // 7. after the run: the bucket listed again — the winner's two, and the late one by entry number
  const left = await get(HOUSE_PATHS.leftover);
  assert.deepEqual([left.winnerFiles, left.others, left.entries, left.staging, left.unknown], [2, 1, ['F2O-004'], 0, 0]);
  const after = (await admin(founder.idToken, { action: 'read' }, DELETE_AT_MS + 1)).body.house;
  assert.deepEqual([after.leftover.winnerFiles, after.leftover.others, after.leftover.entries], [2, 1, ['F2O-004']]);
  assert.deepEqual(after.deletion.records, plan.records);
  for (const w of writers) assert.equal(JSON.stringify(after).includes(w.uid), false);
  // the records went through the guard with its usual backups
  assert.ok((await backups()).length >= 2);
});

test('FTO-2.6: every refusal holds for the records too — held, changed, no winner — and a dry run deletes none', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  const snapshot = async () => ({ ids: await get('fifty_to_one_identities'), claims: await get('fifty_to_one/claims'), entries: await get('fifty_to_one/entries'), mail: await get(FTO_PATHS.mailRoot) });
  const before = await snapshot();
  const dry = await house(DELETE_AT_MS, { apply: false });
  assert.equal(dry.deletion, 'would_delete');
  assert.equal(dry.records.identities, 2);
  assert.deepEqual(await snapshot(), before, 'a dry run deletes no record');
  await admin(founder.idToken, { action: 'hold', on: true }, DELETE_AT_MS);
  assert.equal((await house(DELETE_AT_MS + 1)).deletion, 'refused');
  assert.deepEqual(await snapshot(), before, 'held');
  await admin(founder.idToken, { action: 'hold', on: false }, DELETE_AT_MS + 2);
  await upload('entries/F2O-003/synopsis.txt', 'replaced after the plan');
  assert.equal((await house(DELETE_AT_MS + 3)).deletion, 'refused');
  assert.deepEqual(await snapshot(), before, 'changed');
  await put(HOUSE_PATHS.winner, null);
  assert.equal((await house(DELETE_AT_MS + 4)).deletion, 'refused');
  assert.deepEqual(await snapshot(), before, 'no winner');
  assert.equal(await get(HOUSE_PATHS.leftover), null, 'nothing is listed as left until the run has deleted');
});

test('FTO-2.6: a run that stopped after the files finishes the records on the next tick', async () => {
  await threeEntriesAndAWinner();
  await house(PLAN_AT_MS);
  await put(HOUSE_PATHS.deletion, { state: 'files_done', at: DELETE_AT_MS, deleted: 4, gone: 0 });
  const o = await house(DELETE_AT_MS + 15 * 60_000);
  assert.deepEqual([o.deletion, o.deleted, o.gone], ['done', 4, 0]);
  assert.equal(await get(FTO_PATHS.identity('F2O-001')), null);
  assert.ok(await get(FTO_PATHS.identity('F2O-002')));
});

test('a dry run of the script writes nothing at all', async () => {
  await threeEntriesAndAWinner();
  const before = await listObjects('');
  const o = await house(DELETE_AT_MS, { apply: false });
  assert.equal(o.deletion, 'would_delete');
  assert.equal(o.deleted, 4);
  assert.deepEqual(await listObjects(''), before);
  assert.equal(await get(HOUSE_PATHS.plan), null);
});

// ── the staging sweep ───────────────────────────────────────────────────────────────────────
test('the sweep deletes a staged upload OLDER than 24 hours, through manifest mode, and nothing else', async () => {
  await threeEntriesAndAWinner();
  const s = await upload(`staging/${writers[0].uid}/abandoned`, 'x');
  const created = Date.parse(s.timeCreated);
  assert.equal((await house(created + STAGING_MAX_AGE_MS)).swept, 0, 'exactly 24 hours is not older');
  assert.deepEqual(await listObjects('staging/'), [`staging/${writers[0].uid}/abandoned`]);
  assert.equal((await house(created + STAGING_MAX_AGE_MS + 1)).swept, 1);
  assert.deepEqual(await listObjects('staging/'), []);
  assert.equal((await listObjects('entries/')).length, 6, 'entries untouched');
  assert.equal((await get(HOUSE_PATHS.sweep)).swept, 1);
});

// ── the guard's manifest mode ───────────────────────────────────────────────────────────────
test('the guard: the manuscripts bucket only in manifest mode, manifest mode only there, deletes and (FTO-3.1) create-only uploads', async () => {
  await upload('entries/F2O-009/synopsis.txt', 'x');
  const g = await openGuard('fto-guard-test', { apply: true, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: () => {} });
  await assert.rejects(g.storage({ deletes: [{ bucket: ENTRIES_BUCKET, name: 'entries/F2O-009/synopsis.txt' }] }), GuardRefusal);
  await assert.rejects(g.storage({ deletes: [{ name: 'covers/a.png' }] }, { manifestOnly: true }), GuardRefusal);
  await assert.rejects(g.storage({ uploads: [{ bucket: ENTRIES_BUCKET, name: 'entries/F2O-009/x', body: 'x' }] }, { manifestOnly: true }), GuardRefusal);
  await assert.rejects(g.storage({ deletes: [{ bucket: ENTRIES_BUCKET, name: 'entries/F2O-009/synopsis.txt', generation: '1' }] }, { manifestOnly: true }), GuardRefusal, 'a generation other than the one planned');
  assert.deepEqual(await listObjects('entries/F2O-009/'), ['entries/F2O-009/synopsis.txt']);
  // FTO-3.1: manifest mode also CREATES an object that doesn't exist yet (the reading copies), and never
  // overwrites one, nor re-labels one
  await assert.rejects(g.storage({ uploads: [{ bucket: ENTRIES_BUCKET, name: 'entries/F2O-009/synopsis.txt', body: 'y', createOnly: true }] }, { manifestOnly: true }), GuardRefusal, 'an overwrite');
  await assert.rejects(g.storage({ metadata: [{ bucket: ENTRIES_BUCKET, name: 'entries/F2O-009/synopsis.txt', metadata: { a: 'b' } }] }, { manifestOnly: true }), GuardRefusal);
  assert.equal((await g.storage({ uploads: [{ bucket: ENTRIES_BUCKET, name: 'copies/F2O-009/copy-1.json', body: '{}', contentType: 'application/json', createOnly: true }] }, { manifestOnly: true })).applied, true);
  assert.deepEqual(await listObjects('copies/F2O-009/'), ['copies/F2O-009/copy-1.json']);
  assert.equal(Buffer.from(await readObject('entries/F2O-009/synopsis.txt')).toString(), 'x', 'never overwritten');
});

// ── the bucket check ────────────────────────────────────────────────────────────────────────
test('the bucket check: as the Functions’ account and as the workflow’s; permission names only, missing ones named', async () => {
  iam.granted = ['storage.objects.get', 'storage.objects.list', 'storage.objects.create'];
  const t = await tick(DECEMBER);
  assert.deepEqual([t.body.granted, t.body.missing], [['storage.objects.create', 'storage.objects.get', 'storage.objects.list'], ['storage.objects.delete']]);
  const o = await house(DECEMBER, { granted: ['storage.objects.list', 'storage.objects.get', 'storage.objects.delete'] });
  assert.deepEqual(o.missing, []);
  const shown = (await admin(founder.idToken, { action: 'read' }, DECEMBER)).body.house.bucketCheck;
  assert.deepEqual(shown.functions.missing, ['storage.objects.delete']);
  assert.deepEqual(shown.workflow.granted, ['storage.objects.delete', 'storage.objects.get', 'storage.objects.list']);
  const all = JSON.stringify(await get(HOUSE_PATHS.bucketCheckRoot));
  assert.ok(!all.includes('@') && !all.includes('svc'), 'no account address is recorded');
  assert.ok(!lines.join('\n').includes('@'), 'nor printed');
});

test('FTO-2.6: an unchanged bucket check is not written again (the database drops an empty “missing” list)', async () => {
  const recorded = async () => (await get(HOUSE_PATHS.bucketCheck('workflow')))?.at;
  await house(DECEMBER);                                   // all granted: missing is []
  const first = await recorded();
  assert.ok(first);
  const before = (await backups()).length;
  await house(DECEMBER + 15 * 60_000);
  assert.equal(await recorded(), first, 'the record is not rewritten');
  assert.equal((await backups()).length, before, 'and no backup is made for it');
  await house(DECEMBER + 30 * 60_000, { granted: ['storage.objects.list'] });
  assert.notEqual(await recorded(), first, 'a real change is recorded');
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
