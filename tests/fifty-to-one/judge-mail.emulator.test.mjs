// FTO-3.5 — the judges' emails, sent FOR REAL through the Functions against the Auth, database and Storage
// emulators (demo-calvary-fto), Resend stubbed (harness.mjs: it records, sends nothing). The clock is
// injected. Nothing reaches production.
//
//   · every trigger: a grant; "Send the welcome" for a judge given access before; opening; a third
//     reading; stepping aside; a hand-over after the deadline (several in one email); a tie reading;
//     the 09:00 reminders; "Remind those still reading" and its 12 hours; closing
//   · sent once: at once from the action (waitUntil) and never again from the tick; retried after a
//     failure without a second delivery; nothing for a judge removed or an entry gone
//   · the test round: "[Test] " first, test judges only, no automatic reminders, the button works
//   · the deploy sends nothing: a round opened, and judges granted, before FTO-3.5
//   · no title, no writer's name and no judge's name in any email, and no address in the ledger or logs
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleRounds } from '../../functions/api/fifty-to-one/rounds.js';
import { handleJudging } from '../../functions/api/fifty-to-one/judging.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { FTO_PATHS, ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS } from '../../app/lib/fiftyToOneJudging.js';
import { ROUND_PATHS, ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS } from '../../app/lib/fiftyToOneRounds.js';
import { londonWallToUtcMs } from '../../app/lib/londonTime.js';
import { cutsFor } from '../../scripts/fifty-to-one/names-check.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, sent, attempts, faults } from './harness.mjs';

const GRANTED = londonWallToUtcMs('2027-01-12T11:00');
const OPEN = ROUND_ONE_OPENS_MS + 10 * 3_600_000;       // Friday 15 January, 10:00
const AFTER = ROUND_ONE_DEADLINE_MS + 3_600_000;        // Monday 25 January, 01:00
const at = (wall) => londonWallToUtcMs(wall);
let founder, judges;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  sent.length = 0; attempts.length = 0; faults.resend = null;
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  judges = [];
  for (let i = 0; i < 5; i++) judges.push(await tokenFor());
});
after(() => clearAccounts());

