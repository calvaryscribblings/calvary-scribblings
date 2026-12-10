// FTO-3.4 — an entry whose manuscript has arrived and passed the check runs to its end whether or not
// the writer is still connected, and the housekeeping tick's backstop gives back any place no entry
// holds. On the emulators (npm run test:fto:emulator):
//   · a writer who goes at any step boundary still gets a whole entry, because the work is handed to
//     waitUntil before anything is written (the harness cuts off any work that is NOT, as a runtime
//     may once its client has gone);
//   · a failure at any step, with the writer gone, undoes the entry fully;
//   · work cut off outright at any step boundary, and an undoing that cannot finish: the backstop puts
//     the place, the number, the claim and the latch right, and the staged file is left to the
//     24-hour staging sweep;
//   · every step has a deadline, its undoing included;
//   · the backstop's guards: young claims, two looks, a lost race, a real latch, the test tallies.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleTick } from '../../functions/api/fifty-to-one/tick.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { BACKSTOP_LOOK_MS } from '../../functions/api/fifty-to-one/_house.js';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS, entryState } from '../../app/lib/fiftyToOne.js';
import { HOUSE_PATHS, sweepable } from '../../app/lib/fiftyToOneHousekeeping.js';
import { ENV, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, sent, attempts, listObjects, wipeObjects, hooks } from './harness.mjs';
import { docx, DOCX, goodFields } from './fixtures.mjs';
import { entryBlob } from './entry-request.mjs';

const IN = OPENS_MS + 3_600_000;
const MIN = 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise(() => {});

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => { hooks.before = null; await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0; });
after(async () => { hooks.before = null; await clearAccounts(); });

/** Which step of an entry an outbound call is. Uploads are numbered by the caller (staging, then the synopsis). */
function stepOf(url, init = {}) {
  const m = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : '';
  if (url.startsWith('https://api.resend.com/')) return 'send';
  if (url.includes('/upload/storage/')) return 'upload';
  if (url.includes('/copyTo/')) return 'copy';
  if (m === 'DELETE' && url.includes('staging%2F')) return 'unstage';
  if (m === 'DELETE' && url.includes('/o/entries%2F')) return 'unplace';
  if (url.includes('/fifty_to_one/claims/') && m === 'PUT') return 'claim';
  if (url.includes('/fifty_to_one/claims/') && m === 'DELETE') return 'release';
  if (url.includes('/fifty_to_one/tally/standing.json') && m === 'PUT') return body.includes('"increment":1}') ? 'reserve' : 'give-back';
  if (url.includes('/fifty_to_one/tally/issued.json')) return 'number';
  if (m === 'PATCH' && body.includes('fifty_to_one/entries/')) return 'record';
  if (url.includes('/fifty_to_one/entries/') && m === 'PUT') return 'void';
  if (url.includes('/fifty_to_one/mail/') && m === 'PUT') return 'ledger';
  if (m === 'PATCH' && body.includes('fifty_to_one/mail/')) return 'ledger-done';
  return null;
}
/** A hook that names each call by its step (uploads as 'stage' then 'synopsis') and hands it to `fn`. */
function onSteps(fn) {
  let uploads = 0;
  hooks.before = (url, init) => {
    let s = stepOf(url, init);
    if (s === 'upload') s = ++uploads === 1 ? 'stage' : 'synopsis';
    return s ? fn(s, url, init) : undefined;
  };
}
const ORDER = ['claim', 'stage', 'reserve', 'number', 'copy', 'synopsis', 'record', 'unstage', 'ledger', 'send', 'ledger-done'];
const LATER_STEPS = ['number', 'copy', 'synopsis', 'record', 'unstage', 'ledger', 'send', 'ledger-done'];

