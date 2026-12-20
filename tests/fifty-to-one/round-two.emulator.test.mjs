// FTO-4.1 — round two (25 to ten, rules 8.4 and 8.7) and the panel's ties, run FOR REAL through the
// Functions against the Auth, database and Storage emulators (demo-calvary-fto), Resend stubbed
// (harness.mjs: it records, sends nothing). The clock is injected. Nothing reaches production.
//
//   · opening only once round one's result is final (closed, and any tie settled by the panel), from
//     00:00 on Friday 29 January, with every longlisted entry's judges' copy still cleared
//   · every judge gets every longlisted entry, bar any they stepped aside on in round one
//   · the room: round two's words, the first 15,000 words, due Thursday 18 February
//   · marks: the average of the judges who scored it, compared exactly; a step-aside brings no
//     replacement
//   · closing from 00:00 on Friday 19 February: every score in; or with the scores that are in when
//     every entry has three, and its refusal below three
//   · the panel's ties: at 25th in round one and at 10th in round two, recorded, and the result settling
//   · round two's emails: open, the 09:00 reminders on 15 and 18 February, the button and its 12 hours,
//     closed; the test round with "[Test] " and no automatic reminders
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleRounds } from '../../functions/api/fifty-to-one/rounds.js';
import { handleJudging } from '../../functions/api/fifty-to-one/judging.js';
import { handleMailTick } from '../../functions/api/fifty-to-one/mail-tick.js';
import { FTO_PATHS, KEEPER_PATHS, ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS } from '../../app/lib/fiftyToOneJudging.js';
import {
  ROUND_PATHS, ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS, ROUND_TWO_OPENS_MS, ROUND_TWO_CLOSE_FROM_MS,
} from '../../app/lib/fiftyToOneRounds.js';
import { londonWallToUtcMs } from '../../app/lib/londonTime.js';
import { cutsFor } from '../../scripts/fifty-to-one/names-check.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, sent, attempts, faults } from './harness.mjs';

const OPEN1 = ROUND_ONE_OPENS_MS + 3_600_000;           // Friday 15 January, 01:00
const AFTER1 = ROUND_ONE_DEADLINE_MS + 3_600_000;       // Monday 25 January, 01:00
const OPEN2 = ROUND_TWO_OPENS_MS + 10 * 3_600_000;      // Friday 29 January, 10:00
const CLOSE2 = ROUND_TWO_CLOSE_FROM_MS + 3_600_000;     // Friday 19 February, 01:00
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

