// FTO-2.6 — Withdraw (rules 4.4 and 11.3), run FOR REAL against the Auth, database and Storage
// emulators (demo-calvary-fto), the clock injected. Nothing reaches production.
//
//   · a match (ignoring case): the files, identity, claim and mail ledger go at once, a void marker
//     stays, a standing entry frees its place ONCE, the latch is untouched
//   · a mismatch changes nothing and says so; the stored address is never returned
//   · a test entry; from 8 April 2027 it is refused; logged either way, with no address
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleWithdraw, MISMATCH } from '../../functions/api/fifty-to-one/withdraw.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { FTO_PATHS, KEEPER_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { HOUSE_PATHS, WINNER_ANNOUNCED_MS } from '../../app/lib/fiftyToOneHousekeeping.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, listObjects } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const BEFORE_TEST_END = OPENS_MS - 86_400_000;
let founder, keeper, writer, other;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  keeper = await tokenFor();
  writer = await tokenFor();
  other = await tokenFor();
});
after(() => clearAccounts());

const call = (handler, path) => async (token, body = {}, now = IN_WINDOW + 60_000) => {
  const res = await handler({ env: ENV, request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
  return { status: res.status, body: await res.json() };
};
const admin = call(handleAdmin, 'admin');
const withdraw = call(handleWithdraw, 'withdraw');
const eligibility = call(handleEligibility, 'eligibility');
async function enter(w, now = IN_WINDOW) {
  const form = new FormData();
  form.set('entry', JSON.stringify(goodFields()));
  form.set('manuscript', new File([docx()], 'novel.docx', { type: DOCX }));
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now, rulesVersion: '2026-12-20' });
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  return j.entryNo;
}
const grant = () => admin(founder.idToken, { action: 'grantKeeper', email: keeper.email });
const logLines = async () => Object.values((await get(KEEPER_PATHS.log)) || {});
const standing = async () => (await get(FTO_PATHS.tally))?.standing;

test('a match, by the names keeper, ignoring case: everything goes at once, a void marker stays, the place frees once', async () => {
  await grant();
  const no = await enter(writer);
  await enter(other);
  await put(`${FTO_PATHS.control}/latched`, true);
  assert.equal(await standing(), 2);
  assert.equal((await listObjects(`entries/${no}/`)).length, 2);

  const r = await withdraw(keeper.idToken, { entryNo: no, email: `  ${writer.email.toUpperCase()} ` });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { entryNo: no, withdrawn: true, placeReturned: true });
  assert.equal(JSON.stringify(r.body).includes('@'), false, 'no address comes back');

  assert.deepEqual(await listObjects(`entries/${no}/`), []);
  assert.equal(await get(FTO_PATHS.identity(no)), null);
  assert.equal(await get(FTO_PATHS.claim(writer.uid)), null);
  assert.equal(await get(FTO_PATHS.mail(no)), null);
  const marker = await get(FTO_PATHS.entry(no));
  assert.equal(marker.state, 'void');
  assert.equal(marker.why, 'withdrawn');
  assert.equal(marker.place, 'returned');
  assert.equal(marker.title, undefined);
  assert.equal(await standing(), 1);
  assert.equal((await get(FTO_PATHS.control)).latched, true, 'the latch is untouched');
  // the other entry is untouched
  assert.equal((await listObjects('entries/')).length, 2);

  // pressing again: there is no such entry, and the place is not freed twice
  assert.equal((await withdraw(keeper.idToken, { entryNo: no, email: writer.email })).status, 404);
  assert.equal(await standing(), 1);
  const lines = await logLines();
  assert.ok(lines.some((l) => l.action === 'withdrawn' && l.by === keeper.uid && l.target === no));
  assert.equal(JSON.stringify(lines).includes('@'), false, 'no address in the log');
});

test('a founder can withdraw too; an ineligible entry frees no second place', async () => {
  await grant();
  const no = await enter(writer);
  assert.equal((await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: INELIGIBLE() })).status, 200);
  assert.equal(await standing(), 0);
  const r = await withdraw(founder.idToken, { entryNo: no, email: writer.email });
  assert.equal(r.status, 200);
  assert.equal(r.body.placeReturned, false);
  assert.equal(await standing(), 0);
  assert.equal((await get(FTO_PATHS.entry(no))).place, undefined);
});
const INELIGIBLE = () => 'already_published';