// every run handed to waitUntil, awaited by flush()
const pending = [];
const flush = async () => { while (pending.length) await pending.shift(); };
const call = (handler, path) => async (token, body = {}, now = OPEN) => {
  const res = await handler({
    env: ENV, waitUntil: (p) => pending.push(p),
    request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }, { now });
  const out = { status: res.status, body: await res.json() };
  await flush();
  return out;
};
const rounds = call(handleRounds, 'rounds');
const judging = call(handleJudging, 'judging');
const tick = async (now) => (await handleMailTick({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/mail-tick', { method: 'POST' }) }, { now, authorise: async () => ({ ok: true }) })).json();

const NAMES = ['Ezioma Kalu', 'Ever Obi', 'Rosemary Okafor', 'Ikenna Okeh', 'Ikenna Okpara'];
const TITLE = (i) => `An Invented Title ${i}`;
const no = (i, test = false) => `${test ? 'T' : 'F2O'}-${String(i).padStart(3, '0')}`;
const to = (j) => sent.filter((m) => m.to?.[0] === j.email);
const subjects = (j) => to(j).map((m) => m.subject);

async function seed(n, { test = false } = {}) {
  const updates = [];
  for (let i = 1; i <= n; i++) {
    const id = no(i, test);
    const paragraphs = [{ k: 'h', runs: [{ t: 'Chapter One' }] }, ...Array.from({ length: 20 }, (_, k) => ({ k: 'p', runs: [{ t: `${id}-p${k} ${'word '.repeat(99).trim()}` }] }))];
    const judgesCopy = { v: 1, words: 2002, synopsis: `The synopsis of ${id}.`, paragraphs, cuts: cutsFor(paragraphs) };
    const object = `${test ? 'test/' : ''}copies/${id}/judges-v1.json`;
    const r = await fetch(`${STORAGE}/upload/storage/v1/b/${ENTRIES_BUCKET}/o?uploadType=media&name=${encodeURIComponent(object)}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(judgesCopy) });
    assert.ok(r.ok);
    updates.push(
      put(test ? FTO_PATHS.testEntry(id) : FTO_PATHS.entry(id), { state: 'standing', title: TITLE(i), wordCount: 72000, eligibility: { status: 'eligible', at: 1 } }),
      put(COPY_PATHS.copy(id, test), { state: 'made', words: judgesCopy.words, judges: { version: 1, object, at: 1 } }),
      put(COPY_PATHS.check(id, test), { version: 1, cleared: { at: 1, by: 'k' } }),
    );
  }
  await Promise.all(updates);
}
async function panel({ test = false, count = 5, now = GRANTED } = {}) {
  for (let i = 0; i < count; i++) {
    const r = await rounds(founder.idToken, { action: 'grantJudge', email: judges[i].email, name: NAMES[i], test }, now);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
}
const pileOf = async (j, test = false) => (await judging(j.idToken, { action: 'pile', test })).body.pile;
async function scoreAll(scoreOf, now = OPEN, test = false, skip = () => false) {
  const round = await get(ROUND_PATHS.round(test));
  for (const j of judges) {
    for (const [n, a] of Object.entries(round.piles[j.uid] || {})) {
      if (a.steppedAside || a.handedTo || round.scores?.[n]?.[j.uid]?.submittedAt || skip(n, j, a)) continue;
      const r = await judging(j.idToken, { action: 'submit', entryNo: n, score: scoreOf(n, j, a.kind), test }, now);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
  }
}
/** No title, writer's name or judge's name in any email; no address anywhere in the ledger. */
async function nothingLeaks(test = false) {
  for (const m of sent) {
    const all = `${m.subject}\n${m.html}\n${m.text}`;
    assert.ok(!/An Invented Title|synopsis of/.test(all), 'no title or entry text');
    for (const n of NAMES) assert.ok(!all.includes(n), 'no judge’s name');
  }
  const ledger = JSON.stringify(await get(ROUND_PATHS.judgeMail(test)) || {});
  assert.ok(!ledger.includes('@'), 'the ledger keeps the uid, never an address');
}

test('the welcome: a grant sends it at once and once, from Calvary Scribblings to the account’s address, replies to contact@', async () => {
  await panel({ count: 2 });
  for (const j of judges.slice(0, 2)) assert.deepEqual(subjects(j), ['You’re a Fifty to One judge']);
  const m = to(judges[0])[0];
  assert.equal(m.from, 'Calvary Scribblings <noreply@example.test>');
  assert.equal(m.reply_to, 'contact@calvaryscribblings.co.uk');
  assert.ok(m.text.includes('ROUND ONE OPENS: Friday 15 January 2027'));
  assert.match(m.idempotencyKey, /^fifty-to-one-judge-welcome_/);
  const t = await tick(GRANTED + 60_000);
  assert.equal(t.judges.sent, 0, 'the tick sends nothing more');
  assert.equal(sent.length, 2);
  const state = (await rounds(founder.idToken, { action: 'state' }, GRANTED + 60_000)).body;
  assert.deepEqual(state.judges.map((j) => [j.welcome.state, j.canSendWelcome]), [['sent', false], ['sent', false]]);
  await nothingLeaks();
});

test('a judge given access before FTO-3.5 gets nothing until "Send the welcome", then once; the button goes; after round one opened, no OPENS row', async () => {
  await put(ROUND_PATHS.judge(judges[0].uid), { name: NAMES[0], grantedAt: 1, grantedBy: founder.uid });
  await put(ROUND_PATHS.judge(judges[1].uid), { name: NAMES[1], grantedAt: 2, grantedBy: founder.uid });
  assert.equal((await tick(GRANTED)).judges.planned, 0, 'the deploy sends nothing');
  let state = (await rounds(founder.idToken, { action: 'state' }, GRANTED)).body;
  assert.deepEqual(state.judges.map((j) => j.canSendWelcome), [true, true], 'shown until it has gone');
  assert.equal(sent.length, 0);
  assert.equal((await rounds(founder.idToken, { action: 'sendWelcome', uid: judges[0].uid }, GRANTED)).status, 200);
  assert.deepEqual(subjects(judges[0]), ['You’re a Fifty to One judge']);
  assert.equal(to(judges[1]).length, 0);
  const again = await rounds(founder.idToken, { action: 'sendWelcome', uid: judges[0].uid }, GRANTED + 1);
  assert.deepEqual([again.status, again.body.code], [409, 'already']);
  state = again.status === 409 ? (await rounds(founder.idToken, { action: 'state' }, GRANTED + 1)).body : state;
  assert.deepEqual(state.judges.map((j) => j.canSendWelcome), [false, true]);
  // a judge welcomed once round one is open: no ROUND ONE OPENS row, no "until then"
  await put(ROUND_PATHS.round(), { state: 'open', openedAt: 1, piles: {} });
  await rounds(founder.idToken, { action: 'sendWelcome', uid: judges[1].uid }, GRANTED + 2);
  const late = to(judges[1])[0];
  assert.ok(late && !late.text.includes('ROUND ONE OPENS') && !late.text.includes('until then'));
  // only founders
  assert.equal((await rounds(judges[0].idToken, { action: 'sendWelcome', uid: judges[1].uid }, GRANTED)).status, 403);
  assert.equal(sent.length, 2);
});

test('round one is open: each judge with a pile, their own count, once; a round opened before FTO-3.5 sends nothing', async () => {
  await seed(10);
  await panel();
  sent.length = 0;
  const o = await rounds(founder.idToken, { action: 'open' });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  for (const j of judges) {
    const mine = to(j);
    assert.deepEqual(mine.map((m) => m.subject), ['Fifty to One: your round-one entries are ready']);
    const p = await pileOf(j);
    assert.ok(mine[0].text.includes(`YOUR PILE: ${p.total} ${p.total === 1 ? 'entry' : 'entries'}`), 'their own count');
    assert.ok(mine[0].text.includes('SCORES DUE: Sunday 24 January, 23:59 London time\nIf you’re in Nigeria, that’s 00:59 the next morning.'));
  }
  for (const n of [OPEN + 60_000, OPEN + 15 * 60_000, OPEN + 3_600_000]) assert.equal((await tick(n)).judges.sent, 0);
  assert.equal(sent.length, 5);
  // the same round without FTO-3.5's marker (as one opened before this deploy): nothing at all
  const r = await get(ROUND_PATHS.round());
  await put(ROUND_PATHS.judgeMail(), null);
  await put(`${ROUND_PATHS.round()}/mail`, null);
  assert.equal((await tick(OPEN + 120_000)).judges.planned, 0);
  assert.ok(r.mail === true);
  await nothingLeaks();
});

test('an entry added: a third reading, stepping aside, a hand-over (several in one email) and a tie reading, each with its due date, as the pile shows it', async () => {
  await seed(6);
  await panel({ count: 3 });
  await rounds(founder.idToken, { action: 'open' });
  sent.length = 0;
  const round = await get(ROUND_PATHS.round());
  const holders = (n) => judges.slice(0, 3).filter((j) => round.piles[j.uid]?.[n]);
  // a third reading: two scores five apart
  const [x, y] = holders('F2O-001');
  await judging(x.idToken, { action: 'submit', entryNo: 'F2O-001', score: 2 });
  await judging(y.idToken, { action: 'submit', entryNo: 'F2O-001', score: 9 });
  const third = judges.slice(0, 3).find((j) => j !== x && j !== y);
  assert.deepEqual(subjects(third), ['Fifty to One: a third reading for you (F2O-001)']);
  const tm = to(third)[0];
  assert.ok(tm.text.includes('The first two scores for F2O-001 were five or more points apart') && tm.text.includes('DUE: Tuesday 26 January, 23:59 London time'));
  assert.ok(tm.html.includes('<span style="white-space:nowrap">F2O-001</span>'));
  assert.equal((await pileOf(third)).thirds.find((i) => i.no === 'F2O-001').due, 'Tuesday 26 January');
  // stepping aside: to the judge who doesn't hold it
  const [s1] = holders('F2O-002');
  sent.length = 0;
  await judging(s1.idToken, { action: 'stepAside', entryNo: 'F2O-002' });
  const got = judges.slice(0, 3).find((j) => to(j).length);
  assert.deepEqual(subjects(got), ['Fifty to One: an entry for your pile (F2O-002)']);
  assert.ok(to(got)[0].text.includes('F2O-002 has come to you from another judge’s pile, so it’s yours to read and score.') && to(got)[0].text.includes('DUE: Sunday 24 January'));
  assert.equal(sent.length, 1);
  // a hand-over after the deadline: one email to each judge who got entries, all of theirs in it
  sent.length = 0;
  const before = await get(ROUND_PATHS.round());
  const giver = judges.slice(0, 3).find((j) => Object.entries(before.piles[j.uid] || {}).filter(([n, a]) => !a.steppedAside && !a.handedTo && !before.scores?.[n]?.[j.uid]?.submittedAt).length >= 2);
  const h = await rounds(founder.idToken, { action: 'handover', uid: giver.uid }, AFTER);
  assert.ok(h.body.moved >= 2, JSON.stringify(h.body));
  const afterR = await get(ROUND_PATHS.round());
  for (const j of judges.slice(0, 3)) {
    const handed = Object.entries(afterR.piles[j.uid] || {}).filter(([, a]) => a.kind === 'handover').map(([n]) => n).sort();
    if (!handed.length) { assert.equal(to(j).length, 0); continue; }
    assert.equal(to(j).length, 1, 'entries that came together, one email');
    const m = to(j)[0];
    assert.ok(handed.every((n) => m.text.includes(n)));
    assert.ok(m.text.includes('DUE: Tuesday 26 January, 23:59 London time'));
    assert.equal(m.subject, handed.length === 1 ? `Fifty to One: an entry for your pile (${handed[0]})` : `Fifty to One: ${['', 'one', 'two', 'three', 'four'][handed.length]} entries for your pile`);
    const p = await pileOf(j);
    for (const n of handed) assert.equal(p.toScore.find((i) => i.no === n).due, 'Tuesday 26 January', 'the pile shows the email’s date');
  }
  assert.equal((await tick(AFTER + 60_000)).judges.sent, 0, 'once');
  await nothingLeaks();
});

test('a tie reading at 25th: the tied entries’ third readers, due Wednesday 27 January; then "round one is closed" to every judge on the panel', async () => {
  await seed(27);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  await scoreAll((n) => (Number(n.slice(4)) <= 24 ? 9 : 5));
  sent.length = 0;
  const c = await rounds(founder.idToken, { action: 'close' }, AFTER);
  assert.deepEqual(c.body.tieReading, ['F2O-025', 'F2O-026', 'F2O-027']);
  const ties = (await get(ROUND_PATHS.round())).ties;
  const by = {};
  for (const [n, t] of Object.entries(ties)) (by[t.uid] ||= []).push(n);
  for (const j of judges) {
    const mine = (by[j.uid] || []).sort();
    assert.equal(to(j).length, mine.length ? 1 : 0, 'one email each, whatever its count');
    if (!mine.length) continue;
    const m = to(j)[0];
    assert.ok(m.text.includes('DUE: Wednesday 27 January, 23:59 London time'));
    assert.ok(mine.length === 1 ? m.subject === `Fifty to One: a third reading for you (${mine[0]})` && m.text.includes(`${mine[0]} needs a third reading (rule 8.3). You’ll find it at the top of your pile.`) : m.subject.endsWith('third readings for you'));
    const p = await pileOf(j);
    for (const n of mine) assert.equal(p.thirds.find((i) => i.no === n).due, 'Wednesday 27 January');
  }
  // the reminder on the 27th, to the tie readers only
  sent.length = 0;
  await tick(at('2027-01-27T09:00'));
  assert.deepEqual(judges.filter((j) => to(j).length).map((j) => j.uid).sort(), Object.keys(by).sort());
  for (const uid of Object.keys(by)) {
    const m = sent.find((x) => x.to[0] === judges.find((j) => j.uid === uid).email);
    assert.ok(by[uid].length === 1 ? m.subject === 'Fifty to One: your third reading is due' : /still to score$/.test(m.subject));
  }
  sent.length = 0;
  await scoreAll(() => 5, AFTER);
  const done = await rounds(founder.idToken, { action: 'close' }, at('2027-01-27T12:00'));
  assert.equal(done.body.round.state, 'closed');
  for (const j of judges) assert.deepEqual(subjects(j), ['Fifty to One: round one is closed — thank you']);
  assert.equal((await tick(at('2027-01-27T12:15'))).judges.sent, 0);
  await nothingLeaks();
});

test('the reminders: the first tick from 09:00 London on Thursday 21 and Sunday 24 January, to every judge still reading, once', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  // one judge scores everything
  const done = judges[2];
  const r0 = await get(ROUND_PATHS.round());
  for (const n of Object.keys(r0.piles[done.uid])) await judging(done.idToken, { action: 'submit', entryNo: n, score: 6 }, OPEN + 1);
  sent.length = 0;
  assert.equal((await tick(at('2027-01-21T08:59'))).judges.sent, 0, 'not before 09:00');
  const t = await tick(at('2027-01-21T09:07'));
  assert.equal(t.judges.sent, 4);
  assert.equal(to(done).length, 0, 'a judge with nothing left to score isn’t reminded');
  for (const j of judges.filter((x) => x !== done)) {
    const m = to(j)[0];
    const p = await pileOf(j);
    const left = p.total - p.done;
    assert.ok(m.text.includes(`STILL TO SCORE: ${left} of ${p.total}`));
    assert.ok(m.text.includes('SCORES DUE: Sunday 24 January, 23:59 London time'));
  }
  for (const n of ['2027-01-21T09:22', '2027-01-21T21:00', '2027-01-22T09:00', '2027-01-23T09:00']) assert.equal((await tick(at(n))).judges.sent, 0, n);
  assert.equal((await tick(at('2027-01-24T09:00'))).judges.sent, 4, 'Sunday 24');
  assert.equal((await tick(at('2027-01-25T09:00'))).judges.sent, 0, 'Monday: nothing due');
  await nothingLeaks();
});

test('"Remind those still reading": at once, to those still reading, at most once every 12 hours each; the admin shows who and when', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const r0 = await get(ROUND_PATHS.round());
  for (const n of Object.keys(r0.piles[judges[4].uid])) await judging(judges[4].idToken, { action: 'submit', entryNo: n, score: 6 }, OPEN + 1);
  const T = OPEN + 2 * 86_400_000;
  let s = (await rounds(founder.idToken, { action: 'state' }, T)).body;
  const reach = (st) => Object.fromEntries(st.round.reminders.map((x) => [x.uid, x.wouldReach]));
  assert.deepEqual(reach(s), Object.fromEntries(judges.map((j, i) => [j.uid, i < 4])));
  assert.ok(s.round.reminders.every((x) => x.lastAt === null));
  sent.length = 0;
  const r = await rounds(founder.idToken, { action: 'remind' }, T);
  assert.deepEqual([r.body.reminded, r.body.rested], [4, 0]);
  assert.equal(sent.length, 4);
  assert.ok(sent.every((m) => /still to score$/.test(m.subject) && m.text.includes('If you can’t finish in time, reply to this email and let us know.')));
  s = r.body;
  assert.deepEqual(reach(s), Object.fromEntries(judges.map((j) => [j.uid, false])));
  assert.ok(s.round.reminders.filter((x) => x.uid !== judges[4].uid).every((x) => x.lastAt === T && x.nextFrom === T + 12 * 3_600_000));
  // again within 12 hours: nobody
  const again = await rounds(founder.idToken, { action: 'remind' }, T + 11 * 3_600_000);
  assert.deepEqual([again.body.reminded, again.body.rested, sent.length], [0, 4, 4]);
  // 12 hours on: again
  const later = await rounds(founder.idToken, { action: 'remind' }, T + 12 * 3_600_000);
  assert.deepEqual([later.body.reminded, sent.length], [4, 8]);
  assert.equal((await tick(T + 12 * 3_600_000 + 60_000)).judges.sent, 0, 'once');
  // the 09:00 reminder steps aside for a judge reminded since 09:00 that day
  sent.length = 0;
  assert.equal((await rounds(founder.idToken, { action: 'remind' }, at('2027-01-21T09:01'))).body.reminded, 4);
  const n9 = sent.length;
  await tick(at('2027-01-21T09:15'));
  assert.equal(sent.length, n9, 'one reminder that morning, not two');
  assert.equal((await rounds(judges[0].idToken, { action: 'remind' }, T)).status, 403);
  await nothingLeaks();
});

// ── FTO-3.5b ────────────────────────────────────────────────────────────────────────────────
test('FTO-3.5b: a handed-over third reading keeps its kind, date and place; its new judge gets the third-reading email; the round closes', async () => {
  await seed(6);
  await panel({ count: 4 });
  await rounds(founder.idToken, { action: 'open' });
  const round = await get(ROUND_PATHS.round());
  const four = judges.slice(0, 4);
  const [x, y] = four.filter((j) => round.piles[j.uid]?.['F2O-001']);
  await judging(x.idToken, { action: 'submit', entryNo: 'F2O-001', score: 2 });
  await judging(y.idToken, { action: 'submit', entryNo: 'F2O-001', score: 9 });
  const thirdUid = (await get(ROUND_PATHS.third('F2O-001'))).uid;
  const reader = four.find((j) => j.uid === thirdUid);
  // everything else scored; the third reading left unscored
  await scoreAll(() => 6, OPEN, false, (n, j) => n === 'F2O-001' && j === reader);
  sent.length = 0;
  const h = await rounds(founder.idToken, { action: 'handover', uid: reader.uid }, AFTER);
  assert.equal(h.body.moved, 1, JSON.stringify(h.body));
  const to4 = four.find((j) => j !== x && j !== y && j !== reader);
  const a = (await get(ROUND_PATHS.round())).piles[to4.uid]['F2O-001'];
  assert.equal(a.kind, 'third', 'its kind kept');
  assert.equal((await get(ROUND_PATHS.third('F2O-001'))).uid, to4.uid, 'the third reading’s lock moves with it');
  assert.deepEqual(subjects(to4), ['Fifty to One: a third reading for you (F2O-001)']);
  assert.ok(to4.email && to(to4)[0].text.includes('DUE: Tuesday 26 January, 23:59 London time'));
  const p = await pileOf(to4);
  assert.deepEqual(p.thirds.map((i) => [i.no, i.kind, i.due]), [['F2O-001', 'third', 'Tuesday 26 January']], 'at the top of the pile, with its date');
  await judging(to4.idToken, { action: 'submit', entryNo: 'F2O-001', score: 5 }, AFTER);
  const c = await rounds(founder.idToken, { action: 'close' }, AFTER);
  assert.equal(c.body.round.state, 'closed', JSON.stringify(c.body).slice(0, 300));
  const row = c.body.round.result.rows.find((r) => r.no === 'F2O-001');
  assert.deepEqual([row.count, row.kinds[to4.uid]], [3, 'third'], 'it counted as the third score');
});

test('FTO-3.5b: a handed-over tie reading still counts as the tie’s reading, shows Wednesday 27 January, and closing finishes', async () => {
  await seed(27);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  await scoreAll((n) => (Number(n.slice(4)) <= 24 ? 9 : 5));
  const c1 = await rounds(founder.idToken, { action: 'close' }, AFTER);
  assert.deepEqual(c1.body.tieReading, ['F2O-025', 'F2O-026', 'F2O-027']);
  const ties = (await get(ROUND_PATHS.round())).ties;
  const no = 'F2O-025';
  const holder = judges.find((j) => j.uid === ties[no].uid);
  await scoreAll(() => 5, AFTER, false, (n, j) => n === no && j === holder);
  sent.length = 0;
  const h = await rounds(founder.idToken, { action: 'handover', uid: holder.uid }, AFTER + 60_000);
  assert.equal(h.body.moved, 1, JSON.stringify(h.body));
  const newUid = (await get(ROUND_PATHS.round())).ties[no].uid;
  assert.notEqual(newUid, holder.uid, 'the tie’s record moves with it');
  const nj = judges.find((j) => j.uid === newUid);
  assert.equal((await get(ROUND_PATHS.round())).piles[newUid][no].kind, 'tie');
  assert.deepEqual(subjects(nj), [`Fifty to One: a third reading for you (${no})`]);
  assert.ok(to(nj)[0].text.includes(`${no} needs a third reading (rule 8.3). You’ll find it at the top of your pile.`));
  assert.ok(to(nj)[0].text.includes('DUE: Wednesday 27 January, 23:59 London time'));
  assert.deepEqual((await pileOf(nj)).thirds.filter((i) => i.no === no).map((i) => i.due), ['Wednesday 27 January']);
  await judging(nj.idToken, { action: 'submit', entryNo: no, score: 5 }, AFTER + 120_000);
  const c2 = await rounds(founder.idToken, { action: 'close' }, AFTER + 180_000);
  assert.equal(c2.body.round.state, 'closed', 'closing finishes (before FTO-3.5b it waited for ever)');
  assert.deepEqual(c2.body.round.result.panel, ['F2O-025', 'F2O-026', 'F2O-027']);
});

test('FTO-3.5b: no judge gets two reminders within 12 hours, automatic or by hand, whichever comes first', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  sent.length = 0;
  // by hand first: 22:00 the night before, 11 hours before 09:00 → the 09:00 reminder skips everyone
  assert.equal((await rounds(founder.idToken, { action: 'remind' }, at('2027-01-20T22:00'))).body.reminded, 5);
  for (const n of ['2027-01-21T09:00', '2027-01-21T09:37', '2027-01-21T22:30']) assert.equal((await tick(at(n))).judges.sent, 0, n);
  assert.equal(sent.length, 5);
  // 12 hours and a minute before 09:00: the 09:00 reminder goes
  assert.equal((await rounds(founder.idToken, { action: 'remind' }, at('2027-01-23T20:59'))).body.reminded, 5);
  assert.equal((await tick(at('2027-01-24T09:00'))).judges.sent, 5);
  // automatic first: the button counts it, for 12 hours
  const r1 = await rounds(founder.idToken, { action: 'remind' }, at('2027-01-24T15:00'));
  assert.deepEqual([r1.body.reminded, r1.body.rested], [0, 5]);
  assert.ok(r1.body.round.reminders.every((x) => x.lastAt === at('2027-01-24T09:00') && x.wouldReach === false));
  assert.equal((await rounds(founder.idToken, { action: 'remind' }, at('2027-01-24T20:59'))).body.reminded, 0);
  assert.equal((await rounds(founder.idToken, { action: 'remind' }, at('2027-01-24T21:00'))).body.reminded, 5);
  // every pair of reminders to one judge at least 12 hours apart
  for (const j of judges) {
    const times = Object.entries(await get(ROUND_PATHS.judgeMail())).filter(([k, r]) => k.startsWith(`remind_${j.uid}_`) && r.state === 'sent').map(([, r]) => r.sentAt).sort((a, b) => a - b);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 12 * 3_600_000, `${times[i]} - ${times[i - 1]}`);
  }
});

test('sent once under retry: a failed send is retried by the tick and delivered once; a timed-out one isn’t delivered twice', async () => {
  await seed(6);
  faults.resend = 503;
  await panel({ count: 3 });
  assert.equal(sent.length, 0);
  const led = await get(ROUND_PATHS.judgeMail());
  assert.ok(Object.values(led).every((r) => r.state === 'failed' && r.why === 'resend_503'));
  faults.resend = 'timeout';
  assert.equal((await tick(GRANTED + 60_000)).judges.failed, 3);
  faults.resend = null;
  // a send Resend took but whose answer never came back: the retry carries the same key
  const t = await tick(GRANTED + 120_000);
  assert.deepEqual([t.judges.sent, sent.length], [3, 3]);
  assert.equal((await tick(GRANTED + 180_000)).judges.sent, 0);
  for (const j of judges.slice(0, 3)) {
    const keys = attempts.filter((a) => a.to?.[0] === j.email).map((a) => a.idempotencyKey);
    assert.equal(new Set(keys).size, 1, 'one key for every attempt');
  }
  // six attempts, or 23 hours: given up
  faults.resend = 500;
  await rounds(founder.idToken, { action: 'grantJudge', email: judges[3].email, name: NAMES[3] }, GRANTED);
  for (let i = 1; i <= 6; i++) await tick(GRANTED + i * 60_000);
  const rec = Object.entries(await get(ROUND_PATHS.judgeMail())).find(([k]) => k.includes(judges[3].uid))[1];
  assert.equal(rec.state, 'gave_up');
  faults.resend = null;
  const s = (await rounds(founder.idToken, { action: 'state' }, GRANTED + 600_000)).body;
  assert.equal(s.judges.find((j) => j.uid === judges[3].uid).canSendWelcome, true, 'given up: the button is back');
});

test('nothing to a judge who has been removed, or about an entry that has left the round', async () => {
  await seed(6);
  await panel({ count: 4 });
  sent.length = 0;
  faults.resend = 503;
  await rounds(founder.idToken, { action: 'open' });
  faults.resend = null;
  // removed before the retry
  assert.equal((await rounds(founder.idToken, { action: 'removeJudge', uid: judges[3].uid })).status, 409, 'holding entries');
  await put(ROUND_PATHS.judge(judges[3].uid), null);
  const t = await tick(OPEN + 60_000);
  assert.equal(t.judges.void, 1);
  assert.equal(to(judges[3]).length, 0);
  // an entry ruled ineligible before its email goes
  const round = await get(ROUND_PATHS.round());
  const holders = judges.slice(0, 3).filter((j) => round.piles[j.uid]?.['F2O-005']);
  sent.length = 0;
  faults.resend = 503;
  await judging(holders[0].idToken, { action: 'stepAside', entryNo: 'F2O-005' });
  faults.resend = null;
  await put(`${FTO_PATHS.entry('F2O-005')}/eligibility`, { status: 'ineligible', at: 2, reason: 'length' });
  const t2 = await tick(OPEN + 120_000);
  assert.equal(t2.judges.void, 1);
  assert.equal(sent.length, 0);
});

test('the test round: the same emails to test judges only, "[Test] " first, the test room’s link; no automatic reminders; the button works', async () => {
  await seed(6, { test: true });
  await seed(3);
  await panel({ test: true, count: 3 });
  for (const j of judges.slice(0, 3)) assert.deepEqual(subjects(j), ['[Test] You’re a Fifty to One judge']);
  assert.ok(to(judges[0])[0].html.includes('https://calvaryscribblings.co.uk/fifty-to-one/judging?test=1'));
  sent.length = 0;
  const when = ROUND_ONE_OPENS_MS - 30 * 86_400_000;
  assert.equal((await rounds(founder.idToken, { action: 'open', test: true }, when)).status, 200);
  for (const j of judges.slice(0, 3)) assert.deepEqual(subjects(j), ['[Test] Fifty to One: your round-one entries are ready']);
  assert.ok(to(judges[0])[0].text.includes('SCORES DUE: Sunday 24 January'), 'the real round’s dates');
  assert.equal(to(judges[3]).length + to(judges[4]).length, 0);
  sent.length = 0;
  for (const n of ['2027-01-21T09:00', '2027-01-24T09:30', '2027-01-26T09:00']) await tick(at(n));
  assert.equal(sent.length, 0, 'no automatic reminders in the test round');
  const r = await rounds(founder.idToken, { action: 'remind', test: true }, when + 60_000);
  assert.equal(r.body.reminded, 3);
  assert.ok(sent.every((m) => m.subject.startsWith('[Test] Fifty to One: ') && m.idempotencyKey.startsWith('fifty-to-one-judge-test-')));
  assert.equal(await get(ROUND_PATHS.judgeMail(false)), null, 'the real ledger untouched');
  await nothingLeaks(true);
});

test('logs carry counts only, and nothing reached outside the emulators', async () => {
  const lines = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(orig)) console[k] = (...a) => { lines.push(a.join(' ')); };
  try {
    await seed(6);
    faults.resend = 503;
    await panel({ count: 3 });
    await rounds(founder.idToken, { action: 'open' });
    faults.resend = null;
    await tick(OPEN + 60_000);
  } finally { Object.assign(console, orig); }
  const all = lines.join('\n');
  for (const j of judges) { assert.ok(!all.includes(j.email)); assert.ok(!all.includes(j.uid)); }
  assert.ok(!/F2O-\d{3}|An Invented Title|@/.test(all));
  assert.deepEqual(refused, []);
});
