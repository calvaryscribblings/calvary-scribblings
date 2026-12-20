// FTO-3.2 — the judging room and round one, run FOR REAL against the Auth, database and Storage
// emulators (demo-calvary-fto), the clock injected around 15, 24 and 25 January 2027. Nothing reaches
// production.
//
//   · granting judges, and its refusals (the names keeper, an unknown or unconfirmed email); a judge
//     can't be made names keeper
//   · opening: the date, eligibility, cleared copies; the share-out
//   · the pile and the reading view by role; another judge's entry refused; the judges' copy only, only
//     while cleared, cut at 5,000 words
//   · scoring: the note, submitting, locking; stepping aside and its reassignment
//   · third reads at a gap of five; scores sealed from founders while open
//   · handing over after the deadline; an entry leaving the piles mid-round
//   · closing: the times, the marks, the 25, a tie at 25th to a third reading, a tie left for the panel
//   · founders see every judge's scores once closed, judges never
//   · the test round kept apart, and cleared with the test entries
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleRounds } from '../../functions/api/fifty-to-one/rounds.js';
import { handleJudging } from '../../functions/api/fifty-to-one/judging.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { clearTestEntries } from '../../functions/api/fifty-to-one/_house.js';
import { FTO_PATHS, KEEPER_PATHS, ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS } from '../../app/lib/fiftyToOneJudging.js';
import { ROUND_PATHS, ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS } from '../../app/lib/fiftyToOneRounds.js';
import { cutsFor } from '../../scripts/fifty-to-one/names-check.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects } from './harness.mjs';

const OPEN = ROUND_ONE_OPENS_MS + 3_600_000;           // Friday 15 January, 01:00
const AFTER = ROUND_ONE_DEADLINE_MS + 3_600_000;       // Monday 25 January, 01:00
let founder, keeper, judges, stranger;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  keeper = await tokenFor();
  stranger = await tokenFor();
  judges = [];
  for (let i = 0; i < 5; i++) judges.push(await tokenFor());
});
after(() => clearAccounts());

const call = (handler, path) => async (token, body = {}, now = OPEN) => {
  const res = await handler({ env: ENV, request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
  return { status: res.status, body: await res.json() };
};
const rounds = call(handleRounds, 'rounds');
const judging = call(handleJudging, 'judging');
const admin = call(handleAdmin, 'admin');
const eligibility = call(handleEligibility, 'eligibility');
const NAMES = ['Ezioma Kalu', 'Ever Obi', 'Rosemary Okafor', 'Ikenna Okeh', 'Ikenna Okpara'];
const no = (i, test = false) => `${test ? 'T' : 'F2O'}-${String(i).padStart(3, '0')}`;

/** n entries ready for judging: standing, eligible, a judges' copy cleared and in the bucket. */
async function seed(n, { test = false, paras = 100, wordsEach = 100 } = {}) {
  const updates = [];
  for (let i = 1; i <= n; i++) {
    const id = no(i, test);
    const paragraphs = [{ k: 'h', runs: [{ t: 'Chapter One' }] }, ...Array.from({ length: paras }, (_, k) => ({ k: 'p', runs: [{ t: `${id}-p${k} ${'word '.repeat(wordsEach - 1).trim()}` }] }))];
    const judgesCopy = { v: 1, words: paras * wordsEach + 2, synopsis: `The synopsis of ${id}.`, paragraphs, cuts: cutsFor(paragraphs) };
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
async function panel({ test = false, count = 5 } = {}) {
  for (let i = 0; i < count; i++) {
    const r = await rounds(founder.idToken, { action: 'grantJudge', email: judges[i].email, name: NAMES[i], test });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
}
const pileOf = async (j, test = false) => (await judging(j.idToken, { action: 'pile', test })).body.pile;
const allNos = (p) => [...p.thirds, ...p.toScore, ...p.scored].map((i) => i.no);
const logActions = async () => Object.values((await get(KEEPER_PATHS.log)) || {}).map((l) => `${l.action}${l.target ? ` ${l.target}` : ''}`);

test('judges: granted by email with their panel name; the names keeper, an unknown or unconfirmed email refused; a judge can’t be the keeper', async () => {
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: keeper.email })).status, 200);
  const k = await rounds(founder.idToken, { action: 'grantJudge', email: keeper.email, name: 'Someone' });
  assert.deepEqual([k.status, k.body.code], [409, 'keeper']);
  assert.equal((await rounds(founder.idToken, { action: 'grantJudge', email: 'nobody@example.test', name: 'X' })).body.code, 'unknown');
  const unconfirmed = await tokenFor({ verified: false });
  assert.equal((await rounds(founder.idToken, { action: 'grantJudge', email: unconfirmed.email, name: 'X' })).body.code, 'unverified');
  assert.equal((await rounds(founder.idToken, { action: 'grantJudge', email: judges[0].email, name: '' })).body.code, 'name');
  const ok = await rounds(founder.idToken, { action: 'grantJudge', email: judges[0].email, name: 'Ever Obi' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.judges.map((j) => j.name), ['Ever Obi']);
  // FTO-3.5: `welcomeAt` makes the welcome email due
  assert.deepEqual(Object.keys(await get(ROUND_PATHS.judge(judges[0].uid))).sort(), ['grantedAt', 'grantedBy', 'name', 'welcomeAt'], 'only the uid as the key, never the email');
  assert.equal((await rounds(founder.idToken, { action: 'grantJudge', email: judges[0].email, name: 'Ever Obi' })).body.code, 'exists');
  // founders can be judges
  assert.equal((await rounds(founder.idToken, { action: 'grantJudge', email: founder.email, name: 'Ikenna Okpara' })).status, 200);
  // rule 8.2 the other way: a judge can't be made names keeper
  await admin(founder.idToken, { action: 'removeKeeper' });
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: judges[0].email })).body.code, 'judge');
  // only founders
  assert.equal((await rounds(judges[0].idToken, { action: 'grantJudge', email: judges[1].email, name: 'X' })).status, 403);
  const log = await logActions();
  assert.ok(log.includes(`judge:grant ${judges[0].uid}`));
  assert.equal((await rounds(founder.idToken, { action: 'removeJudge', uid: founder.uid })).status, 200);
  assert.ok((await logActions()).includes(`judge:remove ${founder.uid}`));
  assert.ok(!JSON.stringify(await get(KEEPER_PATHS.log)).includes('@'));
});

