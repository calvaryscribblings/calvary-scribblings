// FTO-2.4a — the confirmation email, sent by the entry Function and retried by the mail tick, run
// for real against the Auth, database and Storage emulators (demo-calvary-fto) with Resend stubbed
// (tests/fifty-to-one/harness.mjs: the stub keeps Resend's idempotency, so a repeated key delivers
// nothing). Nothing reaches production.
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { GIVE_UP_AFTER_MS, RETRY_STALE_MS, MAX_ATTEMPTS, idempotencyKey } from '../../functions/api/fifty-to-one/_mail.js';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, sent, attempts, faults, wipeObjects } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';
import { entryBlob } from './entry-request.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const RULES = '2026-12-20';

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => { await wipe(); await wipeObjects(); faults.resend = null; sent.length = 0; attempts.length = 0; });
after(() => clearAccounts());

async function enter(token, { now = IN_WINDOW, rulesVersion = RULES } = {}) {
  const form = entryBlob(goodFields(), docx(), 'the-long-road.docx', DOCX);
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form }) }, { now, rulesVersion });
  return { status: res.status, body: await res.json() };
}
const OPS = async () => ({ ok: true });
const tick = async (now, authorise = OPS) => {
  const res = await handleMailTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/mail-tick', { method: 'POST' }) }, { now, authorise });
  return { status: res.status, body: await res.json() };
};

test('an entry is confirmed by email, once, to the account’s verified address, from FROM_EMAIL', async () => {
  const w = await tokenFor();
  const r = await enter(w.idToken);
  assert.equal(r.status, 200);
  assert.equal(r.body.mailSent, true);
  assert.equal(sent.length, 1);
  const m = sent[0];
  assert.match(m.to[0], /@example\.test$/);
  assert.equal(m.from, `Calvary Scribblings <${ENV.FROM_EMAIL}>`);
  assert.equal(m.reply_to, 'contact@calvaryscribblings.co.uk');
  assert.equal(m.subject, 'Your Fifty to One entry: F2O-001');
  assert.equal(m.idempotencyKey, idempotencyKey('F2O-001'));
  for (const s of ['F2O-001', 'The Long Road', 'the-long-road.docx']) { assert.ok(m.html.includes(s), s); assert.ok(m.text.includes(s), s); }
  const ledger = await get(FTO_PATHS.mail('F2O-001'));
  assert.equal(ledger.state, 'sent');
  assert.equal(ledger.attempts, 1);
  assert.equal(ledger.emailId, 'stub-1');
  // a tick finds nothing to do
  assert.equal((await tick(IN_WINDOW + 3_600_000)).body.due, 0);
  assert.equal(sent.length, 1);
});

test('a founder’s test entry is confirmed too, with "[Test]" first in the subject', async () => {
  const f = await tokenFor({ uid: FOUNDER_UIDS[0] });
  await handleAdmin({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/admin', { method: 'POST', headers: { authorization: `Bearer ${f.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'testMode', on: true }) }) });
  const r = await enter(f.idToken, { now: OPENS_MS - 86_400_000, rulesVersion: null });   // FTO-2.5: before test mode ends
  assert.equal(r.body.entryNo, 'T-001');
  assert.equal(r.body.mailSent, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, '[Test] Your Fifty to One entry: T-001');
  assert.equal((await get(`${FTO_PATHS.testMailRoot}/T-001`)).state, 'sent');
  assert.equal(await get(FTO_PATHS.mail('T-001')), null);
});

test('a failed send never fails the entry: the screen doesn’t claim an email, and the tick sends it', async () => {
  const w = await tokenFor();
  faults.resend = 500;
  const r = await enter(w.idToken);
  assert.equal(r.status, 200);
  assert.equal(r.body.entryNo, 'F2O-001');
  assert.equal(r.body.mailSent, false);
  assert.equal(sent.length, 0);
  const failed = await get(FTO_PATHS.mail('F2O-001'));
  assert.equal(failed.state, 'failed');
  assert.equal(failed.why, 'resend_500');
  faults.resend = null;
  const t = await tick(IN_WINDOW + 60_000);
  const { ineligible, judges, ...confirmations } = t.body;   // FTO-2.7: the ineligibility emails ride the same tick
  assert.deepEqual(confirmations, { due: 1, retried: 1, sent: 1, failed: 0, gaveUp: 0, raced: 0, more: false });
  // FTO-3.5: and the judges' emails, both rounds: none here
  assert.deepEqual(judges, { planned: 0, due: 0, sent: 0, failed: 0, gaveUp: 0, void: 0, raced: 0, more: false });
  assert.deepEqual(ineligible, { due: 0, retried: 0, sent: 0, failed: 0, gaveUp: 0, superseded: 0, raced: 0, more: false });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].idempotencyKey, idempotencyKey('F2O-001'));
  const ledger = await get(FTO_PATHS.mail('F2O-001'));
  assert.equal(ledger.state, 'sent');
  assert.equal(ledger.attempts, 2);
});

