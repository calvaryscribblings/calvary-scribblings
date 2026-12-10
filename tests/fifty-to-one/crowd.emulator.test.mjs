// FTO-3.4 — the crowd: 60 writers send at once for the 50 places. On the emulators
// (npm run test:fto:emulator). Most send small files, ten send 10 MB files, and five lose their
// connection at different points: one while the file is still on its way, the others after it has
// arrived (before the claim, after the number, after the record, after the confirmation). It must end
// with exactly 50 standing entries, every number an entry or void, no place stranded once the
// backstop has run, one number and one confirmation email for each writer who got in, and every
// connected writer who didn't get in told 'full'.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleTick } from '../../functions/api/fifty-to-one/tick.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { FTO_PATHS, LIMITS, ENTRY_BODY_TYPE } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS, CAP } from '../../app/lib/fiftyToOne.js';
import { ENV, install, get, wipe, tokenFor, clearAccounts, sent, attempts, listObjects, wipeObjects, hooks } from './harness.mjs';
import { docx, DOCX, PDF, goodFields } from './fixtures.mjs';

const IN = OPENS_MS + 3_600_000;
const MIN = 60_000;
const never = () => new Promise(() => {});

before(async () => { install(); await clearAccounts(); await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0; });
after(async () => { hooks.before = null; await clearAccounts(); });