test('opening: not before 00:00 on 15 January, not until every standing entry is eligible and cleared; then the share-out', async () => {
  await seed(12);
  await panel();
  assert.deepEqual((await rounds(founder.idToken, { action: 'open' }, ROUND_ONE_OPENS_MS - 1)).body.blockers, ['not_yet']);
  await put(`${FTO_PATHS.entry('F2O-003')}/eligibility`, { status: 'pending' });
  await put(`${COPY_PATHS.check('F2O-004')}/cleared`, null);
  assert.deepEqual((await rounds(founder.idToken, { action: 'open' })).body.blockers, ['not_all_eligible', 'not_all_cleared']);
  await put(`${FTO_PATHS.entry('F2O-003')}/eligibility`, { status: 'eligible', at: 2 });
  await put(`${COPY_PATHS.check('F2O-004')}/cleared`, { at: 2 });
  const r = await rounds(founder.idToken, { action: 'open' }, ROUND_ONE_OPENS_MS);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const round = await get(ROUND_PATHS.round());
  assert.equal(round.state, 'open');
  assert.equal(Object.keys(round.shareOut.pairs).length, 10);
  const loads = Object.values(round.shareOut.loads);
  assert.deepEqual([Math.min(...loads), Math.max(...loads), loads.reduce((a, b) => a + b, 0)], [4, 5, 24]);
  assert.equal((await rounds(founder.idToken, { action: 'open' })).body.blockers.includes('already_open'), true);
  assert.ok((await logActions()).includes('round:open'));
});