const request = (w) => new Request('https://x.test/api/fifty-to-one/enter', {
  method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: entryBlob(goodFields(), docx(), 'novel.docx', DOCX), duplex: 'half',
});
/** An entry with a runtime's waitUntil; resolves with the answer, or null if the work never ends. */
function enter(w, { times, waitUntil = true, wait = 15_000 } = {}) {
  const state = { registered: false, work: [] };
  const answer = handleEnter({ env: ENV, request: request(w), waitUntil: waitUntil ? (p) => { state.registered = true; state.work.push(p); } : undefined }, { now: IN, ...(times ? { times } : {}) });
  state.done = Promise.race([answer.then(async (r) => ({ status: r.status, body: await r.json() })), sleep(wait).then(() => null)]);
  return state;
}
const tick = async (now) => (await (await handleTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) })).json());
const mailTick = async (now) => (await handleMailTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/mail-tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) })).json();
/** The backstop's two looks, the second a tick later. */
async function backstop(from = IN + 16 * MIN) {
  const first = (await tick(from)).backstop;
  const second = (await tick(from + 15 * MIN)).backstop;
  return { first, second };
}
/** 49 entries already standing, so the next is the 50th. */
async function fortyNine() {
  const entries = {};
  for (let i = 1; i <= 49; i++) entries[`F2O-${String(i).padStart(3, '0')}`] = { state: 'standing', receivedAt: IN - 60 * MIN, title: 'x', eligibility: { status: 'pending' } };
  await put('fifty_to_one/entries', entries);
  await put(FTO_PATHS.tally, { issued: 49, standing: 49 });
}
const tally = async () => ({ issued: 0, standing: 0, ...((await get(FTO_PATHS.tally)) || {}) });
async function whole(w, no = 'F2O-001') {
  const [entry, claim, t] = await Promise.all([get(FTO_PATHS.entry(no)), get(FTO_PATHS.claim(w.uid)), tally()]);
  return entry?.state === 'standing' && claim?.state === 'entered' && claim.entryNo === no && t.standing === Number(no.slice(4)) && t.issued === Number(no.slice(4));
}
async function undone(w, { issued }) {
  const [t, claim, staged, placed] = await Promise.all([tally(), get(FTO_PATHS.claim(w.uid)), listObjects('staging/'), listObjects('entries/')]);
  const numbers = issued ? await get(FTO_PATHS.entry('F2O-001')) : null;
  return { standing: t.standing, issued: t.issued, number: numbers?.state ?? null, claim: claim?.state ?? null, staged: staged.length, placed: placed.length, mail: sent.length };
}

// ── a writer who goes ───────────────────────────────────────────────────────────────────────
test('a writer who goes at any step boundary still gets a whole entry: the work is the runtime’s from before the first write', async () => {
  for (const at of [...ORDER, 'end']) {
    await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0;   // every pass is F2O-001 again
    const w = await tokenFor();
    let gone = false, beforeFirstWrite = null;
    const e = enter(w);
    onSteps((s) => {
      if (s === 'claim' && beforeFirstWrite === null) beforeFirstWrite = e.registered;
      if (s === at) gone = true;
      if (gone && !e.registered) return never();               // work nobody waits for may be stopped
      return undefined;
    });
    const answer = await e.done;
    hooks.before = null;
    assert.equal(beforeFirstWrite, true, `${at}: handed to waitUntil before the claim`);
    assert.equal(answer?.status, 200, `${at}: the work ran to its end`);
    assert.ok(await whole(w), `${at}: recorded, place kept, claim entered`);
    assert.equal(sent.length, 1, `${at}: one confirmation`);
    assert.equal((await listObjects('staging/')).length, 0, `${at}: nothing left staged`);
  }
});

