// FTO-6 — a reading copy made again (scripts/fifty-to-one/remake-copy.mjs), run for real against the
// emulators through the real guard: --check, the dry run, --apply, what stands of the names keeper's work,
// and every refusal. Invented entries only; nothing reaches production.
//
//   npm run test:fto:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { handleNamesCheck } from '../../functions/api/fifty-to-one/names-check.js';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { judgesCopyReady } from '../../functions/api/fifty-to-one/_rounds.js';
import { FTO_PATHS, ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS, COPY_OBJECTS, HIT_KEY } from '../../app/lib/fiftyToOneJudging.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { openGuard } from '../../scripts/safety/guard.mjs';
import { paragraphText } from '../../scripts/fifty-to-one/reading-copy.mjs';
import { NAME_REMOVED } from '../../scripts/fifty-to-one/names-check.mjs';
import { runReadingCopies, listBucket, downloadObject, NAME as JOB } from '../../scripts/fifty-to-one/housekeeping.mjs';
import { remakeCopy, checkCopies, carryOver, NAME } from '../../scripts/fifty-to-one/remake-copy.mjs';
import { ENV, NS, STORAGE, install, put, get, wipe, tokenFor, clearAccounts, refused, wipeObjects, listObjects } from './harness.mjs';
import { pagesDocx, prose, OPENING } from './pages-files.mjs';
import { DOCX } from './fixtures.mjs';

const NOW = Date.UTC(2027, 0, 6, 9);
let keeper;
before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await wipeObjects(); await clearAccounts();
  keeper = await tokenFor();
  const founder = await tokenFor({ uid: FOUNDER_UIDS[0] });
  assert.equal((await post(handleAdmin, founder, { action: 'grantKeeper', email: keeper.email })).status, 200);
});
after(() => clearAccounts());