test('a send that timed out after Resend took it is retried without a second delivery (the idempotency key)', async () => {
  const w = await tokenFor();
  faults.resend = 'timeout';
  await enter(w.idToken);
  // pretend Resend had in fact delivered the first attempt before the timeout
  attempts[0].delivered = true; attempts[0].id = 'stub-first'; sent.push(attempts[0]);
  faults.resend = null;
  await tick(IN_WINDOW + 60_000);
  assert.equal(sent.length, 1, 'delivered once');
  assert.equal(attempts.length, 2, 'asked twice, with the same key');
  assert.equal(attempts[1].idempotencyKey, attempts[0].idempotencyKey);
});

test('a send left "sending" by a request that died is retried after 10 minutes, not before', async () => {
  const w = await tokenFor();
  await enter(w.idToken);
  sent.length = 0;
  await put(FTO_PATHS.mail('F2O-001'), { state: 'sending', firstAt: IN_WINDOW, at: IN_WINDOW, attempts: 1 });
  assert.equal((await tick(IN_WINDOW + RETRY_STALE_MS - 1)).body.due, 0);
  assert.equal((await tick(IN_WINDOW + RETRY_STALE_MS)).body.retried, 1);
});

test('six attempts, or 23 hours, and it is given up (Resend keeps a key for 24)', async () => {
  const w = await tokenFor();
  faults.resend = 503;
  await enter(w.idToken);
  for (let i = 2; i <= MAX_ATTEMPTS; i++) await tick(IN_WINDOW + i * 60_000);
  assert.equal((await get(FTO_PATHS.mail('F2O-001'))).attempts, MAX_ATTEMPTS);
  const t = await tick(IN_WINDOW + 3_600_000);
  assert.equal(t.body.gaveUp, 1);
  assert.equal((await get(FTO_PATHS.mail('F2O-001'))).state, 'gave_up');
  assert.equal((await tick(IN_WINDOW + 7_200_000)).body.due, 0);

  await wipe(); faults.resend = 503;
  const v = await tokenFor();
  await enter(v.idToken);
  assert.equal((await tick(IN_WINDOW + GIVE_UP_AFTER_MS)).body.gaveUp, 1);
  assert.equal(sent.length, 0);
});

test('an entry whose first claim never reached the ledger is found and confirmed; a voided number is not', async () => {
  const w = await tokenFor();
  await enter(w.idToken);
  sent.length = 0; attempts.length = 0;                         // as if nothing had been sent…
  await put(FTO_PATHS.mail('F2O-001'), null);                  // …and the claim had never been written
  await put(FTO_PATHS.entry('F2O-002'), { state: 'void', at: IN_WINDOW });
  const t = await tick(IN_WINDOW + 60_000);
  assert.equal(t.body.retried, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, 'Your Fifty to One entry: F2O-001');
  assert.equal((await get(FTO_PATHS.mail('F2O-002'))).state, 'void');
});

test('two ticks at once send one email', async () => {
  const w = await tokenFor();
  faults.resend = 500;
  await enter(w.idToken);
  faults.resend = null;
  await Promise.all([tick(IN_WINDOW + 60_000), tick(IN_WINDOW + 60_000)]);
  assert.equal(sent.length, 1);
});

test('the tick refuses a caller without the ops token', async () => {
  const t = await tick(IN_WINDOW, async () => ({ ok: false, status: 401 }));
  assert.equal(t.status, 401);
});

test('nothing left for anywhere but the emulators and the Resend stub', () => {
  assert.deepEqual(refused, []);
});