test('a failure at any later step, with the writer gone, undoes the entry fully — the 50th included, whose latch never sets', async () => {
  for (const failAt of ['number', 'copy', 'synopsis', 'record']) {
    for (const fiftieth of [false, true]) {
      await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0;
      if (fiftieth) await fortyNine();
      const w = await tokenFor();
      onSteps((s) => (s === failAt ? new Response('{"error":"fault"}', { status: 503 }) : undefined));
      const answer = await enter(w).done;
      hooks.before = null;
      const base = fiftieth ? 49 : 0;
      const t = await tally();
      const no = `F2O-${String(base + 1).padStart(3, '0')}`;
      const number = await get(FTO_PATHS.entry(no));
      const where = `${failAt}${fiftieth ? ', the 50th' : ''}`;
      assert.ok([502, 503].includes(answer.status), `${where}: answered ${answer.status}`);
      assert.equal(t.standing, base, `${where}: the place given back`);
      assert.equal(number?.state ?? (failAt === 'number' ? 'none' : 'missing'), failAt === 'number' ? 'none' : 'void', `${where}: the number void (none taken when the number itself failed)`);
      assert.equal(await get(FTO_PATHS.claim(w.uid)), null, `${where}: the claim released`);
      assert.equal((await listObjects('staging/')).length + (await listObjects(`entries/${no}/`)).length, 0, `${where}: no file kept`);
      assert.equal((await get(FTO_PATHS.control))?.latched ?? false, false, `${where}: the latch not set`);
      assert.equal(sent.length, 0, `${where}: no confirmation`);
    }
  }
  // and the 50th that succeeds sets it
  await wipe(); await wipeObjects(); await fortyNine();
  const w = await tokenFor();
  assert.equal((await enter(w).done).status, 200);
  assert.equal((await get(FTO_PATHS.control))?.latched, true);
});

// ── work cut off outright, and undoing that fails: the backstop ─────────────────────────────
test('work cut off at any later step: the backstop puts the place, number, claim and latch right; the staged file goes with the 24-hour sweep', async () => {
  for (const at of LATER_STEPS) {
    await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0;
    const w = await tokenFor();
    let cut = false;
    onSteps((s) => { if (s === at) cut = true; return cut ? never() : undefined; });
    const e = enter(w, { wait: 1500 });
    assert.equal(await e.done, null, `${at}: cut off`);
    hooks.before = null;
    const recorded = ORDER.indexOf(at) > ORDER.indexOf('record');
    const { first, second } = await backstop();
    const t = await tally();
    const claim = await get(FTO_PATHS.claim(w.uid));
    if (recorded) {
      assert.ok(await whole(w), `${at}: the entry stands`);
      assert.equal(second.placesReturned + first.placesReturned, 0, `${at}: no place taken from it`);
      // the confirmation: the mail tick finishes what was cut short, once
      await mailTick(IN + 40 * MIN);
      assert.equal(sent.length, 1, `${at}: one confirmation in the end`);
    } else {
      const took = ORDER.indexOf(at) > ORDER.indexOf('number');
      assert.equal(second.state, 'acted', `${at}: the backstop acted on its second look (first: ${first.state})`);
      assert.equal(t.standing, 0, `${at}: the place given back`);
      assert.equal(t.issued, took ? 1 : 0, `${at}: numbers issued`);
      if (took) assert.equal((await get(FTO_PATHS.entry('F2O-001')))?.state, 'void', `${at}: the number void`);
      assert.equal(claim, null, `${at}: the claim released`);
      assert.equal((await listObjects('entries/')).length, 0, `${at}: nothing placed is kept`);
      assert.equal(sent.length, 0, `${at}: no confirmation`);
    }
    const staged = await listObjects('staging/');
    if (staged.length) {
      const r = await fetch(`${STORAGE}/b/calvary-scribblings-fifty-to-one-entries/o?prefix=staging%2F`, { headers: { Authorization: 'Bearer owner' } });
      const items = (await r.json()).items.map((i) => ({ name: i.name, timeCreated: i.timeCreated }));
      assert.equal(sweepable(items, Date.parse(items[0].timeCreated) + 24 * 3_600_000 + 1).length, staged.length, `${at}: the staged file is the sweep’s`);
    }
    assert.equal(await get(HOUSE_PATHS.backstop), null, `${at}: nothing left noted`);
  }
});