test('the pile and the reading view: own pile only, the judges’ copy only while cleared, cut at 5,000 words; another judge’s entry refused', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const p0 = await pileOf(judges[0]);
  assert.equal(p0.total, 4);
  assert.ok(p0.toScore.every((i) => i.state === 'to_read' && /^An Invented Title/.test(i.title)));
  const mine = p0.toScore[0].no;
  const r = await judging(judges[0].idToken, { action: 'read', entryNo: mine });
  assert.equal(r.status, 200);
  assert.equal(r.body.judge.name, 'Ezioma Kalu');
  assert.equal(r.body.endsAt, 5000);
  assert.equal(r.body.paragraphs.length, 51, 'the heading and the first 50 paragraphs: 5,000 words, ending at a paragraph');
  assert.ok(!JSON.stringify(r.body).includes(`${mine}-p50 `), 'not a word past the cut');
  assert.equal(r.body.synopsis, `The synopsis of ${mine}.`);
  // someone else's entry
  const notMine = ['F2O-001', 'F2O-002', 'F2O-003', 'F2O-004', 'F2O-005', 'F2O-006', 'F2O-007', 'F2O-008', 'F2O-009', 'F2O-010'].find((x) => !allNos(p0).includes(x));
  for (const action of ['read', 'save', 'submit', 'stepAside']) {
    const x = await judging(judges[0].idToken, { action, entryNo: notMine, score: 5 });
    assert.deepEqual([x.status, x.body.code], [403, 'not_yours'], action);
  }
  // not a judge at all; a founder who isn't one
  assert.equal((await judging(stranger.idToken, { action: 'pile' })).body.code, 'not_a_judge');
  assert.equal((await judging(founder.idToken, { action: 'pile' })).status, 403);
  // reopened by the keeper: not readable until cleared again
  await put(`${COPY_PATHS.check(mine)}/cleared`, null);
  assert.equal((await judging(judges[0].idToken, { action: 'read', entryNo: mine })).body.code, 'not_cleared');
  assert.ok((await logActions()).includes(`judge:read ${mine}`));
  assert.ok(!(await logActions()).some((a) => a.includes('Invented')), 'never a title in the log');
});

test('scoring: a draft and a note saved as they go; submitting locks it; the note is the judge’s alone', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const j = judges[1];
  const mine = (await pileOf(j)).toScore[0].no;
  assert.equal((await judging(j.idToken, { action: 'save', entryNo: mine, score: 11 })).body.code, 'score');
  assert.equal((await judging(j.idToken, { action: 'save', entryNo: mine, score: 7.5 })).body.code, 'score');
  assert.equal((await judging(j.idToken, { action: 'save', entryNo: mine, score: 7, note: 'A sure voice.' })).status, 200);
  const p = await pileOf(j);
  assert.deepEqual([p.toScore[0].no, p.toScore[0].state, p.toScore[0].score], [mine, 'in_progress', 7]);
  assert.equal((await judging(j.idToken, { action: 'submit', entryNo: mine })).body.code, 'score');
  assert.equal((await judging(j.idToken, { action: 'submit', entryNo: mine, score: 8 })).status, 200);
  for (const body of [{ action: 'save', score: 3 }, { action: 'save', note: 'changed' }, { action: 'submit', score: 3 }, { action: 'stepAside' }]) {
    assert.equal((await judging(j.idToken, { ...body, entryNo: mine })).body.code, 'locked', body.action);
  }
  const back = await judging(j.idToken, { action: 'read', entryNo: mine });
  assert.deepEqual([back.body.score, back.body.note, !!back.body.submittedAt], [8, 'A sure voice.', true], '"Look again"');
  assert.equal((await pileOf(j)).scored[0].score, 8);
  // sealed from founders while open: nothing of a score or a note
  const s = await rounds(founder.idToken, { action: 'state' });
  const flat = JSON.stringify(s.body);
  assert.ok(!flat.includes('A sure voice') && !/"score"|"scores"|"note"/.test(flat));
  assert.equal(s.body.round.progress.find((x) => x.uid === j.uid).scored, 1);
  // and from the other judges
  const other = judges.find((x) => x !== j);
  assert.ok(!JSON.stringify((await judging(other.idToken, { action: 'pile' })).body).includes('"score":8'));
});

test('rule 8.7: stepping aside before submitting sends the entry to the least busy judge not already on it', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const j = judges[2];
  const mine = (await pileOf(j)).toScore[0].no;
  const before = await get(ROUND_PATHS.round());
  const holders = Object.keys(before.piles).filter((u) => before.piles[u][mine]);
  const r = await judging(j.idToken, { action: 'stepAside', entryNo: mine });
  assert.equal(r.status, 200);
  assert.ok(!allNos(await pileOf(j)).includes(mine), 'gone from their pile');
  const after = await get(ROUND_PATHS.round());
  const now = Object.keys(after.piles).filter((u) => after.piles[u][mine] && !after.piles[u][mine].steppedAside);
  assert.equal(now.length, 2, 'still two judges on it');
  const newcomer = now.find((u) => !holders.includes(u));
  assert.ok(newcomer && newcomer !== j.uid);
  assert.equal(after.piles[j.uid][mine].steppedAside, OPEN, 'kept, as the record');
  assert.ok((await logActions()).includes(`judge:step_aside ${mine}`));
  assert.equal((await judging(j.idToken, { action: 'read', entryNo: mine })).body.code, 'not_yours');
});