/** A 10 MB PDF: a font, and one picture's worth of bytes. */
function tenMbPdf() {
  const head = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n', 'latin1');
  const tail = Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
  const n = LIMITS.manuscriptBytes - head.length - tail.length - 200;
  const dict = Buffer.from(`4 0 obj\n<< /Type /XObject /Subtype /Image /Length ${n} >>\nstream\n`, 'latin1');
  return new Uint8Array(Buffer.concat([head, dict, randomBytes(n), tail]));
}
const bodyOf = (fields, bytes, name, type) => {
  const head = Buffer.from(`${JSON.stringify({ entry: fields, file: { name, type } })}\n`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  return all;
};
/** A request whose body is cut off halfway, as a connection that drops while the file is on its way. */
const halfBody = (all) => new ReadableStream({
  start(c) { c.enqueue(all.subarray(0, all.length >> 1)); c.error(new TypeError('the connection dropped')); },
});

test('60 writers at once for 50 places: 50 entries, every number accounted for, nothing stranded, and the rest told full', async () => {
  const BIG = tenMbPdf();
  const SMALL = docx();
  const writers = [];
  for (let i = 0; i < 60; i++) writers.push(await tokenFor());   // every token first: the Auth emulator drops idle connections
  // ten 10 MB files, spread through the crowd; five dropped connections at different points
  const big = new Set([3, 9, 15, 21, 27, 33, 39, 45, 51, 57]);
  const drops = { 5: 'upload', 17: 'claim', 29: 'number', 41: 'record', 53: 'ledger-done' };

  const als = new AsyncLocalStorage();
  const state = writers.map(() => ({ registered: false, gone: false }));
  let uploads = new Map();
  hooks.before = (url, init) => {
    const i = als.getStore();
    if (i === undefined || !drops[i] || drops[i] === 'upload') return undefined;
    const m = (init.method || 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? init.body : '';
    let s = null;
    if (url.includes('/fifty_to_one/claims/') && m === 'PUT') s = 'claim';
    else if (url.includes('/tally/issued.json')) s = 'number';
    else if (m === 'PATCH' && body.includes('fifty_to_one/entries/')) s = 'record';
    else if (m === 'PATCH' && body.includes('fifty_to_one/mail/')) s = 'ledger-done';
    else if (url.includes('/upload/')) uploads.set(i, (uploads.get(i) || 0) + 1);
    if (s && s === drops[i]) state[i].gone = true;                 // from here this writer hears nothing
    if (state[i].gone && !state[i].registered) return never();     // and work nobody waits for may be stopped
    return undefined;
  };

  const answers = await Promise.all(writers.map((w, i) => als.run(i, async () => {
    const bytes = big.has(i) ? BIG : SMALL;
    const all = bodyOf(goodFields({ title: `Novel ${i}` }), bytes, big.has(i) ? 'big.pdf' : 'novel.docx', big.has(i) ? PDF : DOCX);
    const request = new Request('https://x.test/api/fifty-to-one/enter', {
      method: 'POST',
      headers: { authorization: `Bearer ${w.idToken}`, 'content-type': ENTRY_BODY_TYPE, 'content-length': String(all.length) },
      body: drops[i] === 'upload' ? halfBody(all) : all,
      duplex: 'half',
    });
    if (drops[i] === 'upload') state[i].gone = true;
    try {
      const res = await handleEnter({ env: ENV, request, waitUntil: () => { state[i].registered = true; } }, { now: IN });
      return { status: res.status, body: await res.json() };
    } catch (e) {
      return { status: 0, error: e.message };
    }
  })));
  hooks.before = null;
  uploads = null;

  // the backstop's two looks, a tick apart, and the mail tick for anything cut short
  const tick = async (now) => (await (await handleTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) })).json()).backstop;
  const first = await tick(IN + 16 * MIN);
  const second = await tick(IN + 31 * MIN);
  await handleMailTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/mail-tick', { method: 'POST' }) }, { now: IN + 40 * MIN, authorise: async () => ({ ok: true }) });

  const tally = await get(FTO_PATHS.tally);
  const entries = (await get('fifty_to_one/entries')) || {};
  const claims = (await get('fifty_to_one/claims')) || {};
  const identities = (await get('fifty_to_one_identities')) || {};
  const standing = Object.entries(entries).filter(([, e]) => e.state === 'standing');

  // exactly 50 standing entries, and the tally agrees
  assert.equal(standing.length, CAP, `standing entries: ${standing.length}`);
  assert.equal(tally.standing, CAP, 'the tally’s places');
  assert.equal((await get(FTO_PATHS.control))?.latched, true, 'the 50th set the latch');
  // every number an entry or void
  for (let n = 1; n <= tally.issued; n++) {
    const no = `F2O-${String(n).padStart(3, '0')}`;
    assert.ok(['standing', 'void'].includes(entries[no]?.state), `${no}: ${entries[no]?.state ?? 'missing'}`);
  }
  assert.equal(Object.keys(entries).length, tally.issued, 'no record beyond the numbers issued');
  // nothing stranded once the backstop has run
  assert.ok(['clear', 'acted'].includes(second.state), `the backstop: ${first.state}, then ${second.state}`);
  assert.equal((await tick(IN + 46 * MIN)).state, 'clear', 'nothing left for the backstop');
  // one number per writer who got in, and one confirmation each; nobody else gets an email
  const inUids = standing.map(([no]) => identities[no]?.uid);
  assert.equal(new Set(inUids).size, CAP, 'fifty different writers');
  for (const [no] of standing) {
    const uid = identities[no].uid;
    assert.equal(claims[uid]?.state, 'entered'); assert.equal(claims[uid].entryNo, no);
  }
  const emailsTo = (w) => sent.filter((m) => (m.to || []).includes(w.email)).length;
  writers.forEach((w, i) => {
    const got = inUids.includes(w.uid);
    assert.equal(emailsTo(w), got ? 1 : 0, `writer ${i}: ${got ? 'one confirmation' : 'no email'}`);
    if (!state[i].gone) {
      if (got) assert.equal(answers[i].status, 200, `writer ${i}: told their number`);
      else assert.deepEqual([answers[i].status, answers[i].body?.code], [409, 'full'], `writer ${i}: told full`);
    }
  });
  // nothing staged, nothing placed for an entry that didn't stand
  assert.equal((await listObjects('staging/')).length, 0, 'nothing left staged');
  const placed = new Set((await listObjects('entries/')).map((n) => n.split('/')[1]));
  assert.deepEqual([...placed].sort(), standing.map(([no]) => no).sort(), 'files only for standing entries');
  const connected = writers.filter((_, i) => !state[i].gone).length;
  console.log(`# crowd: ${standing.length} entered, ${60 - standing.length} not; ${connected} stayed connected; ${sent.length} confirmations; backstop ${first.state} → ${second.state}`);
});