test('an undoing that cannot finish: the backstop finishes it', async () => {
  // the record and the give-back both answer with an error
  {
    const w = await tokenFor();
    onSteps((s) => (s === 'record' || s === 'give-back' ? new Response('{"error":"fault"}', { status: 503 }) : undefined));
    assert.equal((await enter(w).done).status, 502);
    hooks.before = null;
    assert.deepEqual(await undone(w, { issued: true }), { standing: 1, issued: 1, number: 'void', claim: null, staged: 0, placed: 0, mail: 0 });
    const { second } = await backstop();
    assert.deepEqual([second.state, second.placesReturned, second.voided], ['acted', 1, 0]);
    assert.equal((await tally()).standing, 0);
  }
  // the record and the void both answer with an error: the Function leaves the rest (the record may
  // have landed), and the backstop voids the number, gives the place back and releases the claim
  {
    await wipe(); await wipeObjects();
    const w = await tokenFor();
    onSteps((s) => (s === 'record' || s === 'void' ? new Response('{"error":"fault"}', { status: 503 }) : undefined));
    assert.equal((await enter(w).done).status, 502);
    hooks.before = null;
    assert.deepEqual(await undone(w, { issued: true }), { standing: 1, issued: 1, number: null, claim: 'pending', staged: 0, placed: 2, mail: 0 });
    const { second } = await backstop();
    assert.deepEqual([second.state, second.placesReturned, second.voided, second.claimsReleased], ['acted', 1, 1, 1]);
    assert.deepEqual(await undone(w, { issued: true }), { standing: 0, issued: 1, number: 'void', claim: null, staged: 0, placed: 0, mail: 0 });
  }
  // the record landed but its answer was lost: the void is refused, and the entry stands
  {
    await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0;
    const w = await tokenFor();
    let lost = false;
    hooks.before = null;
    onSteps((s, url, init) => {
      if (s !== 'record' || lost) return undefined;
      lost = true;
      return fetch(url, { ...init }).then(() => new Response('{"error":"lost"}', { status: 503 }));   // it lands; the answer doesn't
    });
    const answer = await enter(w).done;
    hooks.before = null;
    assert.equal(answer.status, 200, 'the entry stands');
    assert.ok(await whole(w));
    assert.equal(sent.length, 1);
  }
});

test('every step has a deadline, its undoing included: a step that hangs is undone in time', async () => {
  const times = { stageBy: 600, reserveBy: 700, placeBy: 1200, undoBy: 2000, mailBy: 2400 };
  for (const hangAt of ['copy', 'synopsis', 'record']) {
    await wipe(); await wipeObjects(); sent.length = 0; attempts.length = 0;
    const w = await tokenFor();
    onSteps((s, url, init) => (s === hangAt ? new Promise((_, no) => init.signal?.addEventListener('abort', () => no(init.signal.reason))) : undefined));
    const t0 = Date.now();
    const answer = await enter(w, { times }).done;
    const took = Date.now() - t0;
    hooks.before = null;
    assert.equal(answer.status, 502, `${hangAt}: failed`);
    assert.ok(took < times.undoBy + 1500, `${hangAt}: over in ${took} ms`);
    assert.deepEqual(await undone(w, { issued: true }), { standing: 0, issued: 1, number: 'void', claim: null, staged: 0, placed: 0, mail: 0 }, hangAt);
  }
  // staging that hangs past its deadline: nothing reserved
  await wipe(); await wipeObjects();
  const w = await tokenFor();
  onSteps((s, url, init) => (s === 'stage' ? new Promise((_, no) => init.signal?.addEventListener('abort', () => no(init.signal.reason))) : undefined));
  assert.equal((await enter(w, { times }).done).status, 502);
  hooks.before = null;
  assert.deepEqual(await undone(w, { issued: false }), { standing: 0, issued: 0, number: null, claim: null, staged: 0, placed: 0, mail: 0 });
});