const pending = [];
const flush = async () => { while (pending.length) await pending.shift(); };
const call = (handler, path) => async (token, body = {}, now = OPEN2) => {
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
const no = (i, test = false) => `${test ? 'T' : 'F2O'}-${String(i).padStart(3, '0')}`;
const num = (n) => Number(n.slice(-3));
const to = (j) => sent.filter((m) => m.to?.[0] === j.email);
const subjects = (j) => to(j).map((m) => m.subject);
const logActions = async () => Object.values((await get(KEEPER_PATHS.log)) || {}).map((l) => `${l.action}${l.target ? ` ${l.target}` : ''}`);

/** n entries ready for judging; each judges' copy 20,000 words, so both cuts fall inside it. */
async function seed(n, { test = false } = {}) {
  const updates = [];
  for (let i = 1; i <= n; i++) {
    const id = no(i, test);
    const paragraphs = [{ k: 'h', runs: [{ t: 'Chapter One' }] }, ...Array.from({ length: 200 }, (_, k) => ({ k: 'p', runs: [{ t: `${id}-p${k} ${'word '.repeat(99).trim()}` }] }))];
    const judgesCopy = { v: 1, words: 20_002, synopsis: `The synopsis of ${id}.`, paragraphs, cuts: cutsFor(paragraphs) };
    const object = `${test ? 'test/' : ''}copies/${id}/judges-v1.json`;
    const r = await fetch(`${STORAGE}/upload/storage/v1/b/${ENTRIES_BUCKET}/o?uploadType=media&name=${encodeURIComponent(object)}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(judgesCopy) });
    assert.ok(r.ok);
    updates.push(
      put(test ? FTO_PATHS.testEntry(id) : FTO_PATHS.entry(id), { state: 'standing', title: `An Invented Title ${i}`, wordCount: 72000, eligibility: { status: 'eligible', at: 1 } }),
      put(COPY_PATHS.copy(id, test), { state: 'made', words: judgesCopy.words, judges: { version: 1, object, at: 1 } }),
      put(COPY_PATHS.check(id, test), { version: 1, cleared: { at: 1, by: 'k' } }),
    );
  }
  await Promise.all(updates);
}
async function panel({ test = false, now = OPEN1 - 86_400_000 } = {}) {
  for (let i = 0; i < 5; i++) {
    const r = await rounds(founder.idToken, { action: 'grantJudge', email: judges[i].email, name: NAMES[i], test }, now);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
}
/** Every live assignment in a round still to score, scored from a table (skip: leave some out). */
async function scoreAll(id, scoreOf, now, { test = false, skip = () => false } = {}) {
  const round = await get(ROUND_PATHS.roundIn(id, test));
  for (const j of judges) {
    for (const [n, a] of Object.entries(round.piles[j.uid] || {})) {
      if (a.steppedAside || a.handedTo || round.scores?.[n]?.[j.uid]?.submittedAt || skip(n, j)) continue;
      const r = await judging(j.idToken, { action: 'submit', entryNo: n, score: scoreOf(n, j), test }, now);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
  }
}
/** Round one, opened, scored and closed: entries 1–25 score 9, the rest 3 (no tie, no third read). */
async function roundOne({ n = 27, test = false, score = (x) => (num(x) <= 25 ? 9 : 3), before: hook } = {}) {
  await seed(n, { test });
  await panel({ test });
  assert.equal((await rounds(founder.idToken, { action: 'open', test }, OPEN1)).status, 200);
  if (hook) await hook();
  await scoreAll('one', score, OPEN1, { test });
  const c = await rounds(founder.idToken, { action: 'close', test }, AFTER1);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  return c.body;
}
const openTwo = (now = OPEN2, test = false) => rounds(founder.idToken, { action: 'open', round: 'two', test }, now);
const pileOf = async (j, test = false, now = OPEN2) => (await judging(j.idToken, { action: 'pile', test }, now)).body;
const allNos = (p) => [...p.thirds, ...p.toScore, ...p.scored].map((i) => i.no);

test('opening round two: only once round one is final, from 00:00 on 29 January, copies still cleared; every judge gets every longlisted entry, bar round-one step-asides', async () => {
  let stepper, stepped;
  await seed(27);
  await panel();
  assert.ok((await openTwo()).body.blockers.includes('round_one_not_final'), 'round one not even open');
  await rounds(founder.idToken, { action: 'open' }, OPEN1);
  // a judge steps aside on an entry in round one: it never reaches them again
  const r1 = await get(ROUND_PATHS.round());
  stepped = 'F2O-001';
  stepper = judges.find((j) => r1.piles[j.uid]?.[stepped]);
  assert.equal((await judging(stepper.idToken, { action: 'stepAside', entryNo: stepped }, OPEN1)).status, 200);
  await scoreAll('one', (x) => (num(x) <= 25 ? 9 : 3), OPEN1);
  assert.deepEqual((await openTwo()).body.blockers, ['round_one_not_final'], 'round one open, not closed');
  assert.equal((await rounds(founder.idToken, { action: 'close' }, AFTER1)).status, 200);
  // the date
  assert.deepEqual((await openTwo(ROUND_TWO_OPENS_MS - 1)).body.blockers, ['not_yet']);
  // a longlisted entry's copy reopened by the keeper holds it; one not longlisted doesn't
  await put(`${COPY_PATHS.check('F2O-007')}/cleared`, null);
  await put(`${COPY_PATHS.check('F2O-027')}/cleared`, null);
  const s = await rounds(founder.idToken, { action: 'state' }, ROUND_TWO_OPENS_MS);
  assert.deepEqual(s.body.openTwoBlockers, ['not_all_cleared']);
  // the copy edited since it was cleared (a new version): not current, so still held
  await put(COPY_PATHS.check('F2O-007'), { version: 2, cleared: { at: 2, by: 'k' } });
  assert.deepEqual((await openTwo(ROUND_TWO_OPENS_MS)).body.blockers, ['not_all_cleared']);
  await put(COPY_PATHS.check('F2O-007'), { version: 1, cleared: { at: 3, by: 'k' } });
  const o = await openTwo(ROUND_TWO_OPENS_MS);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const two = await get(ROUND_PATHS.roundIn('two'));
  assert.equal(Object.keys(two.entries).length, 25);
  assert.ok(!two.entries['F2O-026'] && !two.entries['F2O-027']);
  for (const j of judges) {
    const mine = Object.keys(two.piles[j.uid]).sort();
    if (j === stepper) assert.deepEqual([mine.length, mine.includes(stepped)], [24, false], 'stepped aside in round one: never in their pile');
    else assert.equal(mine.length, 25);
  }
  assert.equal((await openTwo(ROUND_TWO_OPENS_MS)).body.blockers.includes('already_open'), true);
  assert.equal((await rounds(judges[0].idToken, { action: 'open', round: 'two' })).status, 403, 'founders only');
  assert.ok((await logActions()).includes('round_two:open'));
  // the room is round two's now
  const p = await pileOf(stepper);
  assert.deepEqual([p.round.id, p.round.name, p.round.cut, p.round.due, p.round.dueLong], ['two', 'Round two', 15000, 'Thursday 18 February', '23:59 London time on Thursday 18 February']);
  assert.ok(!allNos(p.pile).includes(stepped));
  assert.equal((await judging(stepper.idToken, { action: 'read', entryNo: stepped })).body.code, 'not_yours');
  const r = await judging(stepper.idToken, { action: 'read', entryNo: 'F2O-002' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.endsAt, r.body.paragraphs.length, r.body.due, r.body.round.name], [15000, 151, 'Thursday 18 February', 'Round two'], 'the heading and the first 150 paragraphs: 15,000 words');
  assert.ok(!JSON.stringify(r.body).includes('F2O-002-p150 '), 'not a word past the cut');
  // round two has no hand-overs
  assert.equal((await rounds(founder.idToken, { action: 'handover', round: 'two', uid: judges[0].uid }, CLOSE2)).body.code, 'no_handover');
});

test('a tie at 25th left for the panel: round two waits; the panel’s choice is recorded, with who and when, and the result settles', async () => {
  await seed(27);
  await panel();
  await rounds(founder.idToken, { action: 'open' }, OPEN1);
  await scoreAll('one', (x) => (num(x) <= 24 ? 9 : 5), OPEN1);
  assert.deepEqual((await rounds(founder.idToken, { action: 'close' }, AFTER1)).body.tieReading, ['F2O-025', 'F2O-026', 'F2O-027']);
  await scoreAll('one', () => 5, AFTER1);
  const c = await rounds(founder.idToken, { action: 'close' }, AFTER1);
  const res = c.body.round.result;
  assert.deepEqual([res.longlist.length, res.panel, res.pending, res.final], [24, ['F2O-025', 'F2O-026', 'F2O-027'], ['F2O-025', 'F2O-026', 'F2O-027'], false]);
  assert.deepEqual((await openTwo()).body.blockers, ['round_one_not_final']);
  // refusals: the wrong count, an entry outside the tie, twice the same, a judge
  const rec = (nos, who = founder) => rounds(who.idToken, { action: 'recordPanel', round: 'one', nos }, AFTER1 + 86_400_000);
  assert.deepEqual([(await rec(['F2O-025', 'F2O-026'])).body.code, (await rec(['F2O-025', 'F2O-026'])).body.places], ['places', 1]);
  assert.equal((await rec(['F2O-001'])).body.code, 'not_in_tie');
  assert.equal((await rec(['F2O-025', 'F2O-025'])).body.code, 'not_in_tie');
  assert.equal((await rec(['F2O-026'], judges[0])).status, 403);
  assert.equal((await rounds(founder.idToken, { action: 'recordPanel', round: 'two', nos: ['F2O-026'] }, AFTER1)).body.code, 'no_tie');
  const ok = await rec(['F2O-026']);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const settled = ok.body.round.result;
  assert.equal(settled.longlist.length, 25);
  assert.ok(settled.longlist.includes('F2O-026'));
  assert.deepEqual([settled.final, settled.pending], [true, []]);
  assert.deepEqual(settled.panelChoice, { nos: ['F2O-026'], by: founder.uid, at: AFTER1 + 86_400_000 });
  const kinds = Object.fromEntries(settled.rows.map((x) => [x.no, [x.result, !!x.byPanel]]));
  assert.deepEqual([kinds['F2O-025'], kinds['F2O-026'], kinds['F2O-027'], kinds['F2O-001']], [['out', true], ['longlist', true], ['out', true], ['longlist', false]]);
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-026')}/result`), { stage: 'longlist', published: false });
  assert.equal(await get(`${FTO_PATHS.entry('F2O-025')}/result`), null);
  assert.equal((await rec(['F2O-025'])).body.code, 'recorded', 'recorded once');
  assert.equal((await rec(['F2O-026'])).body.code, 'recorded', 'and settled');
  assert.ok((await logActions()).includes('round:panel'));
  // now round two opens, with the panel's choice in it
  assert.equal((await openTwo()).status, 200);
  assert.ok((await get(ROUND_PATHS.roundIn('two'))).entries['F2O-026']);
});

