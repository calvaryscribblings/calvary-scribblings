// FTO-3.1 — reading copies, the names check, the word counts and the door check, run FOR REAL against
// the Auth, database and Storage emulators (demo-calvary-fto), the scheduled job's half through the
// real guard. Nothing reaches production.
//
//   · a copy for every entry that arrives (test entries too), none for a void or ineligible one; a
//     copy that can't be made is recorded by code
//   · the names check: the keeper only (founders 403, and the list shows founders states, never names);
//     take it out, not the writer's name, undo, a passage; clear once settled, reopen; the judges'
//     copy holds no name taken out, and is cut at paragraph ends
//   · the word counts on the list, flagged outside 40,000–100,000
//   · the door check both ways
//   · removal on withdrawal, account deletion, clearing the tests and the 8 May run
//   · the job prints counts only
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleList } from '../../functions/api/fifty-to-one/list.js';
import { handleEligibility } from '../../functions/api/fifty-to-one/eligibility.js';
import { handleNamesCheck } from '../../functions/api/fifty-to-one/names-check.js';
import { handleWithdraw } from '../../functions/api/fifty-to-one/withdraw.js';
import { withdrawForDeletion, clearTestEntries } from '../../functions/api/fifty-to-one/_house.js';
import { FTO_PATHS, KEEPER_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { COPY_PATHS, COPY_OBJECTS } from '../../app/lib/fiftyToOneJudging.js';
import { HOUSE_PATHS, PLAN_AT_MS, DELETE_AT_MS, BUCKET_PERMISSIONS } from '../../app/lib/fiftyToOneHousekeeping.js';
import { NAME_REMOVED, PASSAGE_REMOVED } from '../../scripts/fifty-to-one/names-check.mjs';
import { paragraphText } from '../../scripts/fifty-to-one/reading-copy.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { openGuard } from '../../scripts/safety/guard.mjs';
import { runHousekeeping, runReadingCopies, listBucket, downloadObject, NAME } from '../../scripts/fifty-to-one/housekeeping.mjs';
import { ENV, NS, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, listObjects } from './harness.mjs';
import { goodFields, DOCX, linesPdf } from './fixtures.mjs';
import { entryBlob } from './entry-request.mjs';

const IN_WINDOW = OPENS_MS + 3_600_000;
const BEFORE_TEST_END = OPENS_MS - 86_400_000;
const NOVEL = new Uint8Array(readFileSync(new URL('./files/salt-road.pandoc.docx', import.meta.url)));
const NOVEL_PDF = new Uint8Array(readFileSync(new URL('./files/salt-road.chromium.pdf', import.meta.url)));
const WRITER = { fullName: 'Ada Q. Nwosu', penName: '', title: 'The Salt Road', synopsis: 'A synopsis, by Ada Nwosu, of a road.' };
let founder, keeper, writer, other;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  keeper = await tokenFor();
  writer = await tokenFor();
  other = await tokenFor();
  await admin(founder.idToken, { action: 'grantKeeper', email: keeper.email });
});
after(() => clearAccounts());