test('a mismatch changes nothing, says “That isn’t the address this entry came from.”, and is logged with no address', async () => {
  await grant();
  const no = await enter(writer);
  const before = { entry: await get(FTO_PATHS.entry(no)), identity: await get(FTO_PATHS.identity(no)), claim: await get(FTO_PATHS.claim(writer.uid)), tally: await get(FTO_PATHS.tally), files: await listObjects(`entries/${no}/`) };
  const r = await withdraw(keeper.idToken, { entryNo: no, email: other.email });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'mismatch');
  assert.equal(r.body.error, MISMATCH);
  assert.equal(MISMATCH, 'That isn’t the address this entry came from.');
  assert.equal(JSON.stringify(r.body).includes(writer.email), false, 'the stored address is never returned');
  assert.deepEqual({ entry: await get(FTO_PATHS.entry(no)), identity: await get(FTO_PATHS.identity(no)), claim: await get(FTO_PATHS.claim(writer.uid)), tally: await get(FTO_PATHS.tally), files: await listObjects(`entries/${no}/`) }, before);
  const lines = await logLines();
  assert.ok(lines.some((l) => l.action === 'withdraw:mismatch' && l.by === keeper.uid && l.target === no));
  assert.equal(JSON.stringify(lines).includes('@'), false);
});

test('a test entry: withdrawn the same way, never touching the real tally', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, BEFORE_TEST_END);
  await enter(founder, BEFORE_TEST_END);
  await put(FTO_PATHS.tally, { issued: 3, standing: 3 });
  assert.equal((await listObjects('test/T-001/')).length, 2);
  const r = await withdraw(founder.idToken, { entryNo: 'T-001', email: founder.email }, BEFORE_TEST_END);
  assert.equal(r.status, 200);
  assert.deepEqual(await listObjects('test/T-001/'), []);
  assert.equal(await get(FTO_PATHS.testIdentity('T-001')), null);
  assert.equal(await get(FTO_PATHS.testClaim(founder.uid)), null);
  assert.equal((await get(FTO_PATHS.testEntry('T-001'))).state, 'void');
  assert.deepEqual(await get(FTO_PATHS.tally), { issued: 3, standing: 3 });
});

test('until 8 April 2027 only: from 00:00 London it is refused and nothing changes; before then the winner is cleared', async () => {
  await grant();
  const no = await enter(writer);
  await put(HOUSE_PATHS.winner, { entryNo: no, at: 1 });
  const late = await withdraw(keeper.idToken, { entryNo: no, email: writer.email }, WINNER_ANNOUNCED_MS);
  assert.equal(late.status, 409);
  assert.equal(late.body.code, 'closed');
  assert.equal((await listObjects(`entries/${no}/`)).length, 2);
  assert.equal((await get(FTO_PATHS.entry(no))).state, 'standing');
  const r = await withdraw(keeper.idToken, { entryNo: no, email: writer.email }, WINNER_ANNOUNCED_MS - 1);
  assert.equal(r.status, 200);
  assert.equal(await get(HOUSE_PATHS.winner), null);
  assert.ok((await logLines()).some((l) => l.action === 'winner:cleared' && l.target === no));
});

test('a withdrawal that stopped part way is finished by the next press, freeing the place once', async () => {
  await grant();
  const no = await enter(writer);
  // as if the call died after the void marker, before the place was given back
  await put(FTO_PATHS.entry(no), { state: 'void', at: 1, why: 'withdrawn', place: 'owed' });
  await put(FTO_PATHS.identity(no), null);
  const r = await withdraw(keeper.idToken, { entryNo: no, email: 'anything@example.com' });
  assert.equal(r.status, 200);
  assert.equal(await standing(), 0);
  assert.equal((await get(FTO_PATHS.entry(no))).place, 'returned');
  assert.equal(await get(FTO_PATHS.claim(writer.uid)), null);
  assert.equal((await withdraw(keeper.idToken, { entryNo: no, email: 'anything@example.com' })).status, 404);
  assert.equal(await standing(), 0);
});

test('only the team: signed out 401, a reader 403; a bad number or address 400; the list says until when', async () => {
  const no = await enter(writer);
  assert.equal((await withdraw(null, { entryNo: no, email: writer.email })).status, 401);
  assert.equal((await withdraw(other.idToken, { entryNo: no, email: writer.email })).status, 403);
  assert.equal((await withdraw(founder.idToken, { entryNo: '../claims', email: writer.email })).status, 400);
  assert.equal((await withdraw(founder.idToken, { entryNo: no, email: 'not an address' })).status, 400);
  assert.equal((await withdraw(founder.idToken, { entryNo: 'F2O-099', email: writer.email })).status, 404);
  assert.equal((await get(FTO_PATHS.entry(no))).state, 'standing');
});

test('nothing left for anywhere but the emulators', () => {
  assert.deepEqual(refused, []);
});