test('marks: the average of the judges who scored it, compared exactly; a step-aside in round two brings no replacement; closing from 00:00 on 19 February', async () => {
  await roundOne();
  await openTwo();
  const [j0] = judges;
  // judge 0 steps aside on F2O-011: no one takes it on
  const before2 = await get(ROUND_PATHS.roundIn('two'));
  const s = await judging(j0.idToken, { action: 'stepAside', entryNo: 'F2O-011' });
  assert.equal(s.status, 200);
  const after2 = await get(ROUND_PATHS.roundIn('two'));
  assert.equal(after2.piles[j0.uid]['F2O-011'].steppedAside, OPEN2);
  assert.equal(Object.values(after2.piles).filter((p) => p['F2O-011'] && !p['F2O-011'].steppedAside).length, 4, 'the other four, no replacement');
  for (const j of judges.slice(1)) assert.deepEqual(Object.keys(after2.piles[j.uid]).sort(), Object.keys(before2.piles[j.uid]).sort());
  assert.ok(!allNos((await pileOf(j0)).pile).includes('F2O-011'));
  assert.equal(await get(`${ROUND_PATHS.roundIn('two')}/unassigned`), null);
  // F2O-010: 7, 7, 7, 7, 6 = 34 / 5 = 6.8. F2O-011: 7, 7, 7, 6 = 27 / 4 = 6.75 — both shown 6.8,
  // compared exactly: F2O-010 tenth, F2O-011 eleventh
  const table = (n, j) => {
    const k = judges.indexOf(j);
    if (num(n) <= 9) return 9;
    if (n === 'F2O-010') return k === 4 ? 6 : 7;
    if (n === 'F2O-011') return k === 4 ? 6 : 7;
    return 3;
  };
  await scoreAll('two', table, OPEN2 + 1000);
  assert.equal((await rounds(founder.idToken, { action: 'close', round: 'two' }, ROUND_TWO_CLOSE_FROM_MS - 1)).body.code, 'not_yet');
  const c = await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const res = c.body.roundTwo.result;
  assert.deepEqual(res.shortlist, ['F2O-001', 'F2O-002', 'F2O-003', 'F2O-004', 'F2O-005', 'F2O-006', 'F2O-007', 'F2O-008', 'F2O-009', 'F2O-010']);
  assert.deepEqual([res.panel, res.final, !!res.withScoresIn], [[], true, false]);
  const row = (n) => res.rows.find((x) => x.no === n);
  assert.deepEqual([row('F2O-010').mark, row('F2O-010').place, row('F2O-010').count, row('F2O-010').result], ['6.80', '10', 5, 'shortlist']);
  assert.deepEqual([row('F2O-011').mark, row('F2O-011').place, row('F2O-011').count, row('F2O-011').result], ['6.75', '11', 4, 'out']);
  assert.equal(row('F2O-011').scores[j0.uid], undefined, 'no score from the judge who stepped aside');
  assert.equal(res.rows.length, 25);
  // the record, and every judge's own scores for the founders
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-010')}/result`), { stage: 'shortlist', published: false });
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-011')}/result`), { stage: 'longlist', published: false });
  for (const j of judges) assert.ok(res.rows.some((x) => x.scores[j.uid] !== undefined));
  // judges see none of it, and the room takes nothing more
  const jp = await pileOf(judges[1], false, CLOSE2);
  assert.ok(!/shortlist|"mark"|"place"/.test(JSON.stringify(jp)));
  assert.equal((await judging(judges[1].idToken, { action: 'save', entryNo: 'F2O-001', note: 'x' }, CLOSE2)).body.code, 'closed');
  assert.equal((await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2)).body.code, 'closed');
  assert.ok((await logActions()).includes('round_two:close'));
});

