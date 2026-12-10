// FTO-2.4b — who sees what (Ikenna's rulings, 9 Dec 2026), run for real against the Auth, database
// and Storage emulators (demo-calvary-fto), Resend stubbed. Nothing reaches production.
//
//   · founders: the list WITHOUT names, eligibility, downloads, the switch, the names keeper
//   · the names keeper (granted by a founder, by her account's email): the list WITH names and
//     eligibility; no switch, no downloads; every view of names logged
//   · eligibility: the 12 reasons, "other" needs a note, ineligible frees a place (F2), the latch stays
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleList } from '../../functions/api/fifty-to-one/list.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { handleDownload } from '../../functions/api/fifty-to-one/download.js';
import { FTO_PATHS, KEEPER_PATHS, INELIGIBLE_REASONS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const BEFORE_TEST_END = OPENS_MS - 86_400_000;   // FTO-2.5: test mode ends when entries open
let founder, keeper, reader;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  keeper = await tokenFor();
  reader = await tokenFor();
});
after(() => clearAccounts());

const call = (handler, path) => async (token, body = {}, opts = {}) => {
  const res = await handler({ env: ENV, request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now: IN_WINDOW + 60_000, ...opts });
  return { status: res.status, body: await res.json() };
};
const admin = call(handleAdmin, 'admin');
const list = call(handleList, 'list');
const eligibility = call(handleEligibility, 'eligibility');
const download = call(handleDownload, 'download');

async function enter(w, fields = goodFields(), now = IN_WINDOW) {
  const form = new FormData();
  form.set('entry', JSON.stringify(fields));
  form.set('manuscript', new File([docx()], 'a-test-writer-novel.docx', { type: DOCX }));
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now, rulesVersion: '2026-12-20' });
  return (await res.json()).entryNo;
}
const grant = () => admin(founder.idToken, { action: 'grantKeeper', email: keeper.email });
const logLines = async () => Object.values((await get(KEEPER_PATHS.log)) || {});

// ── the names keeper ────────────────────────────────────────────────────────────────────────
test('a founder grants the names keeper by her account’s email; stored and logged by uid alone', async () => {
  const r = await grant();
  assert.equal(r.status, 200);
  assert.equal(r.body.keeper.uidTail, keeper.uid.slice(-6));
  assert.deepEqual(Object.keys(await get(KEEPER_PATHS.root)), [keeper.uid]);
  const lines = await logLines();
  assert.equal(lines.length, 1);
  assert.deepEqual({ by: lines[0].by, action: lines[0].action, target: lines[0].target }, { by: founder.uid, action: 'grant', target: keeper.uid });
  // her email is nowhere in the database
  const everything = JSON.stringify(await get(''));
  assert.ok(!everything.includes(keeper.email));
});

test('only founders grant or remove; never a founder, never a second keeper, never an unknown address', async () => {
  assert.equal((await admin(reader.idToken, { action: 'grantKeeper', email: keeper.email })).status, 403);
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: 'nobody-here@example.test' })).status, 404);
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: 'not an email' })).status, 400);
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: founder.email })).body.code, 'founder');
  await grant();
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: reader.email })).body.code, 'exists');
  assert.equal((await admin(keeper.idToken, { action: 'removeKeeper' })).status, 403);
  assert.equal((await admin(founder.idToken, { action: 'removeKeeper' })).status, 200);
  assert.equal(await get(KEEPER_PATHS.root), null);
  assert.deepEqual((await logLines()).map((l) => l.action).sort(), ['grant', 'remove']);
  // removed: she sees nothing
  assert.equal((await list(keeper.idToken)).status, 403);
});

// ── the list ───────────────────────────────────────────────────────────────────────────────
test('founders see every entry without names: no name, pen name, email or file name anywhere in the answer', async () => {
  await enter(reader, goodFields({ fullName: 'Ada Q. Writer', penName: 'A. Quill' }));
  const r = await list(founder.idToken);
  assert.equal(r.status, 200);
  assert.equal(r.body.role, 'founder');
  const row = r.body.entries[0];
  assert.deepEqual(Object.keys(row).sort(), ['copy', 'country', 'eligibility', 'entryNo', 'ineligibleMail', 'mail', 'receivedAt', 'state', 'test', 'title', 'withdrawn', 'wordCount', 'wordFlags']);
  assert.equal(row.mail, 'sent');
  const flat = JSON.stringify(r.body);
  for (const s of ['Ada Q. Writer', 'A. Quill', reader.email, 'a-test-writer-novel']) assert.ok(!flat.includes(s), s);
  // and a founder's view of the list is not a view of names: nothing logged
  assert.deepEqual(await logLines(), []);
});