const call = (handler, path) => async (token, body = {}, now = IN_WINDOW + 60_000) => {
  const res = await handler({ env: ENV, request: new Request(`https://x.test/api/fifty-to-one/${path}`, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch { j = text; }
  return { status: res.status, body: j };
};
const admin = call(handleAdmin, 'admin');
const list = call(handleList, 'list');
const names = call(handleNamesCheck, 'names-check');
const eligibility = call(handleEligibility, 'eligibility');
const withdraw = call(handleWithdraw, 'withdraw');
async function enter(w, { bytes = NOVEL, name = 'salt-road.docx', type = DOCX, fields = goodFields(WRITER), now = IN_WINDOW } = {}) {
  const form = entryBlob(fields, bytes, name, type);
  const res = await handleEnter({ env: ENV, request: new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form }) }, { now });
  return { status: res.status, body: await res.json() };
}
const guardFor = (apply = true) => openGuard(NAME, { apply, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: () => {} });
const tick = async (now = IN_WINDOW + 120_000) => runReadingCopies({ guard: await guardFor(), now, list: (p) => listBucket(STORAGE, 'owner', p), download: (n) => downloadObject(STORAGE, 'owner', n) });
const objectJson = async (name) => JSON.parse((await downloadObject(STORAGE, 'owner', name)).toString('utf8'));
const logActions = async () => Object.values((await get(KEEPER_PATHS.log)) || {}).map((l) => `${l.action}${l.target ? ` ${l.target}` : ''}`);

test('a reading copy for every entry that arrives, on the next tick, through the guard; then nothing more', async () => {
  assert.equal((await enter(writer)).body.entryNo, 'F2O-001');
  assert.equal((await enter(other, { bytes: NOVEL_PDF, name: 'salt-road.pdf', type: 'application/pdf' })).body.entryNo, 'F2O-002');
  const t = await tick();
  assert.deepEqual([t.made, t.failed, t.judges], [2, 0, 0]);
  for (const no of ['F2O-001', 'F2O-002']) {
    const rec = await get(COPY_PATHS.copy(no));
    assert.equal(rec.state, 'made');
    assert.equal(rec.words, 2432, `${no}: the copy's own count`);
    assert.equal(rec.hits, 4, `${no}: the title page, the text twice, the synopsis`);
    const files = (await listObjects(COPY_OBJECTS.prefix(no))).sort();
    assert.deepEqual(files, [rec.object, rec.hitsObject].sort());
    const copy = await objectJson(rec.object);
    assert.equal(copy.paragraphs[1].runs.map((r) => r.t).join(''), 'a novel by Ada Q. Nwosu');
  }
  assert.deepEqual(await tick(), { made: 0, failed: 0, judges: 0, withdrawnJudges: 0, waiting: 0, codes: {} });
});

test('no copy for a withdrawn or ineligible entry; one that can’t be made is recorded by code; a test entry gets its own', async () => {
  await enter(writer);
  await enter(other);
  await eligibility(keeper.idToken, { entryNo: 'F2O-002', status: 'ineligible', reason: 'has_agent' });
  // a third entry whose stored file can't be read (as if it had been damaged in storage)
  await put(FTO_PATHS.entry('F2O-003'), { state: 'standing', title: 'T', file: { object: 'entries/F2O-003/manuscript.docx', generation: '1', type: DOCX } });
  await fetch(`${STORAGE}/upload/storage/v1/b/calvary-scribblings-fifty-to-one-entries/o?uploadType=media&name=${encodeURIComponent('entries/F2O-003/manuscript.docx')}`, { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: 'not a zip' });
  await admin(founder.idToken, { action: 'testMode', on: true }, BEFORE_TEST_END);
  assert.equal((await enter(founder, { now: BEFORE_TEST_END })).body.entryNo, 'T-001');
  const t = await tick();
  assert.deepEqual([t.made, t.failed, t.codes], [2, 1, { docx_unreadable: 1 }]);
  assert.equal(await get(COPY_PATHS.copy('F2O-002')), null, 'ineligible: none');
  assert.deepEqual(await get(COPY_PATHS.copy('F2O-003')), { state: 'failed', code: 'docx_unreadable', at: IN_WINDOW + 120_000, gen: '1' });
  assert.equal((await get(COPY_PATHS.copy('T-001', true))).state, 'made');
  assert.ok((await listObjects('test/copies/T-001/')).length === 2);
  const row = (await list(founder.idToken)).body.entries.find((r) => r.entryNo === 'F2O-003');
  assert.deepEqual([row.copy.state, row.copy.code], ['failed', 'docx_unreadable']);
});

test('the roles: names for the keeper only; founders see each copy’s state and count, never a name', async () => {
  await enter(writer);
  await tick();
  assert.equal((await names(founder.idToken, { action: 'overview' })).status, 403);
  assert.equal((await names(founder.idToken, { action: 'hits', entryNo: 'F2O-001' })).status, 403);
  assert.equal((await names(other.idToken, { action: 'overview' })).status, 403);
  assert.equal((await names(null, { action: 'overview' })).status, 401);
  const f = await list(founder.idToken);
  const row = f.body.entries[0];
  assert.deepEqual([row.copy.state, row.copy.words], ['to_check', 2432]);
  assert.ok(!JSON.stringify(f.body).includes('Nwosu'), 'no name for a founder');
  const o = await names(keeper.idToken, { action: 'overview' });
  assert.equal(o.status, 200);
  assert.deepEqual([o.body.cleared, o.body.total], [0, 1]);
  assert.deepEqual(o.body.rows[0].names, { fullName: 'Ada Q. Nwosu', penName: null });
  assert.deepEqual([o.body.rows[0].hits, o.body.rows[0].settled, o.body.rows[0].state], [4, 0, 'to_check']);
  assert.ok((await logActions()).includes('view_names_check'), 'every view of names is logged');
});

test('ruling 4: the list shows the copy’s count beside the writer’s own, each flagged outside 40,000–100,000', async () => {
  await enter(writer, { fields: goodFields({ ...WRITER, wordCount: 120000 }) }).then((r) => assert.equal(r.status, 400, 'the form refuses >100,000 itself'));
  await enter(writer);
  await tick();
  const row = (await list(keeper.idToken)).body.entries[0];
  assert.equal(row.wordCount, 72000);
  assert.equal(row.copy.words, 2432);
  assert.deepEqual(row.wordFlags, { declared: false, copy: true });
});

test('the names check: take it out, not the name, undo, a passage; clear once settled; the judges’ copy holds no name taken out', async () => {
  await enter(writer);
  await tick();
  const hits = (await names(keeper.idToken, { action: 'hits', entryNo: 'F2O-001' })).body.hits;
  assert.deepEqual(hits.map((h) => [h.where, h.match]), [['synopsis', 'Ada Nwosu'], ['title', 'Ada Q. Nwosu'], ['page', 'Ada'], ['page', 'Nwosu’s']]);
  const [syn, title, ada, possessive] = hits;
  // nothing to clear until every hit is settled
  assert.equal((await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' })).body.code, 'unsettled');
  assert.equal((await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: 'p0_0', decision: 'out' })).status, 400, 'no such hit');
  for (const h of [syn, title, possessive]) assert.equal((await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'out' })).status, 200);
  // a character who shares the writer's first name: not the writer's name
  let s = await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: ada.key, decision: 'out' });
  s = await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: ada.key, decision: null });   // Undo
  assert.equal(s.body.decisions[ada.key], undefined);
  s = await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: ada.key, decision: 'keep' });
  assert.deepEqual([s.body.hits, s.body.settled], [4, 4]);
  // ruling 3: a whole paragraph, say a dedication
  const copy = (await names(keeper.idToken, { action: 'copy', entryNo: 'F2O-001' })).body;
  const fourth = copy.paragraphs.findIndex((p, i) => i > 3 && p.k === 'p');
  s = await names(keeper.idToken, { action: 'passage', entryNo: 'F2O-001', para: fourth, on: true });
  assert.equal(s.body.passages[fourth], true);
  // clear: the job writes the judges' copy
  assert.equal((await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' })).status, 200);
  assert.equal((await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: ada.key, decision: 'out' })).body.code, 'cleared', 'reopen to change');
  const t = await tick();
  assert.equal(t.judges, 1);
  const rec = await get(COPY_PATHS.copy('F2O-001'));
  const judges = await objectJson(rec.judges.object);
  assert.ok(rec.judges.object.endsWith(`judges-v${(await get(COPY_PATHS.check('F2O-001'))).version}.json`));
  const flat = JSON.stringify(judges);
  assert.ok(!flat.includes('Nwosu') && !flat.includes('Q.'), 'no name taken out, anywhere in the file');
  assert.ok(flat.includes(NAME_REMOVED) && flat.includes(PASSAGE_REMOVED));
  assert.equal(judges.synopsis, `A synopsis, by ${NAME_REMOVED}, of a road.`);
  assert.equal(paragraphText(judges.paragraphs[1]), `a novel by ${NAME_REMOVED}`);
  assert.ok(judges.paragraphs.some((p) => p.runs && paragraphText(p).includes('signed simply, Ada,')), 'the kept name stays');
  assert.deepEqual(judges.cuts, { 5000: judges.paragraphs.length, 15000: judges.paragraphs.length }, 'a short book is read whole');
  assert.equal((await list(founder.idToken)).body.entries[0].copy.state, 'cleared');
  const o = await names(keeper.idToken, { action: 'overview' });
  assert.deepEqual([o.body.cleared, o.body.total], [1, 1]);
  const actions = await logActions();
  for (const a of ['names_check:out F2O-001', 'names_check:keep F2O-001', 'names_check:undo F2O-001', 'names_check:passage F2O-001', 'names_check:clear F2O-001', 'read_copy F2O-001']) assert.ok(actions.includes(a), a);
});

