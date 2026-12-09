// FTO-2.2 — /api/fifty-to-one/status and /api/fifty-to-one/admin, run for real against the Auth and
// database emulators (tests/fifty-to-one/harness.mjs). Project demo-calvary-fto; nothing reaches
// production, and the harness counts any attempt.
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleStatus } from '../../functions/api/fifty-to-one/status.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { putIfUnchanged, readPath, serviceToken } from '../../functions/api/fifty-to-one/_fto.js';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, request, refused, sent } from './harness.mjs';

let founder, reader;
before(async () => {
  install();
  await clearAccounts();
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  reader = await tokenFor();
});
beforeEach(() => wipe());
after(() => clearAccounts());

const status = async () => {
  const res = await handleStatus({ env: ENV, request: request('/api/fifty-to-one/status') });
  return { res, body: await res.json() };
};
const admin = async (body, token = founder.idToken) => {
  const res = await handleAdmin({ env: ENV, request: request('/api/fifty-to-one/admin', { method: 'POST', token, body }) }, { now: 1_800_000_000_000 });
  return { res, body: await res.json() };
};

// ── status ─────────────────────────────────────────────────────────────────────────────────
test('status, with nothing set: the clock decides, nothing is full, and nothing is cached', async () => {
  const { res, body } = await status();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(body, { control: 'auto', full: false, rules: false });
});

test('status says full at 50 standing entries, or while the latch holds, and never gives the count (F9)', async () => {
  await put(FTO_PATHS.tally, { issued: 52, standing: 50 });
  assert.deepEqual((await status()).body, { control: 'auto', full: true, rules: false });
  await put(FTO_PATHS.tally, { issued: 52, standing: 49 });
  assert.deepEqual((await status()).body, { control: 'auto', full: false, rules: false });
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  const { body } = await status();
  assert.deepEqual(body, { control: 'auto', full: true, rules: false });
  assert.deepEqual(Object.keys(body).sort(), ['control', 'full', 'rules']);
});

test('status reports the switch, and reads anything unknown as "auto", never "open"', async () => {
  await put(FTO_PATHS.control, { mode: 'closed' });
  assert.equal((await status()).body.control, 'closed');
  await put(FTO_PATHS.control, { mode: 'OPEN' });
  assert.equal((await status()).body.control, 'auto');
});

test('status answers 503 when it cannot read, and the button falls back to the clock', async () => {
  const res = await handleStatus({ env: { ...ENV, FIREBASE_PRIVATE_KEY: '' }, request: request('/api/fifty-to-one/status') });
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

// ── admin ──────────────────────────────────────────────────────────────────────────────────
test('admin: signed out is 401, a reader is 403, and nothing is written', async () => {
  assert.equal((await admin({ action: 'set', mode: 'open' }, null)).res.status, 401);
  assert.equal((await admin({ action: 'set', mode: 'open' }, 'not-a-token')).res.status, 401);
  assert.equal((await admin({ action: 'set', mode: 'open' }, reader.idToken)).res.status, 403);
  assert.equal(await get(FTO_PATHS.control), null);
});

test('admin: a founder reads the count, and sets the switch', async () => {
  await put(FTO_PATHS.tally, { issued: 7, standing: 6 });
  const r = await admin({ action: 'read' });
  assert.equal(r.res.status, 200);
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  const { house, ...rest } = r.body;   // FTO-2.5: `house` (the winner, the deletion, the bucket check): tests/fifty-to-one/house.emulator.test.mjs
  assert.ok(house && house.dates);
  assert.deepEqual(rest, { state: 'closed', rulesPublished: false, testMode: false, mode: 'auto', latched: false, standing: 6, issued: 7, cap: 50, full: false, keeper: null });  // 1.8e12 ms is 2027-01-15: after the window
  assert.equal((await admin({ action: 'set', mode: 'closed' })).res.status, 200);
  const stored = await get(FTO_PATHS.control);
  assert.equal(stored.mode, 'closed');
  assert.equal(stored.changedBy, FOUNDER_UIDS[0]);
  assert.equal((await status()).body.control, 'closed');
});

test('admin: an unknown action or mode is refused', async () => {
  assert.equal((await admin({ action: 'set', mode: 'wide-open' })).res.status, 400);
  assert.equal((await admin({ action: 'delete' })).res.status, 400);
});

test('admin: setting the switch keeps the latch (the cap and the latch are above "open")', async () => {
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  await admin({ action: 'set', mode: 'open' });
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  assert.deepEqual((await status()).body, { control: 'open', full: true, rules: false });
});

test('admin: reopen clears the latch only when a place is free', async () => {
  assert.equal((await admin({ action: 'reopen' })).res.status, 409);            // nothing latched
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  assert.equal((await admin({ action: 'reopen' })).res.status, 409);            // 50 still stand
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  const r = await admin({ action: 'reopen' });
  assert.equal(r.res.status, 200);
  assert.equal(r.body.latched, false);
  assert.equal((await get(FTO_PATHS.control)).latched, false);
  assert.deepEqual((await status()).body, { control: 'auto', full: false, rules: false });
});

test('a change made in between is never overwritten (compare-and-swap)', async () => {
  await put(FTO_PATHS.control, { mode: 'auto', latched: false });
  const token = await serviceToken(ENV);
  const { etag } = await readPath(ENV, token, FTO_PATHS.control, { etag: true });
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });                // the entry Function, meanwhile
  assert.equal(await putIfUnchanged(ENV, token, FTO_PATHS.control, { mode: 'open', latched: false }, etag), false);
  assert.equal((await get(FTO_PATHS.control)).latched, true);
});

test('nothing left for anywhere but the emulators, and no email was sent', () => {
  assert.deepEqual(refused, []);
  assert.equal(sent.length, 0);
});
