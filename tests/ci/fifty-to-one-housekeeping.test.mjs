// FTO-2.5 — the Fifty to One housekeeping's decisions, pure (app/lib/fiftyToOneHousekeeping.js):
// the dates in London time, the plan, every refusal of the 8 May run, the sweep's 24-hour edge and
// what the bucket check keeps. The same decisions run for real on the emulators in
// tests/fifty-to-one/house.emulator.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEST_MODE_ENDS_MS, WINNER_ANNOUNCED_MS, PLAN_AT_MS, DELETE_AT_MS, STAGING_MAX_AGE_MS,
  testModeOpen, buildPlan, judgeDeletion, sweepable, judgePermissions, planForPage, winnerKeeps, REFUSALS,
  outcomeOf, strippedRecord, planDatabase, touchesWinner, stripAccountIds, leftoverOf, RESULT_STAGES,
} from '../../app/lib/fiftyToOneHousekeeping.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';

const london = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');

test('the dates are the rulings’ London wall-clock times', () => {
  assert.equal(london(TEST_MODE_ENDS_MS), 'Tuesday 5 January 2027 at 00:00');
  assert.equal(TEST_MODE_ENDS_MS, OPENS_MS, 'test mode ends the moment entries open');
  assert.equal(london(WINNER_ANNOUNCED_MS), 'Thursday 8 April 2027 at 00:00');
  assert.equal(london(PLAN_AT_MS), 'Monday 3 May 2027 at 09:00');
  assert.equal(london(DELETE_AT_MS), 'Saturday 8 May 2027 at 09:00');
  assert.equal(testModeOpen(TEST_MODE_ENDS_MS - 1), true);
  assert.equal(testModeOpen(TEST_MODE_ENDS_MS), false);
});

const obj = (name, generation = '1', md5Hash = `m-${name}`, size = 10) => ({ name, generation, md5Hash, size });
const WINNER = { entryNo: 'F2O-002', manuscript: { object: 'entries/F2O-002/manuscript.docx' }, synopsis: { object: 'entries/F2O-002/synopsis.txt' } };
const BUCKET = [
  obj('entries/F2O-001/manuscript.docx'), obj('entries/F2O-001/synopsis.txt'),
  obj('entries/F2O-002/manuscript.docx'), obj('entries/F2O-002/synopsis.txt'),
  obj('entries/F2O-003/manuscript.pdf'), obj('entries/F2O-003/synopsis.txt'),
];
const planned = () => buildPlan({ objects: BUCKET, winner: WINNER, now: PLAN_AT_MS }).plan;

test('the plan: everything but the winner’s two files, with each generation and MD5', () => {
  const p = planned();
  assert.equal(p.winner, 'F2O-002');
  assert.deepEqual(p.keeps.map((o) => o.name), winnerKeeps(WINNER));
  assert.equal(p.count, 4);
  assert.ok(!p.deletes.some((o) => o.name.includes('F2O-002')));
  assert.deepEqual(p.deletes[0], { name: 'entries/F2O-001/manuscript.docx', generation: '1', md5: 'm-entries/F2O-001/manuscript.docx', size: 10 });
});

test('the plan refuses with no winner, or with the winner’s files missing', () => {
  assert.deepEqual(buildPlan({ objects: BUCKET, winner: null, now: PLAN_AT_MS }), { ok: false, reason: 'no_winner' });
  assert.equal(buildPlan({ objects: BUCKET.slice(0, 3), winner: WINNER, now: PLAN_AT_MS }).reason, 'winner_files_missing');
});

const judge = (over = {}) => judgeDeletion({ now: DELETE_AT_MS, plan: planned(), winner: WINNER, hold: null, current: BUCKET, done: false, ...over });

test('the run: waits until 09:00 on 8 May, then deletes exactly the plan, once', () => {
  assert.equal(judge({ now: DELETE_AT_MS - 1 }).action, 'wait');
  const v = judge();
  assert.equal(v.action, 'delete');
  assert.deepEqual(v.deletes.map((o) => o.name), planned().deletes.map((o) => o.name));
  assert.equal(judge({ done: true }).action, 'done');
});