test('reopen: the judges’ copy goes at once; fixed and cleared again, a new one replaces it', async () => {
  await enter(writer);
  await tick();
  const hits = (await names(keeper.idToken, { action: 'hits', entryNo: 'F2O-001' })).body.hits;
  for (const h of hits) await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'keep' });
  await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' });
  await tick();
  const first = (await get(COPY_PATHS.copy('F2O-001'))).judges.object;
  assert.ok(JSON.stringify(await objectJson(first)).includes('Nwosu'), 'kept, as she decided');
  assert.equal((await names(keeper.idToken, { action: 'reopen', entryNo: 'F2O-001' })).status, 200);
  assert.ok(!(await listObjects(COPY_OBJECTS.prefix('F2O-001'))).includes(first), 'gone at once: no judge can be given it');
  assert.equal((await get(COPY_PATHS.copy('F2O-001'))).judges, undefined);
  assert.equal((await list(founder.idToken)).body.entries[0].copy.state, 'to_check');
  for (const h of hits) await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'out' });
  await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' });
  await tick();
  const second = (await get(COPY_PATHS.copy('F2O-001'))).judges.object;
  assert.notEqual(second, first);
  assert.ok(!JSON.stringify(await objectJson(second)).includes('Nwosu'));
  assert.deepEqual((await listObjects(COPY_OBJECTS.prefix('F2O-001'))).filter((n) => n.includes('judges-')), [second], 'only the current judges’ copy');
});

