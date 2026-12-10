// FTO-2.3 — POST /api/fifty-to-one/enter, run for real against the Auth, database and Storage
// emulators (tests/fifty-to-one/harness.mjs), project demo-calvary-fto. Resend is stubbed; nothing
// reaches production, and the harness counts any attempt.
//
//   npm run test:fto:emulator
//
// The entry Function is given `rulesVersion` where a test needs real entries open. FTO-2.7: the shipped
// RULES_VERSION is set (the rules are published), and a test below proves real entries then open by
// the clock alone at 00:00 on 5 January; with no version, every real entry stays closed.

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter, STALE_CLAIM_MS } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleMe } from '../../functions/api/fifty-to-one/me.js';
import { FTO_PATHS, RULES_VERSION, ENTRY_BODY_TYPE } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS, CLOSES_MS } from '../../app/lib/fiftyToOne.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, sent, faults, listObjects, readObject, wipeObjects } from './harness.mjs';
import { docx, pdf, DOCX, PDF, REFUSED, goodFields } from './fixtures.mjs';
import { entryBlob } from './entry-request.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const RULES = '2026-12-20';

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => { await wipe(); await wipeObjects(); faults.copy = false; faults.upload = false; faults.resend = null; });
after(() => clearAccounts());

function entryRequest(token, { fields = goodFields(), bytes = docx(), name = 'the-long-road.docx', type = DOCX, headers = {} } = {}) {
  const form = entryBlob(fields, bytes || null, name, type);
  return new Request('https://calvaryscribblings.test/api/fifty-to-one/enter', {
    method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: form,
  });
}
async function enter(token, opts = {}, { now = IN_WINDOW, rulesVersion = RULES } = {}) {
  const res = await handleEnter({ env: ENV, request: entryRequest(token, opts) }, { now, rulesVersion });
  return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
}
const nothingKept = async () => assert.deepEqual(await listObjects(''), []);

// ── who may enter ──────────────────────────────────────────────────────────────────────────
test('signed out is refused, and so is an unconfirmed email', async () => {
  assert.equal((await enter(null)).status, 401);
  const unverified = await tokenFor({ verified: false });
  const r = await enter(unverified.idToken);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'email_unverified');
  await nothingKept();
});

test('while RULES_VERSION is null, no real entry is accepted, in the window or not, switch or not', async () => {
  const w = await tokenFor();
  assert.equal((await enter(w.idToken, {}, { rulesVersion: null })).body.code, 'closed');
  await put(FTO_PATHS.control, { mode: 'open' });
  assert.equal((await enter(w.idToken, {}, { rulesVersion: null })).body.code, 'closed');
  assert.equal(await get(FTO_PATHS.tally), null);
  await nothingKept();
});

test('FTO-2.7: with the shipped RULES_VERSION, real entries open by the clock at 00:00 on 5 January, and store it', async () => {
  const shipped = (t, now) => handleEnter({ env: ENV, request: entryRequest(t) }, { now }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.match(RULES_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  const a = await tokenFor(), b = await tokenFor();
  assert.equal((await shipped(a.idToken, OPENS_MS - 1)).body.code, 'closed');
  const r = await shipped(a.idToken, OPENS_MS);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.entryNo, 'F2O-001');
  assert.equal((await get(FTO_PATHS.entry('F2O-001'))).rulesVersion, RULES_VERSION);
  assert.equal((await shipped(b.idToken, CLOSES_MS)).body.code, 'closed');
});

// ── an entry ───────────────────────────────────────────────────────────────────────────────
test('an entry: its number, its writing in the bucket, the person kept apart', async () => {
  const w = await tokenFor();
  const bytes = docx();
  const r = await enter(w.idToken, { bytes });
  assert.equal(r.status, 200);
  assert.equal(r.cache, 'no-store');
  assert.deepEqual(r.body, { entryNo: 'F2O-001', title: 'The Long Road', receivedAt: IN_WINDOW, test: false, mailSent: true });

  const rec = await get(FTO_PATHS.entry('F2O-001'));
  assert.equal(rec.title, 'The Long Road');
  assert.equal(rec.wordCount, 72000);
  assert.equal(rec.state, 'standing');
  assert.deepEqual(rec.eligibility, { status: 'pending' });
  assert.equal(rec.file.object, 'entries/F2O-001/manuscript.docx');
  assert.equal(rec.file.type, DOCX);
  assert.equal(rec.synopsis.object, 'entries/F2O-001/synopsis.txt');
  assert.equal(rec.rulesVersion, RULES);
  // the anonymous record carries no person, and no file name (it often holds one)
  const flat = JSON.stringify(rec);
  for (const s of [w.uid, 'A. Test Writer', 'the-long-road', '@']) assert.ok(!flat.includes(s), s);

  const who = await get(FTO_PATHS.identity('F2O-001'));
  assert.equal(who.uid, w.uid);
  assert.equal(who.fullName, 'A. Test Writer');
  assert.match(who.email, /@example\.test$/);
  assert.equal(who.fileName, 'the-long-road.docx');

  assert.deepEqual(await get(FTO_PATHS.claim(w.uid)), { state: 'entered', at: IN_WINDOW, entryNo: 'F2O-001' });
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 1 });
  assert.deepEqual(await listObjects(''), ['entries/F2O-001/manuscript.docx', 'entries/F2O-001/synopsis.txt']);
  assert.deepEqual(Buffer.from(await readObject('entries/F2O-001/manuscript.docx')), Buffer.from(bytes));
  assert.equal(new TextDecoder().decode(await readObject('entries/F2O-001/synopsis.txt')), 'A woman walks home and finds the house gone.');
});