test('the run refuses: held, no winner, no plan, the plan holding the winner’s files, a changed object', () => {
  assert.deepEqual(judge({ hold: { at: 1 } }), { action: 'refuse', reason: 'held' });
  assert.deepEqual(judge({ winner: null }), { action: 'refuse', reason: 'no_winner' });
  assert.deepEqual(judge({ plan: null }), { action: 'refuse', reason: 'no_plan' });
  const bad = planned(); bad.deletes.push({ name: WINNER.synopsis.object, generation: '1', md5: 'x' });
  assert.deepEqual(judge({ plan: bad }), { action: 'refuse', reason: 'plan_has_winner' });
  assert.equal(judge({ winner: { ...WINNER, entryNo: 'F2O-003', manuscript: { object: 'a' }, synopsis: { object: 'b' } } }).reason, 'plan_has_winner', 'a plan made around another winner');
  const changed = BUCKET.map((o) => (o.name === 'entries/F2O-003/manuscript.pdf' ? { ...o, generation: '2' } : o));
  assert.deepEqual(judge({ current: changed }), { action: 'refuse', reason: 'changed', changed: 1 });
  const md5 = BUCKET.map((o) => (o.name === 'entries/F2O-001/synopsis.txt' ? { ...o, md5Hash: 'other' } : o));
  assert.equal(judge({ current: md5 }).reason, 'changed');
  for (const r of ['held', 'no_winner', 'no_plan', 'plan_has_winner', 'changed']) assert.ok(REFUSALS[r], `words for ${r}`);
});

test('an object already gone is counted, not a refusal; a new one is left alone', () => {
  const v = judge({ current: [...BUCKET.filter((o) => !o.name.startsWith('entries/F2O-001/')), obj('entries/F2O-004/synopsis.txt')] });
  assert.equal(v.action, 'delete');
  assert.equal(v.gone, 2);
  assert.deepEqual(v.deletes.map((o) => o.name), ['entries/F2O-003/manuscript.pdf', 'entries/F2O-003/synopsis.txt']);
});

test('the sweep: staging only, and only OLDER than 24 hours', () => {
  const t0 = Date.parse('2027-01-06T10:00:00Z');
  const objs = [{ name: 'staging/u/1', timeCreated: new Date(t0).toISOString() }, { name: 'entries/F2O-001/synopsis.txt', timeCreated: new Date(0).toISOString() }];
  assert.deepEqual(sweepable(objs, t0 + STAGING_MAX_AGE_MS), []);
  assert.deepEqual(sweepable(objs, t0 + STAGING_MAX_AGE_MS + 1).map((o) => o.name), ['staging/u/1']);
});

test('the bucket check keeps only the permissions asked about, and names what each account lacks', () => {
  assert.deepEqual(judgePermissions({ permissions: ['storage.objects.get', 'storage.objects.list', 'resourcemanager.projects.get'] }, 'workflow'),
    { granted: ['storage.objects.get', 'storage.objects.list'], missing: ['storage.objects.delete'] });
  assert.deepEqual(judgePermissions({}, 'functions').missing.length, 4);
});

test('the admin page never sees a staged upload’s name (it carries a uid)', () => {
  const p = buildPlan({ objects: [...BUCKET, obj('staging/AbCdEfGhIjKlMnOpQrStUvWxYz12/nonce')], winner: WINNER, now: PLAN_AT_MS }).plan;
  const page = JSON.stringify(planForPage(p));
  assert.ok(!page.includes('AbCdEfGhIjKl'));
  assert.ok(page.includes('staging (an upload that never finished)'));
});

// ── FTO-2.6: the run's reach into the database (ruled 10 Dec 2026) ──────────────────────────
const FULL = (extra = {}) => ({ state: 'standing', title: 'A Title', wordCount: 70000, country: 'GB', receivedAt: 1, file: { object: 'x' }, synopsis: { object: 'y' }, eligibility: { status: 'eligible' }, consents: {}, ...extra });

test('FTO-2.6: an entry record keeps only its outcome, and its title only when the results published it', () => {
  assert.deepEqual(strippedRecord(FULL()), { outcome: 'entered' });
  assert.deepEqual(strippedRecord(FULL({ eligibility: { status: 'ineligible', reason: 'x' }, state: 'ineligible' })), { outcome: 'ineligible' });
  assert.deepEqual(strippedRecord({ state: 'void', at: 1, why: 'withdrawn', place: 'returned' }), { outcome: 'withdrawn' });
  assert.deepEqual(strippedRecord({ state: 'void', at: 1 }), { outcome: 'void' });
  // the judging build's field: a stage, unpublished → no title
  assert.deepEqual(strippedRecord(FULL({ result: { stage: 'longlist', published: false } })), { outcome: 'longlist' });
  for (const stage of RESULT_STAGES) {
    assert.deepEqual(strippedRecord(FULL({ result: { stage, published: true } })), { outcome: stage, title: 'A Title' });
  }
  // a stage the results never named keeps nothing more
  assert.deepEqual(strippedRecord(FULL({ result: { stage: 'longlist', published: 'yes' } })), { outcome: 'longlist' });
  // stripping twice changes nothing
  const once = strippedRecord(FULL({ result: { stage: 'shortlist', published: true } }));
  assert.deepEqual(strippedRecord(once), once);
  assert.equal(outcomeOf({}), 'entered');
});