// ── the backstop's guards ───────────────────────────────────────────────────────────────────
test('the backstop: waits for a young claim, acts only on a second look that agrees, and loses a race rather than win it', async () => {
  await put(FTO_PATHS.tally, { issued: 0, standing: 1 });                 // a place no entry holds
  await put(FTO_PATHS.claim('someoneOnTheirWay00000000000'), { state: 'pending', at: IN });
  assert.equal((await tick(IN + 5 * MIN)).backstop.state, 'waiting', 'a claim younger than 15 minutes');
  assert.equal((await tally()).standing, 1);
  // stale now: first look, then too soon, then the second look
  assert.equal((await tick(IN + 16 * MIN)).backstop.state, 'noted');
  assert.equal((await tick(IN + 16 * MIN + BACKSTOP_LOOK_MS - 1)).backstop.state, 'noted', 'too soon for a second look');
  // something moves between the looks: it starts again
  await put(FTO_PATHS.tally, { issued: 0, standing: 2 });
  assert.equal((await tick(IN + 32 * MIN)).backstop.state, 'noted', 'the tally changed: a new first look');
  assert.equal((await tally()).standing, 2);
  // a reservation lands between its read and its write: the write is refused, nothing is taken
  onSteps(() => undefined);
  let bumped = false;
  hooks.before = async (url, init) => {
    if (!bumped && url.includes('/fifty_to_one/tally.json') && (init.method || '').toUpperCase() === 'PUT') {
      bumped = true;
      await put(`${FTO_PATHS.tally}/standing`, 3);
    }
    return undefined;
  };
  const raced = (await tick(IN + 48 * MIN)).backstop;
  hooks.before = null;
  assert.equal(raced.state, 'raced');
  assert.equal((await tally()).standing, 3, 'the new reservation kept');
  // and with nothing moving, it acts
  await tick(IN + 64 * MIN);
  const acted = (await tick(IN + 80 * MIN)).backstop;
  assert.deepEqual([acted.state, acted.placesReturned, acted.claimsReleased], ['acted', 3, 1]);
  assert.deepEqual(await tally(), { issued: 0, standing: 0 });
  assert.equal(await get(FTO_PATHS.claim('someoneOnTheirWay00000000000')), null);
  assert.equal((await tick(IN + 96 * MIN)).backstop.state, 'clear');
});

test('the latch: cleared when a stranded place helped set it (fewer than 50 arrived), never when a real 50th set it', async () => {
  // 48 arrived and a place no entry holds; the next real entry is counted 50th and sets the latch
  {
    await fortyNine();
    await put(FTO_PATHS.entry('F2O-049'), null);
    await put(FTO_PATHS.tally, { issued: 49, standing: 49 });               // 48 records + F2O-049 never recorded
    const w = await tokenFor();
    assert.equal((await enter(w).done).status, 200);
    assert.equal((await get(FTO_PATHS.control)).latched, true, 'the latch set by a 49th arrival');
    const { second } = await backstop();
    assert.deepEqual([second.state, second.placesReturned, second.voided, second.latchCleared], ['acted', 1, 1, true]);
    const t = await tally();
    assert.equal(t.standing, 49);
    const control = await get(FTO_PATHS.control);
    assert.equal(entryState({ now: IN + 31 * MIN, count: t.standing, control: control.mode ?? 'auto', latched: control.latched, rulesPublished: true }), 'open', 'entries open again');
  }
  // a real 50th set it; then one was ruled ineligible, and a place is stranded: the place comes back, the latch stays
  {
    await wipe(); await wipeObjects();
    await fortyNine();
    const w = await tokenFor();
    assert.equal((await enter(w).done).status, 200);
    await put(`${FTO_PATHS.entry('F2O-003')}/state`, 'ineligible');
    await put(`${FTO_PATHS.entry('F2O-003')}/eligibility`, { status: 'ineligible', at: IN + MIN });
    await put(FTO_PATHS.tally, { issued: 50, standing: 50 });              // 49 hold, one stranded
    const { second } = await backstop();
    assert.deepEqual([second.state, second.placesReturned, second.latchCleared], ['acted', 1, false]);
    assert.equal((await get(FTO_PATHS.control)).latched, true, 'a real 50th’s latch is never touched');
    assert.equal((await tally()).standing, 49);
  }
});

test('the backstop never reads or writes the test tallies', async () => {
  await put('fifty_to_one/test', { tally: { issued: 4 }, entries: { 'T-001': { state: 'standing' } }, claims: { abc: { state: 'pending', at: 0 } } });
  await put(FTO_PATHS.tally, { issued: 0, standing: 0 });
  const december = OPENS_MS - 7 * 24 * 60 * MIN;                          // before 5 January's tick clears the tests
  assert.equal((await tick(december)).backstop.state, 'clear');
  assert.deepEqual(await get('fifty_to_one/test'), { tally: { issued: 4 }, entries: { 'T-001': { state: 'standing' } }, claims: { abc: { state: 'pending', at: 0 } } });
});