test('one entry per account: the second is refused, and its file is not kept', async () => {
  const w = await tokenFor();
  assert.equal((await enter(w.idToken)).status, 200);
  const r = await enter(w.idToken, { bytes: pdf(), name: 'again.pdf', type: PDF });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'already_entered');
  assert.deepEqual(await listObjects('staging/'), []);
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 1 });
});

test('a claim left pending by a request that died is taken over after 15 minutes, not before', async () => {
  const w = await tokenFor();
  await put(FTO_PATHS.claim(w.uid), { state: 'pending', at: IN_WINDOW - 60_000 });
  assert.equal((await enter(w.idToken)).body.code, 'busy');
  await put(FTO_PATHS.claim(w.uid), { state: 'pending', at: IN_WINDOW - STALE_CLAIM_MS - 1 });
  assert.equal((await enter(w.idToken)).body.entryNo, 'F2O-001');
});

// ── what is refused before anything is written ─────────────────────────────────────────────
test('fields are checked on the server, and nothing is written when one is wrong', async () => {
  const w = await tokenFor();
  const r = await enter(w.idToken, { fields: goodFields({ fullName: '', wordCount: 39000, consents: {} }) });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'fields');
  assert.equal(r.body.errors.fullName, 'required');
  assert.equal(r.body.errors.wordCount, 'too_short');
  assert.ok(Array.isArray(r.body.errors.consents));
  const none = await enter(w.idToken, { bytes: null });
  assert.equal(none.body.errors.manuscript, 'required');
  assert.equal(await get(FTO_PATHS.claim(w.uid)), null);
  await nothingKept();
});

test('every kind of manuscript the check refuses is refused here, and never kept', async () => {
  const w = await tokenFor();
  for (const [reason, [bytes, name, type]] of Object.entries(REFUSED)) {
    const r = await enter(w.idToken, { bytes, name, type });
    assert.equal(r.status, 400, reason);
    assert.equal(r.body.code, 'manuscript', reason);
    assert.equal(r.body.reason, reason, reason);
  }
  assert.equal(await get(FTO_PATHS.claim(w.uid)), null);
  await nothingKept();
});

test('over 10 MB is refused: by its size, and before it is read when the request says so', async () => {
  const w = await tokenFor();
  const big = new Uint8Array(10 * 1024 * 1024 + 1); big.set(Buffer.from('%PDF-1.7\n'));
  assert.equal((await enter(w.idToken, { bytes: big, name: 'big.pdf', type: PDF })).body.reason, 'too_large');
  const declared = await enter(w.idToken, { headers: { 'content-length': String(11 * 1024 * 1024) } });
  assert.equal(declared.status, 413);
  await nothingKept();
});

