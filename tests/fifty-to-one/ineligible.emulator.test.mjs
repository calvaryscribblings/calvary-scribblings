// FTO-2.7 — the ineligibility email ("Email the writer"), run FOR REAL against the Auth, database and
// Storage emulators (demo-calvary-fto), Resend stubbed. Nothing reaches production.
//
//   · all twelve reasons, Other with its rule; the founders and the names keeper only
//   · "[Test]" on a test entry; sent once per decision; retried by the mail tick, never twice;
//     a changed decision supersedes a failed send
//   · refused for an entry that isn't ineligible; the address never returned or logged
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { handleIneligibleMail } from '../../functions/api/fifty-to-one/ineligible-mail.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { handleList } from '../../functions/api/fifty-to-one/list.js';
import { withdrawForDeletion } from '../../functions/api/fifty-to-one/_house.js';
import { ineligibleMailPath, ineligibleKey } from '../../functions/api/fifty-to-one/_ineligibleMail.js';
import { KEEPER_PATHS, INELIGIBLE_REASONS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { clauseUrl } from '../../app/lib/fiftyToOneRules.js';
import { reasonFor, reasonText } from '../../app/lib/fiftyToOneIneligible.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, sent, attempts, faults } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const BEFORE_TEST_END = OPENS_MS - 86_400_000;
let founder, keeper, writer, reader;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  sent.length = 0; attempts.length = 0; faults.resend = null;
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  keeper = await tokenFor();
  writer = await tokenFor();
  reader = await tokenFor();
  await admin(founder.idToken, { action: 'grantKeeper', email: keeper.email });
});
after(() => clearAccounts());

const call = (handler, path) => async (token, body = {}, now = IN_WINDOW + 60_000) => {
  const res = await handler({ env: ENV, request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
  return { status: res.status, body: await res.json() };
};
const admin = call(handleAdmin, 'admin');
const mail = call(handleIneligibleMail, 'ineligible-mail');
const eligibility = call(handleEligibility, 'eligibility');
const list = call(handleList, 'list');
const tick = async (now) => (await handleMailTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/mail-tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) })).json();
async function enter(w, fields = goodFields(), now = IN_WINDOW) {
  const form = new FormData();
  form.set('entry', JSON.stringify(fields));
  form.set('manuscript', new File([docx()], 'novel.docx', { type: DOCX }));
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now });
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  return j.entryNo;
}
const ineligibleMails = () => sent.filter((m) => m.subject.includes('About your Fifty to One entry'));
const logLines = async () => Object.values((await get(KEEPER_PATHS.log)) || {});

test('all twelve reasons: the email the writer gets, the reason as part 5 has it, each rule linked', async () => {
  const no = await enter(writer, goodFields({ title: 'An Invented Novel' }));
  let at = IN_WINDOW + 120_000;
  for (const [reason] of INELIGIBLE_REASONS) {
    const note = reason === 'other' ? 'Your synopsis runs to 900 words' : null;
    assert.equal((await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason, note }, at)).status, 200, reason);
    const r = await mail(keeper.idToken, { entryNo: no, ...(reason === 'other' ? { rule: '6.3' } : {}) }, at + 1);
    assert.equal(r.status, 200, `${reason}: ${JSON.stringify(r.body)}`);
    assert.deepEqual(r.body, { entryNo: no, state: 'sent', sentAt: at + 1 });
    const m = ineligibleMails().at(-1);
    const expected = reasonText(reasonFor({ reason, note, rule: '6.3' }));
    assert.equal(m.subject, `About your Fifty to One entry: ${no}`);
    assert.deepEqual(m.to, [writer.email]);
    assert.equal(m.reply_to, 'contact@calvaryscribblings.co.uk');
    assert.ok(m.text.includes(`THE REASON: ${expected}`), reason);
    assert.ok(m.html.includes('An Invented Novel'));
    for (const n of reasonFor({ reason, note, rule: '6.3' }).rules) assert.ok(m.html.includes(`href="${clauseUrl(n)}"`), `${reason} ${n}`);
    // back to pending, for the next reason's decision
    assert.equal((await eligibility(keeper.idToken, { entryNo: no, status: 'pending' }, at + 2)).status, 200);
    at += 10_000;
  }
  assert.equal(ineligibleMails().length, 12);
  assert.ok(ineligibleMails().at(-1).text.includes('THE REASON: Your synopsis runs to 900 words (rule 6.3).'));
});