test('the names keeper sees the same list with names, and each view is logged by uid and time', async () => {
  await enter(reader, goodFields({ fullName: 'Ada Q. Writer', penName: 'A. Quill' }));
  assert.equal((await list(keeper.idToken)).status, 403);         // not yet granted
  await grant();
  const r = await list(keeper.idToken);
  assert.equal(r.body.role, 'keeper');
  assert.deepEqual(r.body.entries[0].names, { fullName: 'Ada Q. Writer', penName: 'A. Quill', email: reader.email });
  const views = (await logLines()).filter((l) => l.action === 'view_names');
  assert.equal(views.length, 1);
  assert.equal(views[0].by, keeper.uid);
  assert.equal(views[0].at, IN_WINDOW + 60_000);
  assert.ok(!JSON.stringify(views).includes(reader.email));
});

test('a reader sees nothing', async () => {
  assert.equal((await list(reader.idToken)).status, 403);
  assert.equal((await list(null)).status, 401);
});

test('the keeper can’t work the switch; a reader can’t download', async () => {
  await enter(reader);
  await grant();
  assert.equal((await admin(keeper.idToken, { action: 'set', mode: 'closed' })).status, 403);
  assert.equal((await download(reader.idToken, { entryNo: 'F2O-001', what: 'manuscript' })).status, 403);
});

test('test entries come back apart, marked as tests', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, { now: BEFORE_TEST_END });
  await enter(founder, goodFields(), BEFORE_TEST_END);
  const r = await list(founder.idToken);
  assert.deepEqual(r.body.entries, []);
  assert.equal(r.body.tests.length, 1);
  assert.equal(r.body.tests[0].entryNo, 'T-001');
  assert.equal(r.body.tests[0].test, true);
});

// ── eligibility ────────────────────────────────────────────────────────────────────────────
test('the 12 reasons, in the approved order; "other" needs a note; nonsense is refused', async () => {
  assert.deepEqual(INELIGIBLE_REASONS.map(([, w]) => w), [
    'Not a first novel', 'Already published, including self-published', 'The writer has an agent', 'Not complete',
    'Not adult fiction', 'Not written in English', 'Outside 40,000–100,000 words',
    'The writer’s name is in the manuscript or synopsis', 'Under 18', 'Not the writer’s own work',
    'A second entry from the same writer', 'Other, with a note',
  ]);
  const no = await enter(reader);
  assert.equal((await eligibility(founder.idToken, { entryNo: no, status: 'ineligible', reason: 'other' })).body.code, 'note_required');
  assert.equal((await eligibility(founder.idToken, { entryNo: no, status: 'ineligible', reason: 'too_long' })).body.code, 'reason');
  assert.equal((await eligibility(founder.idToken, { entryNo: no, status: 'maybe' })).body.code, 'status');
  assert.equal((await eligibility(founder.idToken, { entryNo: '../x', status: 'eligible' })).status, 400);
  assert.equal((await eligibility(reader.idToken, { entryNo: no, status: 'eligible' })).status, 403);
  assert.equal((await eligibility(founder.idToken, { entryNo: no, status: 'ineligible', reason: 'other', note: 'Duplicate of another entry' })).status, 200);
});

test('ineligible frees the place (F2); eligible again takes it back; the latch stays for a reopen by hand', async () => {
  const a = await enter(reader);
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 1 });
  await grant();
  const r = await eligibility(keeper.idToken, { entryNo: a, status: 'ineligible', reason: 'has_agent' });
  assert.equal(r.status, 200);
  assert.equal(r.body.eligibility.by, keeper.uid);
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 0 });
  assert.equal((await get(FTO_PATHS.entry(a))).state, 'ineligible');
  assert.equal((await get(FTO_PATHS.control)).latched, true, 'reopening stays by hand');
  // the same again changes nothing
  await eligibility(keeper.idToken, { entryNo: a, status: 'ineligible', reason: 'has_agent' });
  assert.equal((await get(FTO_PATHS.tally)).standing, 0);
  // back to eligible: the place is taken again
  await eligibility(founder.idToken, { entryNo: a, status: 'eligible' });
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 1 });
  assert.equal((await get(FTO_PATHS.entry(a))).state, 'standing');
  const actions = (await logLines()).map((l) => l.action);
  assert.ok(actions.includes('eligibility:ineligible') && actions.includes('eligibility:eligible'));
});

test('an ineligible entry can’t take a place back when 50 already stand', async () => {
  const a = await enter(reader);
  await eligibility(founder.idToken, { entryNo: a, status: 'ineligible', reason: 'under_18' });
  await put(`${FTO_PATHS.tally}/standing`, 50);
  const r = await eligibility(founder.idToken, { entryNo: a, status: 'pending' });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'full');
  assert.equal((await get(FTO_PATHS.tally)).standing, 50);
  assert.equal((await get(FTO_PATHS.entry(a))).eligibility.status, 'ineligible');
});