test('closing with a judge unfinished: with three scores on every entry it closes on the scores that are in; below three it waits', async () => {
  await roundOne();
  await openTwo();
  const [, , j2, j3, j4] = judges;
  // judges 0 and 1 finish; 2 and 3 leave F2O-005; 4 scores nothing — F2O-005 has two scores
  await scoreAll('two', (n) => (num(n) <= 10 ? 8 : 4), OPEN2 + 1000, { skip: (n, j) => j === j4 || ((j === j2 || j === j3) && n === 'F2O-005') });
  const s = await rounds(founder.idToken, { action: 'state' }, CLOSE2);
  assert.deepEqual([s.body.roundTwo.allIn, s.body.roundTwo.threeEach, s.body.roundTwo.canClose], [false, false, false]);
  assert.deepEqual([(await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2)).status, (await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2)).body.code], [409, 'too_few_scores']);
  assert.equal((await get(ROUND_PATHS.roundIn('two'))).state, 'open', 'the round waits');
  // a third score on F2O-005: every entry has three
  assert.equal((await judging(j3.idToken, { action: 'submit', entryNo: 'F2O-005', score: 8 }, CLOSE2)).status, 200);
  const s2 = await rounds(founder.idToken, { action: 'state' }, CLOSE2);
  assert.deepEqual([s2.body.roundTwo.allIn, s2.body.roundTwo.threeEach, s2.body.roundTwo.canClose], [false, true, true]);
  const c = await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const res = c.body.roundTwo.result;
  assert.equal(res.withScoresIn, true);
  assert.equal(res.shortlist.length, 10);
  assert.ok(res.rows.every((x) => x.count >= 3 && x.scores[j4.uid] === undefined));
  // the judge who hadn't finished can't add a score now
  assert.equal((await judging(j4.idToken, { action: 'submit', entryNo: 'F2O-001', score: 9 }, CLOSE2)).body.code, 'closed');
});