test('“Other” needs the rule it breaks, a clause that exists', async () => {
  const no = await enter(writer);
  await eligibility(founder.idToken, { entryNo: no, status: 'ineligible', reason: 'other', note: 'Written to the writer.' });
  for (const rule of [undefined, '', '13.1', '4', 'c-4-1']) {
    const r = await mail(founder.idToken, { entryNo: no, ...(rule === undefined ? {} : { rule }) });
    assert.equal(r.status, 400, String(rule));
    assert.equal(r.body.code, 'rule');
  }
  assert.equal(sent.length - 1, 0, 'only the confirmation went');
  assert.equal((await mail(founder.idToken, { entryNo: no, rule: '4.1' })).status, 200);
  assert.ok(ineligibleMails()[0].text.includes('THE REASON: Written to the writer. (rule 4.1).'));
});

test('the founders and the names keeper only; the address is never returned or logged', async () => {
  const no = await enter(writer);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'has_agent' });
  assert.equal((await mail(null, { entryNo: no })).status, 401);
  assert.equal((await mail(reader.idToken, { entryNo: no })).status, 403);
  assert.equal(ineligibleMails().length, 0);
  const r = await mail(founder.idToken, { entryNo: no });
  assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.body).includes('@'));
  const lines = await logLines();
  assert.ok(lines.some((l) => l.action === 'ineligible_mail' && l.by === founder.uid && l.target === no));
  assert.ok(!JSON.stringify(lines).includes('@'));
  assert.ok(!JSON.stringify(await get(ineligibleMailPath(no, false))).includes('@'), 'nor stored on the ledger');
});

test('sent once per decision: a second press is refused, and a NEW decision is a new email', async () => {
  const no = await enter(writer);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'under_18' }, IN_WINDOW + 1000);
  assert.equal((await mail(keeper.idToken, { entryNo: no })).status, 200);
  const again = await mail(founder.idToken, { entryNo: no });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'already');
  assert.equal(ineligibleMails().length, 1);
  // the list shows when it went, for this decision
  const row = (await list(founder.idToken)).body.entries.find((r) => r.entryNo === no);
  assert.equal(row.ineligibleMail.state, 'sent');
  assert.equal(typeof row.ineligibleMail.sentAt, 'number');
  // re-ruled: eligible, then ineligible again — a new decision, a new email
  await eligibility(keeper.idToken, { entryNo: no, status: 'eligible' }, IN_WINDOW + 2000);
  assert.equal((await list(founder.idToken)).body.entries.find((r) => r.entryNo === no).ineligibleMail, null);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'not_english' }, IN_WINDOW + 3000);
  assert.equal((await mail(keeper.idToken, { entryNo: no }, IN_WINDOW + 4000)).status, 200);
  assert.equal(ineligibleMails().length, 2);
  assert.notEqual(ineligibleMails()[0].idempotencyKey, ineligibleMails()[1].idempotencyKey);
  assert.equal(ineligibleMails()[1].idempotencyKey, ineligibleKey(no, IN_WINDOW + 3000));
});

test('refused for an entry that isn’t ineligible: pending, eligible, withdrawn', async () => {
  const no = await enter(writer);
  for (const status of [null, 'eligible']) {
    if (status) await eligibility(keeper.idToken, { entryNo: no, status });
    const r = await mail(keeper.idToken, { entryNo: no });
    assert.equal(r.status, 409, String(status));
    assert.equal(r.body.code, 'not_ineligible');
  }
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'has_agent' });
  await withdrawForDeletion(ENV, 'owner', writer.uid, { now: IN_WINDOW + 5000 });
  assert.equal((await mail(keeper.idToken, { entryNo: no })).status, 404);
  assert.equal(ineligibleMails().length, 0);
});