test('FTO-3.4: the body — the old multipart form, a body longer than it says, no line of fields, no file: refused, nothing kept', async () => {
  const w = await tokenFor();
  const call = async (init) => { const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', duplex: 'half', ...init, headers: { authorization: `Bearer ${w.idToken}`, ...(init.headers || {}) } }) }, { now: IN_WINDOW }); return { status: res.status, body: await res.json() }; };
  const form = new FormData();
  form.set('entry', JSON.stringify(goodFields()));
  form.set('manuscript', new File([docx()], 'novel.docx', { type: DOCX }));
  assert.deepEqual(await call({ body: form }), { status: 400, body: { code: 'bad_request' } }, 'multipart is no longer the format');
  const full = new Uint8Array(await entryBlob(goodFields(), docx(), 'novel.docx', DOCX).arrayBuffer());
  const longer = await call({ body: full, headers: { 'content-type': ENTRY_BODY_TYPE, 'content-length': String(full.length - 10) } });
  assert.equal(longer.status, 413, 'more bytes than it declared');
  assert.equal((await call({ body: new TextEncoder().encode(JSON.stringify({ entry: goodFields() })), headers: { 'content-type': ENTRY_BODY_TYPE } })).body.code, 'bad_request', 'no newline after the fields');
  assert.equal((await call({ body: new TextEncoder().encode('not json\n'), headers: { 'content-type': ENTRY_BODY_TYPE } })).body.code, 'bad_request');
  const noFile = await call({ body: entryBlob(goodFields(), null) });
  assert.deepEqual([noFile.status, noFile.body.errors?.manuscript], [400, 'required']);
  // and with the length it declares, exactly, it is entered
  const ok = await call({ body: full, headers: { 'content-type': ENTRY_BODY_TYPE, 'content-length': String(full.length) } });
  assert.equal(ok.status, 200);
  assert.equal((await get(FTO_PATHS.entry(ok.body.entryNo))).file.size, docx().length);
});

// ── the window, the switch, the cap and the latch ───────────────────────────────────────────
test('closed before 00:00 on 5 January and from 00:00 on 12 January; the switch closes too', async () => {
  const w = await tokenFor();
  assert.equal((await enter(w.idToken, {}, { now: OPENS_MS - 1 })).body.code, 'closed');
  assert.equal((await enter(w.idToken, {}, { now: CLOSES_MS })).body.code, 'closed');
  await put(FTO_PATHS.control, { mode: 'closed' });
  assert.equal((await enter(w.idToken)).body.code, 'closed');
  // FTO-2.6 (rule 5.3): a stored 'open' reads as 'auto'. It no longer lifts the clock at either end.
  await put(FTO_PATHS.control, { mode: 'open' });
  assert.equal((await enter(w.idToken, {}, { now: CLOSES_MS + 1 })).body.code, 'closed');
  assert.equal((await enter(w.idToken, {}, { now: OPENS_MS - 1 })).body.code, 'closed');
  assert.deepEqual(await listObjects(''), []);
});

test('FTO-2.6: the window by the Function’s own clock — 00:00 on 5 January, 23:59:59 on 11 January, 00:00 on 12 January', async () => {
  const a = await tokenFor(), b = await tokenFor(), c = await tokenFor();
  assert.equal((await enter(a.idToken, {}, { now: OPENS_MS })).body.entryNo, 'F2O-001');
  assert.equal((await enter(b.idToken, {}, { now: CLOSES_MS - 1 })).body.entryNo, 'F2O-002');
  const late = await enter(c.idToken, {}, { now: CLOSES_MS });
  assert.equal(late.status, 409);
  assert.equal(late.body.code, 'closed');
  // after the window, "closed" whatever the count: a free place and no latch don't reopen it
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  await put(FTO_PATHS.control, { mode: 'auto', latched: false, reopenedAt: CLOSES_MS - 60_000 });
  assert.equal((await enter(c.idToken, {}, { now: CLOSES_MS + 60_000 })).body.code, 'closed');
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  assert.equal((await enter(c.idToken, {}, { now: CLOSES_MS + 60_000 })).body.code, 'closed', 'closed, not full, after the window');
});

test('full at 50 standing; the latch holds after a place frees up', async () => {
  const w = await tokenFor();
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  assert.equal((await enter(w.idToken)).body.code, 'full');
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  assert.equal((await enter(w.idToken)).body.code, 'full');
  await put(FTO_PATHS.control, { mode: 'open', latched: true });   // a stored 'open' is 'auto'
  assert.equal((await enter(w.idToken)).body.code, 'full');
  assert.deepEqual(await listObjects(''), []);
});

test('two entries at 49: one becomes the 50th and sets the latch, the other is told the last place went', async () => {
  await put(FTO_PATHS.tally, { issued: 49, standing: 49 });
  const [a, b] = await Promise.all([tokenFor(), tokenFor()]);
  const rs = await Promise.all([enter(a.idToken), enter(b.idToken)]);
  const won = rs.filter((r) => r.status === 200);
  const lost = rs.filter((r) => r.status !== 200);
  assert.equal(won.length, 1);
  assert.equal(won[0].body.entryNo, 'F2O-050');
  assert.equal(lost[0].body.code, 'full');
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 50, standing: 50 });
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  assert.deepEqual(await listObjects('staging/'), []);
});

test('60 writers at once from nothing: exactly 50 stand, numbers 001 to 050 once each, 10 told the last place went, no file left behind', async () => {
  const writers = [];
  for (let i = 0; i < 60; i++) writers.push(await tokenFor());
  const rs = await Promise.all(writers.map((w) => enter(w.idToken)));
  const ok = rs.filter((r) => r.status === 200);
  assert.equal(ok.length, 50);
  assert.deepEqual(ok.map((r) => r.body.entryNo).sort(), Array.from({ length: 50 }, (_, i) => `F2O-${String(i + 1).padStart(3, '0')}`));
  for (const r of rs.filter((x) => x.status !== 200)) assert.equal(r.body.code, 'full');
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 50, standing: 50 });
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  assert.deepEqual(await listObjects('staging/'), []);
  assert.equal((await listObjects('entries/')).length, 100);
});