test('a tie at 10th goes to the panel; its choice is recorded and the shortlist settles', async () => {
  await roundOne();
  await openTwo();
  await scoreAll('two', (n) => (num(n) <= 8 ? 9 : num(n) <= 12 ? 6 : 3), OPEN2 + 1000);
  const c = await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2);
  const res = c.body.roundTwo.result;
  assert.deepEqual([res.shortlist.length, res.panel, res.final], [8, ['F2O-009', 'F2O-010', 'F2O-011', 'F2O-012'], false]);
  assert.ok(res.rows.filter((x) => res.panel.includes(x.no)).every((x) => x.result === 'panel' && x.place === '9='));
  for (const n of res.panel) assert.deepEqual(await get(`${FTO_PATHS.entry(n)}/result`), { stage: 'longlist', published: false }, 'not shortlisted yet');
  const rec = (nos) => rounds(founder.idToken, { action: 'recordPanel', round: 'two', nos }, CLOSE2 + 3_600_000);
  assert.deepEqual([(await rec(['F2O-009'])).body.code, (await rec(['F2O-009'])).body.places], ['places', 2]);
  const ok = await rec(['F2O-012', 'F2O-010']);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const s = ok.body.roundTwo.result;
  assert.deepEqual([s.shortlist.length, s.final, s.panelChoice.nos, s.panelChoice.by], [10, true, ['F2O-010', 'F2O-012'], founder.uid]);
  const kinds = Object.fromEntries(s.rows.map((x) => [x.no, x.result]));
  assert.deepEqual([kinds['F2O-009'], kinds['F2O-010'], kinds['F2O-011'], kinds['F2O-012']], ['out', 'shortlist', 'out', 'shortlist']);
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-012')}/result`), { stage: 'shortlist', published: false });
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-011')}/result`), { stage: 'longlist', published: false });
  assert.ok((await logActions()).includes('round_two:panel'));
});