test('FTO-2.6: the database half deletes every entrant’s identity, claim and mail ledger but the winner’s', () => {
  const W = 'F2O-002';
  const { updates, counts } = planDatabase({
    entries: { 'F2O-001': FULL(), 'F2O-002': FULL(), 'F2O-003': { state: 'void', at: 1 }, junk: {} },
    identities: { 'F2O-001': { email: 'a@b' }, 'F2O-002': { email: 'w@b' } },
    claims: { uidA: { state: 'entered', entryNo: 'F2O-001' }, uidW: { state: 'entered', entryNo: W }, uidP: { state: 'pending', at: 1 } },
    mail: { 'F2O-001': { state: 'sent' }, 'F2O-002': { state: 'sent' } },
    winnerNo: W,
  });
  assert.deepEqual(updates, {
    'fifty_to_one/entries/F2O-001': { outcome: 'entered' },
    'fifty_to_one/entries/F2O-003': { outcome: 'void' },
    'fifty_to_one_identities/F2O-001': null,
    'fifty_to_one/claims/uidA': null,
    'fifty_to_one/claims/uidP': null,
    'fifty_to_one/mail/F2O-001': null,
  });
  assert.deepEqual(counts, { entries: 2, identities: 1, claims: 2, mail: 1, copies: 0 });
  assert.equal(touchesWinner(updates, W, 'uidW'), false);
  assert.equal(touchesWinner({ 'fifty_to_one_identities/F2O-002': null }, W), true);
  assert.equal(touchesWinner({ 'fifty_to_one/claims/uidW': null }, W, 'uidW'), true);
  // FTO-3.1: the reading copies' records and the names check's decisions go too, but the winner's
  const withCopies = planDatabase({ entries: {}, identities: {}, claims: {}, mail: {}, copies: { 'F2O-001': { state: 'made' }, [W]: { state: 'made' } }, checks: { 'F2O-001': { version: 2 }, [W]: { version: 1 } }, winnerNo: W });
  assert.deepEqual(withCopies.updates, { 'fifty_to_one/copies/F2O-001': null, 'fifty_to_one/names_check/F2O-001': null });
  assert.equal(withCopies.counts.copies, 1);
  // run again on what it left: nothing more to do
  const again = planDatabase({ entries: { 'F2O-001': { outcome: 'entered' }, 'F2O-003': { outcome: 'void' } }, identities: {}, claims: {}, mail: {}, winnerNo: W });
  assert.deepEqual(again.updates, {});
});

test('FTO-2.6: the plan loses the entrants’ account ids; the leftover names entries, never an account', () => {
  const plan = { at: 1, winner: 'F2O-002', deletes: [{ name: 'staging/uidABC/n1', generation: '1' }, { name: 'entries/F2O-001/synopsis.txt', generation: '2' }], keeps: [] };
  const out = stripAccountIds(plan);
  assert.equal(JSON.stringify(out).includes('uidABC'), false);
  assert.deepEqual(out.deletes.map((o) => o.name), ['staging/-/n1', 'entries/F2O-001/synopsis.txt']);
  const winner = { entryNo: 'F2O-002', manuscript: { object: 'entries/F2O-002/manuscript.docx' }, synopsis: { object: 'entries/F2O-002/synopsis.txt' } };
  const left = leftoverOf([
    { name: 'entries/F2O-002/manuscript.docx' }, { name: 'entries/F2O-002/synopsis.txt' },
    { name: 'entries/F2O-009/manuscript.pdf' }, { name: 'staging/uidXYZ/n2' }, { name: 'stray' },
  ], winner);
  assert.deepEqual(left, { winnerFiles: 2, others: 3, entries: ['F2O-009'], staging: 1, unknown: 1 });
  assert.equal(JSON.stringify(left).includes('uidXYZ'), false);
  assert.deepEqual(leftoverOf([{ name: 'entries/F2O-002/manuscript.docx' }, { name: 'entries/F2O-002/synopsis.txt' }], winner), { winnerFiles: 2, others: 0, entries: [], staging: 0, unknown: 0 });
});