test('a reopen while the job writes: the job takes its new judges’ copy away again', async () => {
  await enter(writer);
  await tick();
  for (const h of (await names(keeper.idToken, { action: 'hits', entryNo: 'F2O-001' })).body.hits) await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'out' });
  await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' });
  // the job reads "cleared", then the keeper reopens before it records what it wrote
  const guard = await guardFor();
  const realGet = guard.get.bind(guard);
  let reopened = false;
  guard.get = async (p) => {
    if (p === COPY_PATHS.check('F2O-001') && !reopened) { reopened = true; await names(keeper.idToken, { action: 'reopen', entryNo: 'F2O-001' }); }
    return realGet(p);
  };
  const t = await runReadingCopies({ guard, now: IN_WINDOW + 999, list: (p) => listBucket(STORAGE, 'owner', p), download: (n) => downloadObject(STORAGE, 'owner', n) });
  assert.equal(t.withdrawnJudges, 1);
  assert.deepEqual((await listObjects(COPY_OBJECTS.prefix('F2O-001'))).filter((n) => n.includes('judges-')), []);
});

// ── FTO-3.6: emails, links and @handles, on their own (ruling 48) ─────────────────────────────
const CONTACT_SYNOPSIS = 'A synopsis, by Ada Nwosu, of a road. Write to ada.nwosu@example.co.uk, read www.salt-road.ink, or follow @salt_road.';
const ENTRIES = 'calvary-scribblings-fifty-to-one-entries';

test('FTO-3.6: contacts are found on their own, clearing waits on them, and the judges’ copy reads ruling 48’s words', async () => {
  await enter(writer, { fields: goodFields({ ...WRITER, synopsis: CONTACT_SYNOPSIS }) });
  await tick();
  const rec = await get(COPY_PATHS.copy('F2O-001'));
  assert.equal(rec.hits, 7, 'the four names, then an email, a link and a handle; the name inside the email is found once, as the email');
  const hits = (await names(keeper.idToken, { action: 'hits', entryNo: 'F2O-001' })).body.hits;
  assert.deepEqual(hits.filter((h) => h.kind).map((h) => [h.where, h.kind, h.match]), [
    ['synopsis', 'email', 'ada.nwosu@example.co.uk'], ['synopsis', 'link', 'www.salt-road.ink'], ['synopsis', 'handle', '@salt_road'],
  ]);
  // every name settled, the contacts not: nothing to clear yet
  for (const h of hits.filter((x) => !x.kind)) await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'out' });
  const waiting = await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' });
  assert.deepEqual([waiting.status, waiting.body.code, waiting.body.error], [409, 'unsettled', '3 left to check.']);
  for (const h of hits.filter((x) => x.kind)) await names(keeper.idToken, { action: 'decide', entryNo: 'F2O-001', key: h.key, decision: 'out' });
  assert.equal((await names(keeper.idToken, { action: 'clear', entryNo: 'F2O-001' })).status, 200);
  assert.equal((await tick()).judges, 1);
  const judges = await objectJson((await get(COPY_PATHS.copy('F2O-001'))).judges.object);
  assert.equal(judges.synopsis, `A synopsis, by ${NAME_REMOVED}, of a road. Write to [email removed], read [link removed], or follow [handle removed].`);
  const flat = JSON.stringify(judges);
  for (const s of ['@', 'www.', 'example', 'salt_road', 'Nwosu']) assert.ok(!flat.includes(s), s);
  // founders: the state and the count, never a name and never a contact
  const f = JSON.stringify((await list(founder.idToken)).body);
  for (const s of ['Nwosu', 'example.co.uk', 'salt-road.ink', '@salt_road']) assert.ok(!f.includes(s), s);
});