test('rule 8.3: two scores five or more apart → a third read for the least busy judge who hasn’t read it, top of their pile; four apart → none', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const round = await get(ROUND_PATHS.round());
  const byJudge = (no) => judges.filter((j) => round.piles[j.uid]?.[no]);
  const [a, b] = byJudge('F2O-001');
  await judging(a.idToken, { action: 'submit', entryNo: 'F2O-001', score: 9 });
  const x = await judging(b.idToken, { action: 'submit', entryNo: 'F2O-001', score: 4 });
  assert.equal(x.body.thirdGiven, true);
  const third = await get(ROUND_PATHS.third('F2O-001'));
  assert.ok(third && ![a.uid, b.uid].includes(third.uid));
  const tj = judges.find((j) => j.uid === third.uid);
  const tp = await pileOf(tj);
  assert.deepEqual(tp.thirds.map((i) => i.no), ['F2O-001'], 'at the top of their pile');
  const [c, d] = byJudge('F2O-002');
  await judging(c.idToken, { action: 'submit', entryNo: 'F2O-002', score: 9 });
  assert.equal((await judging(d.idToken, { action: 'submit', entryNo: 'F2O-002', score: 5 })).body.thirdGiven, undefined);
  assert.equal(await get(ROUND_PATHS.third('F2O-002')), null);
  const s = await rounds(founder.idToken, { action: 'state' });
  assert.equal(s.body.round.progress.find((p) => p.uid === tj.uid).thirdsWaiting, 1);
});

test('after the deadline a founder hands a judge’s unscored entries on; an entry leaving the running leaves every pile', async () => {
  await seed(10);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  const slow = judges[3];
  const left = (await pileOf(slow)).toScore.map((i) => i.no);
  assert.equal((await rounds(founder.idToken, { action: 'handover', uid: slow.uid })).body.code, 'not_yet');
  const h = await rounds(founder.idToken, { action: 'handover', uid: slow.uid }, AFTER);
  assert.equal(h.status, 200);
  assert.equal(h.body.moved, left.length);
  assert.equal((await pileOf(slow)).total, 0);
  const round = await get(ROUND_PATHS.round());
  for (const no of left) assert.equal(Object.values(round.piles).filter((p) => p[no] && !p[no].handedTo && !p[no].steppedAside).length, 2, no);
  assert.ok((await logActions()).includes(`round:handover ${slow.uid}`));
  // ruled ineligible mid-round: out of every pile
  assert.equal((await admin(founder.idToken, { action: 'grantKeeper', email: keeper.email })).status, 200);
  assert.equal((await eligibility(keeper.idToken, { entryNo: 'F2O-005', status: 'ineligible', reason: 'has_agent' })).status, 200);
  for (const j of judges) assert.ok(!allNos(await pileOf(j)).includes('F2O-005'));
});