async function post(handler, who, body) {
  const res = await handler({ env: ENV, request: new Request('https://x.test/api', { method: 'POST', headers: { authorization: `Bearer ${who.idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }, { now: NOW });
  return { status: res.status, body: await res.json() };
}
const names = (body) => post(handleNamesCheck, keeper, body);
const upload = async (name, body) => {
  const r = await fetch(`${STORAGE}/upload/storage/v1/b/${ENTRIES_BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { Authorization: 'Bearer owner' }, body });
  assert.ok(r.ok); return String((await r.json()).generation);
};
const io = async (name, apply) => ({ guard: await openGuard(name, { apply, env: { ...process.env, GUARD_DB_NAMESPACE: NS }, log: () => {} }), list: (p) => listBucket(STORAGE, 'owner', p), download: (n) => downloadObject(STORAGE, 'owner', n) });
const tick = async (now = NOW) => runReadingCopies({ ...(await io(JOB, true)), now });
const remake = async (no, apply = true, now = NOW + 60_000) => remakeCopy({ ...(await io(NAME, apply)), no, now });
const jsonAt = async (name) => JSON.parse((await downloadObject(STORAGE, 'owner', name)).toString('utf8'));
const isTest = (no) => no.startsWith('T-');

const PARAS = [['Heading', 'The Clerk'], ...OPENING.map((t) => ['Body', t, { jc: 'center' }]), ['Body', 'Ada waved from the ferry.'], ['Body', prose(1)], ['Body', 'Then Nwosu’s cart went by.'], ['Body', prose(4)]];
/** An entry as the Function leaves one, with its copy made by the job. */
async function entry(no, paras = PARAS) {
  const object = `${isTest(no) ? 'test/' : ''}entries/${no}/manuscript.docx`;
  const generation = await upload(object, pagesDocx(paras));
  await put(isTest(no) ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no), { state: 'standing', title: 'An Invented Title', eligibility: { status: 'eligible' }, file: { object, generation, type: DOCX } });
  await put(`${isTest(no) ? 'fifty_to_one/test/identities' : 'fifty_to_one_identities'}/${no}`, { fullName: 'Ada Nwosu' });
  await tick();
  return COPY_PATHS.copy(no, isTest(no));
}
/** The stored copy changed as an older version of the script might have made it. */
async function spoil(path, change, changeHits) {
  const rec = await get(path);
  const copy = await jsonAt(rec.object), hits = await jsonAt(rec.hitsObject);
  change(copy); await upload(rec.object, JSON.stringify(copy));
  if (changeHits) { hits.hits = changeHits(hits.hits); await upload(rec.hitsObject, JSON.stringify(hits)); await put(`${path}/hits`, hits.hits.length); await put(`${path}/hitKeys`, Object.fromEntries(hits.hits.map((h) => [h.key, true]))); }
}
const allHeadings = (copy) => { for (const p of copy.paragraphs) { p.k = 'h'; delete p.c; } };
async function settleAndClear(no, passage) {
  const { hits } = (await names({ action: 'hits', entryNo: no })).body;
  for (const h of hits) assert.equal((await names({ action: 'decide', entryNo: no, key: h.key, decision: h.match === 'Ada' ? 'keep' : 'out' })).status, 200);
  if (passage !== undefined) assert.equal((await names({ action: 'passage', entryNo: no, para: passage, on: true })).status, 200);
  assert.equal((await names({ action: 'clear', entryNo: no })).status, 200);
  return hits;
}

test('no words change: the copy is right, her choices, passages and clearing stand, and the job writes the judges’ copy', async () => {
  const path = await entry('T-001');
  await spoil(path, allHeadings);
  const hits = await settleAndClear('T-001', 5);
  await tick();
  const [rec, check, manuscript] = [await get(path), await get(COPY_PATHS.check('T-001', true)), await get(FTO_PATHS.testEntry('T-001'))];
  assert.ok(judgesCopyReady(rec, check));
  assert.ok((await checkCopies(await io(NAME, false)))[0].marks.includes('headings over a tenth'));

  // the dry run says what would happen, and writes nothing
  const files = await listObjects('');
  const dry = await remake('T-001', false);
  assert.deepEqual([dry.applied, dry.sameWords, dry.clearingStands, dry.before.headings, dry.after.headings, dry.after.centred], [false, true, true, 8, 1, 3]);
  assert.deepEqual([await get(path), await get(COPY_PATHS.check('T-001', true)), await listObjects('')], [rec, check, files]);

  const o = await remake('T-001');
  assert.deepEqual([o.applied, o.sameWords, o.wasCleared, o.clearingStands, o.kept, o.unsettled, o.lost], [true, true, true, true, 2, 0, 0]);
  const now = await get(path), checked = await get(COPY_PATHS.check('T-001', true));
  assert.equal(now.gen, rec.gen, 'the manuscript’s generation, or the job would make it again');
  assert.notEqual(now.object, rec.object);
  assert.deepEqual((await listObjects(COPY_OBJECTS.prefix('T-001', true))).sort(), [now.object, now.hitsObject].sort(), 'the old copy, hits and judges’ copy are gone');
  assert.deepEqual(checked, { ...check, version: check.version + 1 }, 'the version raised by one, nothing else');
  assert.ok(!judgesCopyReady(now, checked));
  assert.deepEqual(await get(FTO_PATHS.testEntry('T-001')), manuscript, 'the entry isn’t touched');

  const t = await tick(NOW + 120_000);
  assert.deepEqual([t.made, t.judges], [0, 1]);
  const after = await get(path);
  assert.ok(judgesCopyReady(after, checked));
  const judges = await jsonAt(after.judges.object);
  assert.deepEqual(judges.paragraphs.map((p) => p.k + (p.c ? 'c' : '')), ['h', 'pc', 'pc', 'pc', 'p', 'p', 'p', 'p']);
  assert.match(paragraphText(judges.paragraphs[6]), new RegExp(`Then ${NAME_REMOVED.replace(/[[\]]/g, '\\$&')}`));
  assert.equal(hits.length, 2);
  // and again, as often as it's needed
  assert.equal((await remake('T-001', true, NOW + 180_000)).clearingStands, true);
  assert.equal((await listObjects(COPY_OBJECTS.prefix('T-001', true))).length, 2);
});

test('no words change, but there’s a hit she hasn’t seen: back on her list, her other choices kept', async () => {
  const path = await entry('T-001');
  await spoil(path, () => {}, (hits) => hits.filter((h) => h.match !== 'Ada'));
  await settleAndClear('T-001', 5);
  await tick();
  const o = await remake('T-001');
  assert.deepEqual([o.sameWords, o.wasCleared, o.clearingStands, o.kept, o.unsettled], [true, true, false, 1, 1]);
  const s = (await names({ action: 'state', entryNo: 'T-001' })).body;
  assert.deepEqual([s.cleared, s.hits, s.settled, s.passages[5]], [null, 2, 1, true]);
  assert.equal((await tick()).judges, 0);
  const left = (await names({ action: 'hits', entryNo: 'T-001' })).body.hits.find((h) => !s.decisions[h.key]);
  assert.match(left.key, HIT_KEY);
  assert.equal((await names({ action: 'decide', entryNo: 'T-001', key: left.key, decision: 'keep' })).status, 200);
  assert.equal((await names({ action: 'clear', entryNo: 'T-001' })).status, 200);
  assert.equal((await tick()).judges, 1);
});

test('any words changed: all of it goes back to her', async () => {
  const path = await entry('F2O-001');
  await spoil(path, (c) => { c.paragraphs[5].runs[0].t += ' And more.'; });
  await settleAndClear('F2O-001', 5);
  const v = (await get(COPY_PATHS.check('F2O-001'))).version;
  const o = await remake('F2O-001');
  assert.deepEqual([o.sameWords, o.clearingStands, o.kept, o.unsettled], [false, false, 0, 2]);
  assert.deepEqual(await get(COPY_PATHS.check('F2O-001')), { version: v + 1 });
});

test('what stands: a choice only on the same words in the same place; something taken out and not found again', () => {
  const h = (key, end, over = {}) => ({ key, where: 'page', para: 1, start: Number(key.split('_')[1]), end, ...over });
  const of = (oldHits, newHits, decisions) => carryOver({ sameWords: true, check: { decisions, cleared: { at: 1 } }, oldHits, newHits });
  assert.deepEqual(of([h('p1_0', 3)], [h('p1_0', 3)], { p1_0: 'keep' }), { stands: true, dropped: [], kept: 1, unsettled: 0, lost: 0 });
  assert.deepEqual(of([h('p1_0', 3)], [h('p1_0', 9)], { p1_0: 'keep' }), { stands: false, dropped: ['p1_0'], kept: 0, unsettled: 1, lost: 0 }, 'a longer hit is a new one');
  assert.deepEqual(of([h('p1_0', 3), h('p1_5', 9)], [h('p1_0', 3)], { p1_0: 'out', p1_5: 'out' }), { stands: false, dropped: ['p1_5'], kept: 1, unsettled: 0, lost: 1 });
  assert.equal(of([h('p1_0', 3), h('p1_5', 9)], [h('p1_0', 3)], { p1_0: 'out', p1_5: 'keep' }).stands, true);
});

test('it refuses a withdrawn, ineligible or unknown entry, and a real one in a round unless nothing of hers changes', async () => {
  const path = await entry('F2O-001');
  const no = (n, re) => assert.rejects(remake(n), re);
  await no('F2O-404', /no such entry/); await no('../x', /isn’t an entry number/); await no(undefined, /isn’t an entry number/);
  const at = FTO_PATHS.entry('F2O-001');
  await put(`${at}/state`, 'void'); await no('F2O-001', /withdrawn/);
  await put(`${at}/state`, 'standing'); await put(`${at}/eligibility/status`, 'ineligible'); await no('F2O-001', /ineligible/);
  await put(`${at}/eligibility/status`, 'eligible');
  const before = await get(path);
  await put('fifty_to_one/rounds/one', { state: 'open', piles: { someone: { 'F2O-001': { at: 1 } } } });
  await no('F2O-001', /already in a round/);                       // not cleared, so nothing stands
  assert.deepEqual(await get(path), before);
  assert.equal((await listObjects(COPY_OBJECTS.prefix('F2O-001'))).length, 2, 'and nothing was written');
  await settleAndClear('F2O-001');
  assert.equal((await remake('F2O-001')).clearingStands, true);
  await put(`${at}/file/generation`, '1'); await no('F2O-001', /no copy of this manuscript/);
});

test('she makes a choice while the copy is being made: refused, her choice kept, no file left behind', async () => {
  const path = await entry('T-001');
  const parts = await io(NAME, true), before = await get(path);
  const [key] = Object.keys(before.hitKeys);
  let done = false;
  const guard = { ...parts.guard, storage: async (...a) => { const r = await parts.guard.storage(...a); if (!done) { done = true; await names({ action: 'decide', entryNo: 'T-001', key, decision: 'keep' }); } return r; } };
  await assert.rejects(remakeCopy({ ...parts, guard, no: 'T-001', now: NOW + 60_000 }), /changed meanwhile/);
  assert.deepEqual(await get(path), before);
  assert.equal((await get(COPY_PATHS.check('T-001', true))).decisions[key], 'keep');
  assert.deepEqual((await listObjects(COPY_OBJECTS.prefix('T-001', true))).sort(), [before.object, before.hitsObject].sort());
});

test('the command prints numbers and counts only', async () => {
  await entry('T-001');
  for (const args of [['--check'], ['--entry', 'T-001'], ['--entry', 'T-001', '--apply'], ['--entry', 'T-404']]) {
    const r = spawnSync(process.execPath, ['scripts/fifty-to-one/remake-copy.mjs', ...args], { cwd: new URL('../../', import.meta.url).pathname, encoding: 'utf8', timeout: 60_000, env: { ...process.env, GUARD_DB_NAMESPACE: NS, NODE_NO_WARNINGS: '1' } });
    const out = `${r.stdout}${r.stderr}`;
    assert.equal(r.status, args[1] === 'T-404' ? 1 : 0, out);
    if (args[1] !== 'T-404') assert.match(out, /words \d+ · headings 1 · centred 3 · paragraphs 8 · longest \d+ · set apart 0/);
    for (const s of ['Ada', 'Nwosu', 'Clerk', 'Harbour', 'Invented', 'ferry', 'manuscript.docx']) assert.ok(!out.includes(s), s);
  }
});

test('nothing reached outside the emulators', () => assert.deepEqual(refused, []));