test('a test entry’s eligibility never touches the real tally', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, { now: BEFORE_TEST_END });
  const t = await enter(founder, goodFields(), BEFORE_TEST_END);
  assert.equal(t, 'T-001');
  assert.equal((await eligibility(founder.idToken, { entryNo: t, status: 'ineligible', reason: 'other', note: 'trial' })).status, 200);
  assert.equal(await get(FTO_PATHS.tally), null);
});

// ── downloads ──────────────────────────────────────────────────────────────────────────────
test('FTO-2.6 (rule 8.2): a REAL entry downloads for the names keeper only; founders get 403 and nothing is logged', async () => {
  const no = await enter(reader);
  for (const what of ['manuscript', 'synopsis']) {
    const r = await download(founder.idToken, { entryNo: no, what });
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'keeper_only');
    assert.equal(r.body.url, undefined);
  }
  assert.ok(!(await logLines()).some((l) => l.action.startsWith('download')));
  await grant();
  assert.equal((await download(keeper.idToken, { entryNo: no, what: 'manuscript' })).status, 200);
  assert.equal((await download(keeper.idToken, { entryNo: no, what: 'synopsis' })).status, 200);
  assert.deepEqual((await logLines()).filter((l) => l.action.startsWith('download')).map((l) => `${l.action} ${l.by === keeper.uid ? 'keeper' : '?'} ${l.target}`).sort(),
    [`download:manuscript keeper ${no}`, `download:synopsis keeper ${no}`]);
});

test('FTO-2.6: founders keep downloads of TEST entries, and so does the keeper', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, { now: BEFORE_TEST_END });
  await enter(founder, goodFields(), BEFORE_TEST_END);
  const f = await download(founder.idToken, { entryNo: 'T-001', what: 'manuscript' });
  assert.equal(f.status, 200);
  assert.equal(new URL(f.body.url).searchParams.get('response-content-disposition'), 'attachment; filename="T-001-manuscript.docx"');
  await grant();
  assert.equal((await download(keeper.idToken, { entryNo: 'T-001', what: 'synopsis' })).status, 200);
  assert.equal((await logLines()).filter((l) => l.action.startsWith('download')).length, 2);
});

test('the keeper downloads by a signed, 60-second URL that saves under the entry number, never the writer’s file name', async () => {
  const no = await enter(reader);
  await grant();
  const r = await download(keeper.idToken, { entryNo: no, what: 'manuscript' });
  assert.equal(r.status, 200);
  const u = new URL(r.body.url);
  assert.equal(u.hostname, 'storage.googleapis.com');
  assert.equal(u.pathname, `/calvary-scribblings-fifty-to-one-entries/entries/${no}/manuscript.docx`);
  assert.equal(u.searchParams.get('X-Goog-Expires'), '60');
  assert.equal(u.searchParams.get('response-content-disposition'), `attachment; filename="${no}-manuscript.docx"`);
  assert.match(u.searchParams.get('X-Goog-Signature'), /^[0-9a-f]{512}$/);
  assert.ok(!r.body.url.includes('a-test-writer'));
  const s = await download(keeper.idToken, { entryNo: no, what: 'synopsis' });
  assert.equal(new URL(s.body.url).searchParams.get('response-content-disposition'), `attachment; filename="${no}-synopsis.txt"`);
  assert.ok((await logLines()).some((l) => l.action === 'download:manuscript' && l.by === keeper.uid && l.target === no));
});

test('a manuscript replaced underneath is not handed out', async () => {
  const no = await enter(reader);
  await grant();
  await put(`${FTO_PATHS.entry(no)}/file/generation`, '1');
  assert.equal((await download(keeper.idToken, { entryNo: no, what: 'manuscript' })).body.code, 'changed');
});

test('the access log, for founders, carries uids’ tails and entry numbers, never an email', async () => {
  const no = await enter(reader);
  await grant();
  await list(keeper.idToken);
  await eligibility(keeper.idToken, { entryNo: no, status: 'eligible' });
  const r = await admin(founder.idToken, { action: 'accessLog' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.lines.map((l) => l.action).sort(), ['eligibility:eligible', 'grant', 'view_names']);
  const flat = JSON.stringify(r.body);
  assert.ok(!flat.includes('@'));
  assert.ok(!flat.includes(keeper.uid), 'tails only');
  assert.equal((await admin(keeper.idToken, { action: 'accessLog' })).status, 403);
});

test('nothing left for anywhere but the emulators', () => {
  assert.deepEqual(refused, []);
});