test('round two’s emails: open to each judge with their count; 09:00 reminders on 15 and 18 February; the button and its 12 hours; closed to every judge — no title, no name', async () => {
  let stepper;
  await roundOne({
    before: async () => {
      const r1 = await get(ROUND_PATHS.round());
      stepper = judges.find((j) => r1.piles[j.uid]?.['F2O-001']);
      await judging(stepper.idToken, { action: 'stepAside', entryNo: 'F2O-001' }, OPEN1);
    },
  });
  sent.length = 0;
  await openTwo();
  for (const j of judges) {
    assert.deepEqual(subjects(j), ['Fifty to One: your round-two entries are ready']);
    const m = to(j)[0];
    assert.ok(m.text.startsWith('FIFTY TO ONE · ROUND TWO\n\nYour entries are ready to read.\n\nRound two of Fifty to One is open.'));
    assert.ok(m.text.includes(`YOUR PILE: ${j === stepper ? 24 : 25} entries\nSCORES DUE: Thursday 18 February, 23:59 London time\nIf you’re in Nigeria, that’s 00:59 the next morning.`));
    assert.ok(m.text.includes('press ‘I recognise this entry’ before you score it, and its mark will come from the other judges alone.'));
    assert.match(m.idempotencyKey, /^fifty-to-one-judge-two_open_/);
  }
  assert.equal((await tick(OPEN2 + 600_000)).judges.sent, 0, 'sent once, from the action');
  // judge 0 scores all but one; judge 1 all; the others none
  const [j0, j1, j2] = judges.filter((j) => j !== stepper);
  await scoreAll('two', () => 7, OPEN2 + 1000, { skip: (n, j) => !(j === j0 || j === j1) || (j === j0 && n === 'F2O-025') });
  sent.length = 0;
  // Monday 15 February: nothing before 09:00, then every judge with entries still to score
  assert.equal((await tick(at('2027-02-15T08:59'))).judges.sent, 0);
  await tick(at('2027-02-15T09:05'));
  assert.deepEqual(subjects(j0), ['Fifty to One: one entry still to score']);
  assert.ok(to(j0)[0].text.includes('A reminder that round two’s scores are due soon. You’ve scored 24 of your 25 entries — thank you — and one is still to go.'));
  assert.ok(to(j0)[0].text.includes('STILL TO SCORE: 1 of 25\nSCORES DUE: Thursday 18 February, 23:59 London time'));
  assert.deepEqual(subjects(j1), [], 'nothing left to score');
  assert.deepEqual(subjects(j2), ['Fifty to One: 25 entries still to score']);
  assert.ok(to(j2)[0].text.includes('Twenty-five entries still to score.\n\nA reminder that round two’s scores are due soon. All 25 of your entries are still to go.'));
  assert.ok(to(j2)[0].text.startsWith('FIFTY TO ONE · ROUND TWO'));
  assert.deepEqual(subjects(stepper), ['Fifty to One: 24 entries still to score']);
  // the button: not within 12 hours of the 09:00 reminder; then once more
  sent.length = 0;
  const early = await rounds(founder.idToken, { action: 'remind', round: 'two' }, at('2027-02-15T20:59'));
  assert.deepEqual([early.body.reminded, early.body.rested], [0, 4]);
  const st = await rounds(founder.idToken, { action: 'state' }, at('2027-02-15T20:59'));
  assert.deepEqual(st.body.roundTwo.reminders.filter((x) => x.left).map((x) => x.nextFrom !== null), [true, true, true, true]);
  const late = await rounds(founder.idToken, { action: 'remind', round: 'two' }, at('2027-02-15T21:10'));
  assert.deepEqual([late.body.reminded, sent.length], [4, 4]);
  assert.ok(sent.every((m) => /^fifty-to-one-judge-two_remind_[^_]+_h\d+$/.test(m.idempotencyKey)));
  // Thursday 18 February at 09:00: more than 12 hours since, so it goes
  sent.length = 0;
  await tick(at('2027-02-18T09:01'));
  assert.equal(sent.length, 4);
  assert.equal((await tick(at('2027-02-18T09:16'))).judges.sent, 0, 'once');
  // everyone finishes; it closes; every judge on the panel hears
  await scoreAll('two', () => 7, at('2027-02-18T12:00'));
  sent.length = 0;
  assert.equal((await rounds(founder.idToken, { action: 'close', round: 'two' }, CLOSE2)).status, 200);
  for (const j of judges) {
    assert.deepEqual(subjects(j), ['Fifty to One: round two is closed — thank you']);
    const t = to(j)[0].text;
    assert.ok(t.startsWith('FIFTY TO ONE · ROUND TWO\n\nRound two is closed.\n\nThank you.\n\nFriday 19 February · Round three opens\nThursday 25 February · The shortlist of ten is announced\nThursday 18 March · Round-three rankings are due\n\nIn round three, all five judges read the ten shortlisted novels in full and rank them from one to ten. We’ll email you when your round-three novels are ready.'), t.slice(0, 400));
    assert.ok(!t.includes('OPEN THE JUDGING ROOM'));
  }
  for (const m of sent.concat(attempts)) {
    const all = `${m.subject}\n${m.html}\n${m.text}`;
    assert.ok(!/An Invented Title|synopsis of/.test(all), 'no title or entry text');
    for (const n of NAMES) assert.ok(!all.includes(n), 'no judge’s name');
  }
  assert.ok(!JSON.stringify(await get(ROUND_PATHS.judgeMail()) || {}).includes('@'));
});