test('FTO-3.6: a test copy cleared before this round stays as it is; the job neither remakes it nor reads it again', async () => {
  await admin(founder.idToken, { action: 'testMode', on: true }, BEFORE_TEST_END);
  assert.equal((await enter(founder, { now: BEFORE_TEST_END, fields: goodFields({ ...WRITER, synopsis: CONTACT_SYNOPSIS }) })).body.entryNo, 'T-001');
  await tick();
  // made as FTO-3.5's job made it: names only, the email, link and handle not looked for
  const rec = await get(COPY_PATHS.copy('T-001', true));
  const old = (await objectJson(rec.hitsObject)).hits.filter((h) => !h.kind);
  await fetch(`${STORAGE}/storage/v1/b/${ENTRIES}/o/${encodeURIComponent(rec.hitsObject)}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  await fetch(`${STORAGE}/upload/storage/v1/b/${ENTRIES}/o?uploadType=media&name=${encodeURIComponent(rec.hitsObject)}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, hits: old }) });
  await put(COPY_PATHS.copy('T-001', true), { ...rec, hits: old.length, hitKeys: Object.fromEntries(old.map((h) => [h.key, true])) });
  for (const h of old) await names(keeper.idToken, { action: 'decide', entryNo: 'T-001', key: h.key, decision: 'out' });
  assert.equal((await names(keeper.idToken, { action: 'clear', entryNo: 'T-001' })).status, 200);
  assert.equal((await tick()).judges, 1);
  const before = { copy: await get(COPY_PATHS.copy('T-001', true)), check: await get(COPY_PATHS.check('T-001', true)), files: (await listObjects(COPY_OBJECTS.prefix('T-001', true))).sort() };
  // this round's job runs again: nothing made, nothing rewritten, still cleared
  assert.deepEqual(await tick(IN_WINDOW + 600_000), { made: 0, failed: 0, judges: 0, withdrawnJudges: 0, waiting: 0, codes: {} });
  assert.deepEqual(await get(COPY_PATHS.copy('T-001', true)), before.copy);
  assert.deepEqual(await get(COPY_PATHS.check('T-001', true)), before.check);
  assert.deepEqual((await listObjects(COPY_OBJECTS.prefix('T-001', true))).sort(), before.files);
  const row = (await names(keeper.idToken, { action: 'overview' })).body.rows.find((r) => r.entryNo === 'T-001');
  assert.deepEqual([row.state, row.hits, row.settled], ['cleared', old.length, old.length]);
});

test('removal: a withdrawal, an account deletion, clearing the tests and the 8 May run take the copies and the records', async () => {
  for (const w of [writer, other]) await enter(w);
  const third = await tokenFor();
  await enter(third);
  await admin(founder.idToken, { action: 'testMode', on: true }, BEFORE_TEST_END);
  await enter(founder, { now: BEFORE_TEST_END });
  await tick();
  await names(keeper.idToken, { action: 'passage', entryNo: 'F2O-001', para: 5, on: true });
  // withdrawal
  assert.equal((await withdraw(keeper.idToken, { entryNo: 'F2O-001', email: writer.email })).status, 200);
  assert.deepEqual(await listObjects(COPY_OBJECTS.prefix('F2O-001')), []);
  assert.equal(await get(COPY_PATHS.copy('F2O-001')), null);
  assert.equal(await get(COPY_PATHS.check('F2O-001')), null);
  // account deletion
  await withdrawForDeletion(ENV, 'owner', other.uid, { now: IN_WINDOW + 5000 });
  assert.deepEqual(await listObjects(COPY_OBJECTS.prefix('F2O-002')), []);
  assert.equal(await get(COPY_PATHS.copy('F2O-002')), null);
  // clearing the tests
  await clearTestEntries(ENV, 'owner');
  assert.deepEqual(await listObjects('test/copies/'), []);
  assert.equal(await get(COPY_PATHS.copiesRoot(true)), null);
  assert.equal(await get(COPY_PATHS.checksRoot(true)), null);
  // the 8 May run: F2O-003 is the winner, so its copy record stays; its files go with all the rest but its two
  const r = await admin(founder.idToken, { action: 'setWinner', entryNo: 'F2O-003' }, IN_WINDOW + 6000);
  assert.equal(r.status, 200);
  const g = await guardFor();
  const house = (now) => runHousekeeping({ guard: g, now, log: () => {}, list: (p) => listBucket(STORAGE, 'owner', p), permissions: async () => ({ permissions: BUCKET_PERMISSIONS }) });
  await house(PLAN_AT_MS);
  assert.ok((await get(HOUSE_PATHS.plan)).deletes.some((o) => o.name.startsWith('copies/F2O-003/')), 'the copies are in the plan');
  await put(COPY_PATHS.copy('F2O-009'), { state: 'made' });
  await put(COPY_PATHS.check('F2O-009'), { version: 1 });
  assert.equal((await house(DELETE_AT_MS)).deletion, 'done');
  assert.deepEqual(await listObjects('copies/'), []);
  assert.equal(await get(COPY_PATHS.copy('F2O-009')), null);
  assert.equal(await get(COPY_PATHS.check('F2O-009')), null);
  assert.ok(await get(COPY_PATHS.copy('F2O-003')), 'the winner’s records stay');
});