/** Every live assignment scored: by default a score from a table. */
async function scoreAll(scoreOf, now = OPEN, test = false) {
  const round = await get(ROUND_PATHS.round(test));
  for (const j of judges) {
    for (const [no, a] of Object.entries(round.piles[j.uid] || {})) {
      if (a.steppedAside || a.handedTo || round.scores?.[no]?.[j.uid]?.submittedAt) continue;
      const r = await judging(j.idToken, { action: 'submit', entryNo: no, score: scoreOf(no, j, a.kind), test }, now);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
  }
}

test('closing: from 00:00 on 25 January, once every score is in; the marks and the 25; founders see every judge’s scores, judges never', async () => {
  await seed(30);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  // F2O-001 scores 10 … F2O-030 scores 1, in groups of three: no ties across the cut once spread
  const val = (no) => 10 - Math.floor((Number(no.slice(4)) - 1) / 3);
  await scoreAll((no) => val(no));
  assert.equal((await rounds(founder.idToken, { action: 'close' }, AFTER - 3_600_000 * 2)).body.code, 'not_yet');
  const c = await rounds(founder.idToken, { action: 'close' }, AFTER);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  // 24 clear (marks 10 … 3), and three tied at 2.0 for the 25th: third readings first (rule 8.3)
  assert.deepEqual(c.body.tieReading, ['F2O-025', 'F2O-026', 'F2O-027']);
  assert.equal((await get(ROUND_PATHS.round())).state, 'settling');
  assert.equal((await rounds(founder.idToken, { action: 'close' }, AFTER)).body.code, 'not_all_in');
  // the readings: F2O-026 rises; the cut is settled
  await scoreAll((no) => (no === 'F2O-026' ? 8 : 2), AFTER);
  const done = await rounds(founder.idToken, { action: 'close' }, AFTER + 60_000);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const res = done.body.round.result;
  assert.equal(res.longlist.length, 25);
  assert.ok(res.longlist.includes('F2O-026') && !res.longlist.includes('F2O-025'));
  assert.deepEqual(res.panel, []);
  const row = res.rows.find((x) => x.no === 'F2O-026');
  assert.deepEqual([row.count, row.mark, Object.keys(row.scores).length], [3, '4.00', 3], 'the average of its three scores');
  // every judge's own scores, for founders
  for (const j of judges) assert.ok(res.rows.some((x) => x.scores[j.uid] !== undefined), j.uid);
  assert.equal(res.rows[0].title, 'An Invented Title 1');
  // the record for round two
  assert.deepEqual(await get(`${FTO_PATHS.entry('F2O-001')}/result`), { stage: 'longlist', published: false });
  assert.equal(await get(`${FTO_PATHS.entry('F2O-030')}/result`), null);
  // judges see none of it
  const jp = await judging(judges[0].idToken, { action: 'pile' });
  assert.ok(!JSON.stringify(jp.body).includes('longlist') && !JSON.stringify(jp.body).includes('"mark"'));
  assert.equal((await rounds(judges[0].idToken, { action: 'state' })).status, 403);
  assert.ok((await logActions()).includes('round:close'));
});

test('a tie at 25th that the third readings leave tied goes to the panel', async () => {
  await seed(27);
  await panel();
  await rounds(founder.idToken, { action: 'open' });
  await scoreAll((no) => (Number(no.slice(4)) <= 24 ? 9 : 5));
  const c = await rounds(founder.idToken, { action: 'close' }, AFTER);
  assert.deepEqual(c.body.tieReading, ['F2O-025', 'F2O-026', 'F2O-027']);
  await scoreAll(() => 5, AFTER);
  const done = await rounds(founder.idToken, { action: 'close' }, AFTER);
  const res = done.body.round.result;
  assert.deepEqual([res.longlist.length, res.panel], [24, ['F2O-025', 'F2O-026', 'F2O-027']]);
  assert.ok(res.rows.filter((x) => res.panel.includes(x.no)).every((x) => x.result === 'panel'));
});

test('the test round: test judges and test entries, apart from the real round; no dates; cleared with the test entries', async () => {
  await seed(6, { test: true });
  await seed(3);
  await panel({ test: true, count: 3 });
  assert.deepEqual((await rounds(founder.idToken, { action: 'state' })).body.judges, [], 'the real panel is empty');
  const o = await rounds(founder.idToken, { action: 'open', test: true }, ROUND_ONE_OPENS_MS - 30 * 86_400_000);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal(await get(ROUND_PATHS.round(false)), null, 'the real round untouched');
  const tp = await pileOf(judges[0], true);
  assert.ok(allNos(tp).every((n) => /^T-/.test(n)));
  assert.equal((await judging(judges[0].idToken, { action: 'pile' })).body.code, 'not_a_judge', 'not on the real panel');
  await scoreAll(() => 6, OPEN, true);
  const close = await rounds(founder.idToken, { action: 'close', test: true }, ROUND_ONE_OPENS_MS - 29 * 86_400_000);
  assert.equal(close.status, 200);
  assert.equal(close.body.round.result.longlist.length, 6);
  assert.deepEqual(await get(`${FTO_PATHS.testEntry('T-001')}/result`), { stage: 'longlist', published: false });
  assert.ok((await logActions()).includes('test_round:close'));
  await clearTestEntries(ENV, 'owner');
  assert.equal(await get(ROUND_PATHS.rounds(true)), null, 'the test round goes with the test entries');
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