test('nothing for a judge removed, or about an entry that has left round two; the test round has "[Test] ", no automatic reminders, and its button works', async () => {
  await roundOne({ test: true, n: 12, score: (x) => (num(x) <= 11 ? 9 : 3) });
  sent.length = 0;
  const o = await openTwo(at('2027-01-26T10:00'), true);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal(await get(ROUND_PATHS.roundIn('two')), null, 'the real round untouched');
  for (const j of judges) assert.deepEqual(subjects(j), ['[Test] Fifty to One: your round-two entries are ready']);
  assert.ok(to(judges[0])[0].text.includes('YOUR PILE: 12 entries'), 'all 12 longlisted: fewer than 25');
  assert.ok(to(judges[0])[0].text.includes('?test=1'));
  // no automatic reminders: the test round has no dates
  sent.length = 0;
  await tick(at('2027-02-15T09:05'));
  assert.equal(sent.length, 0);
  // two entries leave (withdrawn): no reminder mentions them, the count drops
  await put(`${FTO_PATHS.testEntry('T-011')}/state`, 'withdrawn');
  await put(`${FTO_PATHS.testEntry('T-012')}/state`, 'withdrawn');
  const r = await rounds(founder.idToken, { action: 'remind', round: 'two', test: true }, at('2027-01-26T11:00'));
  assert.equal(r.body.reminded, 5);
  for (const j of judges) {
    assert.deepEqual(subjects(j), ['[Test] Fifty to One: ten entries still to score']);
    assert.ok(!/T-011|T-012/.test(to(j)[0].text));
    assert.ok(to(j)[0].text.includes('All ten of your entries are still to go.'));
  }
  // closes in the test round at any time; a judge removed after round two hears nothing more
  await scoreAll('two', () => 6, at('2027-01-26T12:00'), { test: true, skip: (n) => n === 'T-011' || n === 'T-012' });
  sent.length = 0;
  const c = await rounds(founder.idToken, { action: 'close', round: 'two', test: true }, at('2027-01-26T13:00'));
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(sent.filter((m) => m.subject === '[Test] Fifty to One: round two is closed — thank you').length, 5);
  assert.deepEqual(await get(`${FTO_PATHS.testEntry('T-001')}/result`), { stage: 'shortlist', published: false });
  assert.equal((await rounds(founder.idToken, { action: 'removeJudge', uid: judges[4].uid, test: true }, at('2027-01-26T13:05'))).status, 200);
  sent.length = 0;
  await tick(at('2027-01-26T13:10'));
  assert.equal(to(judges[4]).length, 0);
});

test('a judge holding round-two entries can’t be removed mid-round', async () => {
  await roundOne();
  await openTwo();
  const r = await rounds(founder.idToken, { action: 'removeJudge', uid: judges[2].uid }, OPEN2 + 1000);
  assert.deepEqual([r.status, r.body.code], [409, 'holding']);
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