test('when placing the file fails after the number is reserved: the number is voided, the place returned, nothing kept', async () => {
  const w = await tokenFor();
  faults.copy = true;
  const r = await enter(w.idToken);
  assert.equal(r.status, 502);
  assert.equal(r.body.code, 'failed');
  assert.deepEqual(await get(FTO_PATHS.entry('F2O-001')), { state: 'void', at: IN_WINDOW });
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 1, standing: 0 });
  assert.equal(await get(FTO_PATHS.claim(w.uid)), null);
  await nothingKept();
  // and the writer can send again, with the next number (F3: a void number is never reused)
  faults.copy = false;
  assert.equal((await enter(w.idToken)).body.entryNo, 'F2O-002');
});

test('when staging the file fails, nothing is reserved and nothing kept', async () => {
  const w = await tokenFor();
  faults.upload = true;
  assert.equal((await enter(w.idToken)).body.code, 'failed');
  assert.equal(await get(FTO_PATHS.tally), null);
  assert.equal(await get(FTO_PATHS.claim(w.uid)), null);
  await nothingKept();
});

// ── test mode (F10) ─────────────────────────────────────────────────────────────────────────
const admin = async (token, body) => (await handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })).json();
const me = async (token) => (await handleMe({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/me', { method: 'POST', headers: { authorization: `Bearer ${token}` } }) })).json();

test('a founder with test mode on enters a TEST entry: T- numbers, own paths, never the real tally, open whatever the rules or the clock say', async () => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  // without the flag a founder is a writer like any other
  assert.equal((await enter(f.idToken, {}, { now: OPENS_MS - 86_400_000, rulesVersion: null })).body.code, 'closed');
  assert.equal((await admin(f.idToken, { action: 'testMode', on: true })).testMode, true);
  assert.equal((await me(f.idToken)).test, true);

  const r = await enter(f.idToken, {}, { now: OPENS_MS - 86_400_000, rulesVersion: null });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { entryNo: 'T-001', title: 'The Long Road', receivedAt: OPENS_MS - 86_400_000, test: true, mailSent: true });
  assert.equal(await get(FTO_PATHS.tally), null);
  assert.equal(await get(FTO_PATHS.entry('T-001')), null);
  assert.equal((await get(FTO_PATHS.testEntry('T-001'))).rulesVersion, 'unpublished');
  assert.deepEqual(await listObjects(''), ['test/T-001/manuscript.docx', 'test/T-001/synopsis.txt']);
  assert.deepEqual((await me(f.idToken)).entered, { entryNo: 'T-001', title: 'The Long Road', receivedAt: OPENS_MS - 86_400_000 });

  // FTO-2.5: test mode ends when entries open, so the trial happens before 5 January
  assert.equal((await enter(f.idToken, {}, { now: OPENS_MS - 86_400_000, rulesVersion: null })).body.code, 'already_entered');
  await admin(f.idToken, { action: 'clearMyTest' });
  assert.equal((await me(f.idToken)).entered, null);
  assert.equal((await enter(f.idToken, {}, { now: OPENS_MS - 86_400_000, rulesVersion: null })).body.entryNo, 'T-002');

  // the flag off: back to an ordinary account, and the test entries stay where they are
  await admin(f.idToken, { action: 'testMode', on: false });
  assert.equal((await me(f.idToken)).test, false);
  assert.equal((await enter(f.idToken, {}, { rulesVersion: null })).body.code, 'closed');
});

test('a reader cannot turn test mode on, and a request cannot ask for it', async () => {
  const w = await tokenFor();
  const res = await handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'testMode', on: true }) }) });
  assert.equal(res.status, 403);
  const r = await enter(w.idToken, { fields: { ...goodFields(), test: true } }, { rulesVersion: null });
  assert.equal(r.body.code, 'closed');
  assert.equal(await get(FTO_PATHS.testFounder(w.uid)), null);
});

test('me: who is asking, whether their email is confirmed, and their entry', async () => {
  const w = await tokenFor();
  assert.deepEqual(await me(w.idToken), { email: (await me(w.idToken)).email, verified: true, test: false, entered: null });
  await enter(w.idToken);
  assert.equal((await me(w.idToken)).entered.entryNo, 'F2O-001');
  const u = await tokenFor({ verified: false });
  assert.equal((await me(u.idToken)).verified, false);
});

test('nothing left for anywhere but the emulators', () => {
  assert.deepEqual(refused, []);
});
