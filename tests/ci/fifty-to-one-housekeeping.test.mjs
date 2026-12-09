// FTO-2.5 — the Fifty to One housekeeping's decisions, pure (app/lib/fiftyToOneHousekeeping.js):
// the dates in London time, the plan, every refusal of the 8 May run, the sweep's 24-hour edge and
// what the bucket check keeps. The same decisions run for real on the emulators in
// tests/fifty-to-one/house.emulator.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEST_MODE_ENDS_MS, WINNER_ANNOUNCED_MS, PLAN_AT_MS, DELETE_AT_MS, STAGING_MAX_AGE_MS,
  testModeOpen, buildPlan, judgeDeletion, sweepable, judgePermissions, planForPage, winnerKeeps, REFUSALS,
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