test('a failed send is retried by the mail tick with the same key, delivered once; then nothing more', async () => {
  const no = await enter(writer);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'word_count' }, IN_WINDOW + 1000);
  faults.resend = 500;
  const r = await mail(keeper.idToken, { entryNo: no }, IN_WINDOW + 2000);
  assert.deepEqual([r.status, r.body.state], [200, 'failed']);
  assert.equal(ineligibleMails().length, 0);
  assert.equal((await list(founder.idToken)).body.entries[0].ineligibleMail.state, 'failed');
  const pressAgain = await mail(keeper.idToken, { entryNo: no }, IN_WINDOW + 3000);
  assert.equal(pressAgain.body.code, 'already', 'the tick retries it; a second press doesn’t');
  faults.resend = null;
  const t = await tick(IN_WINDOW + 4000);
  assert.deepEqual([t.ineligible.retried, t.ineligible.sent], [1, 1]);
  assert.equal(ineligibleMails().length, 1);
  const keys = attempts.filter((a) => a.subject?.includes('About your')).map((a) => a.idempotencyKey);
  assert.equal(new Set(keys).size, 1, 'every attempt carried the same key');
  assert.equal((await get(ineligibleMailPath(no, false))).state, 'sent');
  const t2 = await tick(IN_WINDOW + 20 * 60_000);
  assert.equal(t2.ineligible.due, 0);
  assert.equal(ineligibleMails().length, 1);
});

test('a failed send whose decision has changed is closed, not sent', async () => {
  const no = await enter(writer);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'has_agent' }, IN_WINDOW + 1000);
  faults.resend = 503;
  await mail(keeper.idToken, { entryNo: no }, IN_WINDOW + 2000);
  faults.resend = null;
  await eligibility(keeper.idToken, { entryNo: no, status: 'eligible' }, IN_WINDOW + 3000);
  const t = await tick(IN_WINDOW + 4000);
  assert.equal(t.ineligible.superseded, 1);
  assert.equal(ineligibleMails().length, 0);
  assert.equal((await get(ineligibleMailPath(no, false))).state, 'superseded');
});

test('a test entry: “[Test]” first, its own ledger, and clearing the tests clears it', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, BEFORE_TEST_END);
  assert.equal(await enter(founder, goodFields(), BEFORE_TEST_END), 'T-001');
  await eligibility(founder.idToken, { entryNo: 'T-001', status: 'ineligible', reason: 'second_entry' }, BEFORE_TEST_END);
  const r = await mail(founder.idToken, { entryNo: 'T-001' }, BEFORE_TEST_END);
  assert.equal(r.status, 200);
  assert.equal(ineligibleMails()[0].subject, '[Test] About your Fifty to One entry: T-001');
  assert.ok(await get(ineligibleMailPath('T-001', true)));
  assert.equal(await get(ineligibleMailPath('T-001', false)), null);
  await admin(founder.idToken, { action: 'clearTests' }, BEFORE_TEST_END);
  assert.equal(await get('fifty_to_one/test/ineligible_mail'), null);
});

test('a withdrawal takes the ineligibility ledger with the rest', async () => {
  const no = await enter(writer);
  await eligibility(keeper.idToken, { entryNo: no, status: 'ineligible', reason: 'has_agent' });
  await mail(keeper.idToken, { entryNo: no });
  assert.ok(await get(ineligibleMailPath(no, false)));
  await withdrawForDeletion(ENV, 'owner', writer.uid, { now: IN_WINDOW + 5000 });
  assert.equal(await get(ineligibleMailPath(no, false)), null);
});

test('the confirmation’s new line (FTO-2.7)', async () => {
  await enter(writer);
  const c = sent.find((m) => m.subject.startsWith('Your Fifty to One entry'));
  assert.ok(c.text.includes('Entries are judged blind, so the judges don’t see your name unless your novel is a finalist.'));
  assert.ok(c.html.includes('against <a href="https://calvaryscribblings.co.uk/fifty-to-one/rules" style="color:#4A1A85">the rules</a>'));
});

test('nothing left for anywhere but the emulators', () => {
  assert.deepEqual(refused, []);
});