test('ruling 5: the door check, both ways, with Ikenna’s words', async () => {
  const scan = linesPdf([[], []]);
  const r = await enter(writer, { bytes: scan, name: 'scan.pdf', type: 'application/pdf' });
  assert.equal(r.status, 400);
  assert.deepEqual([r.body.code, r.body.reason], ['manuscript', 'no_text']);
  assert.deepEqual(await listObjects(''), [], 'nothing kept');
  assert.equal((await enter(writer, { bytes: NOVEL_PDF, name: 'n.pdf', type: 'application/pdf' })).status, 200);
});

test('the job prints counts only: never a name, a title, a file name, a word of an entry or a parser’s message', async () => {
  await enter(writer);
  await put(FTO_PATHS.entry('F2O-002'), { state: 'standing', title: 'Secret Title', file: { object: 'entries/F2O-002/manuscript.pdf', generation: '1', type: 'application/pdf' } });
  await fetch(`${STORAGE}/upload/storage/v1/b/calvary-scribblings-fifty-to-one-entries/o?uploadType=media&name=${encodeURIComponent('entries/F2O-002/manuscript.pdf')}`, { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: '%PDF-1.4 broken Nwosu' });
  const out = spawnSync(process.execPath, ['scripts/fifty-to-one/housekeeping.mjs', '--apply'], {
    cwd: new URL('../../', import.meta.url).pathname, encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, GUARD_DB_NAMESPACE: NS, NODE_NO_WARNINGS: '1' },
  });
  const lines = `${out.stdout}${out.stderr}`.split('\n').filter(Boolean);
  const allowed = [
    /^guard · fifty-to-one-housekeeping: APPLY against the emulator\..*$/,
    /^guard · [\w' ,.-]+: (backed up \d+ path\(s\) \(\d+ holding data, [\d.]+ [KMG]?B\), checksums verified|MANIFEST of \d+ existing object\(s\) of \d+ \(no bytes kept, by ruling\)|wrote \d+ path\(s\), \d+ deletion\(s\)\.|deleted \d+, wrote \d+, re-labelled \d+ object\(s\)\.)( → (\(storage emulator\) )?gs:\/\/calvary-scribblings-default-rtdb-backups\/guard\/fifty-to-one-housekeeping\/[\w.:-]+\/batch-\d+\.json)?$/,
    /^\[fifty-to-one-housekeeping\] APPLY workflow\.granted=[\w.,]+ missing=[\w.,]+ swept=\d+ plan=\w+ deletion=\w+ deleted=\d+ gone=\d+$/,
    /^\[fifty-to-one-copies\] APPLY made=\d+ failed=\d+ judges=\d+ withdrawn=\d+ waiting=\d+ codes=(none|[a-z_]+:\d+(,[a-z_]+:\d+)*)$/,
  ];
  const stray = lines.filter((l) => !allowed.some((re) => re.test(l)));
  assert.deepEqual(stray, [], 'every line is one of the count lines');
  assert.ok(lines.some((l) => /^\[fifty-to-one-copies\] APPLY made=1 failed=1 .*codes=pdf_unreadable:1$/.test(l)), lines.join('\n'));
  const all = lines.join('\n');
  for (const s of ['Nwosu', 'Ada', 'Salt Road', 'Secret Title', 'salt-road', 'manuscript.', 'broken', 'Warning']) assert.ok(!all.includes(s), s);
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
