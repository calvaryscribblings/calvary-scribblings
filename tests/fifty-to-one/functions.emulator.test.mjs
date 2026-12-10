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
import { OPENS_MS, CLOSES_MS } from '../../app/lib/fiftyToOne.js';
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

const status = async (opts) => {
  const res = await handleStatus({ env: ENV, request: request('/api/fifty-to-one/status') }, opts);
  return { res, body: await res.json() };
};
const admin = async (body, token = founder.idToken, now = 1_800_000_000_000) => {
  const res = await handleAdmin({ env: ENV, request: request('/api/fifty-to-one/admin', { method: 'POST', token, body }) }, { now });
  return { res, body: await res.json() };
};
const IN_WINDOW = OPENS_MS + 3_600_000;

// ── status ─────────────────────────────────────────────────────────────────────────────────
test('status, with nothing set: the clock decides, nothing is full, and nothing is cached', async () => {
  const { res, body } = await status();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(body, { control: 'auto', full: false, rules: true, reopened: false });
});

test('FTO-2.7: with RULES_VERSION set, the status says the rules are published, and entries read open in the window', async () => {
  assert.equal((await status()).body.rules, true);
  await put(FTO_PATHS.control, { mode: 'auto', latched: false, reopenedAt: IN_WINDOW });
  assert.equal((await status({ now: IN_WINDOW })).body.reopened, true, 'open, by the shipped rules version alone');
  assert.equal((await status({ now: OPENS_MS - 1 })).body.reopened, false);
});

test('status says full at 50 standing entries, or while the latch holds, and never gives the count (F9)', async () => {
  await put(FTO_PATHS.tally, { issued: 52, standing: 50 });
  assert.deepEqual((await status()).body, { control: 'auto', full: true, rules: true, reopened: false });
  await put(FTO_PATHS.tally, { issued: 52, standing: 49 });
  assert.deepEqual((await status()).body, { control: 'auto', full: false, rules: true, reopened: false });
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  const { body } = await status();
  assert.deepEqual(body, { control: 'auto', full: true, rules: true, reopened: false });
  assert.deepEqual(Object.keys(body).sort(), ['control', 'full', 'reopened', 'rules']);
});

test('status reports the switch, and reads anything unknown as "auto", never "open"', async () => {
  await put(FTO_PATHS.control, { mode: 'closed' });
  assert.equal((await status()).body.control, 'closed');
  await put(FTO_PATHS.control, { mode: 'OPEN' });
  assert.equal((await status()).body.control, 'auto');
  // FTO-2.6 (rule 5.3): 'open' is gone from the switch; a stored 'open' reads as 'auto'
  await put(FTO_PATHS.control, { mode: 'open' });
  assert.equal((await status()).body.control, 'auto');
  assert.equal((await status({ now: CLOSES_MS + 60_000, rulesPublished: true })).body.control, 'auto');
});

test('FTO-2.6: status says "reopened" only while entries are open after a reopen, a yes or no, never a count', async () => {
  const at = (now) => status({ now, rulesPublished: true }).then((r) => r.body.reopened);
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  await put(FTO_PATHS.control, { mode: 'auto', latched: false });
  assert.equal(await at(IN_WINDOW), false, 'open, but never reopened');
  await put(FTO_PATHS.control, { mode: 'auto', latched: false, reopenedAt: IN_WINDOW });
  assert.equal(await at(IN_WINDOW), true, 'open after a reopen');
  assert.equal(typeof (await status({ now: IN_WINDOW, rulesPublished: true })).body.reopened, 'boolean');
  assert.equal(await at(CLOSES_MS), false, 'the window has closed');
  assert.equal((await status({ now: IN_WINDOW, rulesPublished: false })).body.reopened, false, 'the rules unpublished');
  await put(FTO_PATHS.control, { mode: 'closed', latched: false, reopenedAt: IN_WINDOW });
  assert.equal(await at(IN_WINDOW), false, 'closed by the switch');
  await put(FTO_PATHS.control, { mode: 'auto', latched: true, reopenedAt: IN_WINDOW });
  assert.equal(await at(IN_WINDOW), false, 'latched again by the 50th entry');
  await put(FTO_PATHS.control, { mode: 'auto', latched: false, reopenedAt: IN_WINDOW });
  await put(FTO_PATHS.tally, { issued: 51, standing: 50 });
  assert.equal(await at(IN_WINDOW), false, 'full');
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
  assert.deepEqual(rest, { state: 'closed', rulesPublished: true, testMode: false, inWindow: false, mode: 'auto', latched: false, standing: 6, issued: 7, cap: 50, full: false, keeper: null });  // 1.8e12 ms is 2027-01-15: after the window
  assert.equal((await admin({ action: 'set', mode: 'closed' })).res.status, 200);
  const stored = await get(FTO_PATHS.control);
  assert.equal(stored.mode, 'closed');
  assert.equal(stored.changedBy, FOUNDER_UIDS[0]);
  assert.equal((await status()).body.control, 'closed');
});

test('admin: an unknown action or mode is refused; FTO-2.6: "open" is no longer a mode', async () => {
  assert.equal((await admin({ action: 'set', mode: 'wide-open' })).res.status, 400);
  assert.equal((await admin({ action: 'set', mode: 'open' })).res.status, 400);
  assert.equal(await get(FTO_PATHS.control), null);
  assert.equal((await admin({ action: 'delete' })).res.status, 400);
});

test('admin: setting the switch keeps the latch', async () => {
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  await admin({ action: 'set', mode: 'closed' });
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  await admin({ action: 'set', mode: 'auto' });
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  assert.deepEqual((await status()).body, { control: 'auto', full: true, rules: true, reopened: false });
});

test('admin: reopen clears the latch only when a place is free, and FTO-2.6: only within the window', async () => {
  const reopen = (now = IN_WINDOW) => admin({ action: 'reopen' }, founder.idToken, now);
  assert.equal((await reopen()).res.status, 409);            // nothing latched
  await put(FTO_PATHS.control, { mode: 'auto', latched: true });
  await put(FTO_PATHS.tally, { issued: 50, standing: 50 });
  assert.equal((await reopen()).res.status, 409);            // 50 still stand
  assert.equal((await get(FTO_PATHS.control)).latched, true);
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  // rule 5.3: entries never reopen after 23:59 on 11 January, nor before they opened
  for (const now of [OPENS_MS - 1, CLOSES_MS, CLOSES_MS + 86_400_000]) {
    const out = await reopen(now);
    assert.equal(out.res.status, 409, new Date(now).toISOString());
    assert.equal(out.body.code, 'outside_window');
    assert.equal((await get(FTO_PATHS.control)).latched, true);
  }
  const r = await reopen(CLOSES_MS - 1);
  assert.equal(r.res.status, 200);
  assert.equal(r.body.latched, false);
  assert.equal((await get(FTO_PATHS.control)).latched, false);
  assert.equal((await get(FTO_PATHS.control)).reopenedAt, CLOSES_MS - 1);
  assert.deepEqual((await status()).body, { control: 'auto', full: false, rules: true, reopened: false });
  assert.equal((await status({ now: CLOSES_MS - 1, rulesPublished: true })).body.reopened, true);
});

test('FTO-2.6: a reopen turns a stored "open" into "auto"', async () => {
  await put(FTO_PATHS.control, { mode: 'open', latched: true });
  await put(FTO_PATHS.tally, { issued: 50, standing: 49 });
  assert.equal((await admin({ action: 'reopen' }, founder.idToken, IN_WINDOW)).res.status, 200);
  assert.equal((await get(FTO_PATHS.control)).mode, 'auto');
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
