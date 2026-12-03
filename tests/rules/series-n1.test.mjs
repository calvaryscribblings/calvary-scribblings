// SERIES-N1 — a deleted instalment's NUMBER can be reused; its KEY never is, and nothing a
// reader kept on the deleted one ever appears on its successor. Against the real rules.
//
//   npm run test:rules   (emulator, demo- project, invented ids only — nothing reads or writes
//                         production)
//
// The writer's identity logic is the shared pure module (app/lib/series/numbering.js): the key is
// minted by mintInstalmentKey(), whose isTaken reads here go through the rules as a founder, and
// the number is checked by ordinalHolder() over the live rows a founder reads. The client SDK
// wrapper in admin-writes.js is driven end to end by tests/series/w38-editor.spec.mjs.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, seed, assertFails, assertSucceeds, OWNER, FOUNDER_A } from './helpers.mjs';
import { deletionPlan } from '../../app/lib/series/deletion.js';
import { mintInstalmentKey, newInstalmentKey, nextOrdinal, ordinalHolder, renumberPatch, KEY_SUFFIX_LENGTH } from '../../app/lib/series/numbering.js';
import { resolveCards } from '../../app/lib/continueReading/model.js';

const SERIES = 'n1-series';
const OLD = `${SERIES}-i3`;          // a legacy key, exactly as production holds them
const DAY = 86_400_000;
const fixed = (b) => () => new Uint8Array(KEY_SUFFIX_LENGTH).fill(b);
const seq = (...bs) => { let i = 0; return () => new Uint8Array(KEY_SUFFIX_LENGTH).fill(bs[i++ % bs.length]); };

let env, owner, founder;
before(async () => {
  env = await makeEnv();
  owner = env.authenticatedContext(OWNER).database();
  founder = env.authenticatedContext(FOUNDER_A).database();
});
after(async () => { await env?.cleanup(); });

const row = (ordinal, extra = {}) => ({
  schemaVersion: 1, seriesId: SERIES, ordinal, releaseAtMs: Date.now() - DAY, freeForGold: true,
  status: 'published', addedAt: 1, updatedAt: 1, ...extra,
});
const detail = (title) => ({ schemaVersion: 1, title, author: 'A', authorUid: 'a-uid', authorHandle: 'a', updatedAt: 1 });

beforeEach(async () => {
  await env.clearDatabase();
  await seed(env, {
    [`series/${SERIES}`]: { schemaVersion: 1, slug: SERIES, title: 'N1', synopsis: 's', status: 'published', addedAt: 1, updatedAt: 1 },
    [`series_instalments/${SERIES}-i1`]: row(1),
    [`series_instalments/${SERIES}-i2`]: row(2),
    [`series_instalments/${OLD}`]: row(3),
    [`series_instalments_detail/${SERIES}-i1`]: detail('One'),
    [`series_instalments_detail/${SERIES}-i2`]: detail('Two'),
    [`series_instalments_detail/${OLD}`]: detail('Three, the first time'),
    // What the endpoint writes for a reader in the room (all `.write: false` to clients).
    [`series_notes/${OLD}/n1`]: { uid: OWNER, kind: 'else', text: 'about the old three', createdAt: 1 },
    [`series_room_members/${OLD}/${OWNER}`]: 1,
  });
});

/** The admin's identity work, through the rules as a founder. */
const isTaken = async (id) => {
  const [r, d, t] = await Promise.all([
    founder.ref(`series_instalments/${id}`).get(),
    founder.ref(`series_instalments_detail/${id}`).get(),
    founder.ref(`series_instalments_deleted/${id}`).get(),
  ]);
  return r.exists() || d.exists() || t.exists();
};
const liveRows = async () => {
  const snap = await founder.ref('series_instalments').orderByChild('seriesId').equalTo(SERIES).get();
  return snap.val() || {};
};
async function deleteAs(id) {
  const r = (await founder.ref(`series_instalments/${id}`).get()).val();
  const plan = deletionPlan({ id, seriesId: SERIES, ordinal: r.ordinal });
  const patch = {};
  for (const p of plan.dbPaths) patch[p] = null;
  patch[plan.tombstonePath] = plan.tombstone;
  await assertSucceeds(founder.ref().update(patch));
}
async function createAs(ordinal, title, random) {
  const rows = await liveRows();
  assert.equal(ordinalHolder(rows, ordinal), null, `number ${ordinal} is still held`);
  const id = await mintInstalmentKey(SERIES, isTaken, random ? { random } : {});
  await assertSucceeds(founder.ref().update({ [`series_instalments/${id}`]: row(ordinal), [`series_instalments_detail/${id}`]: detail(title) }));
  return id;
}

/** Everything the reader kept, read as the reader (or as a founder where only a founder may). */
async function whatTheReaderHas(id) {
  return {
    position: (await owner.ref(`series_reading_progress/${OWNER}/${id}`).get()).val(),
    finished: (await owner.ref(`series_finished/${OWNER}/${id}`).get()).val(),
    read: (await owner.ref(`users/${OWNER}/readInstalments/${id}`).get()).val(),
    member: (await owner.ref(`series_room_members/${id}/${OWNER}`).get()).val(),
    notes: (await founder.ref(`series_notes/${id}`).get()).val(),
  };
}
const NOTHING = { position: null, finished: null, read: null, member: null, notes: null };

describe('N1 · a deleted number is reused under a new key, and the reader keeps nothing on it', () => {
  test('⚠ THE SUCCESSOR TO A DELETED INSTALMENT 3 IS A NEW INSTALMENT 3, WITH NOTHING OF THE OLD ONE', async () => {
    // The reader reads the old three to the end: a position, a finished mark, a read.
    await assertSucceeds(owner.ref(`series_reading_progress/${OWNER}/${OLD}`).set({ fraction: 0.6, updatedAt: 1 }));
    await assertSucceeds(owner.ref(`series_finished/${OWNER}/${OLD}`).set(Date.now() - 1000));
    await assertSucceeds(owner.ref(`users/${OWNER}/readInstalments/${OLD}`).set(true));
    const before = await whatTheReaderHas(OLD);
    assert.equal(before.position.fraction, 0.6);
    assert.ok(before.finished && before.read && before.member && before.notes, 'the fixture is not what the test thinks');

    await deleteAs(OLD);
    // Ruling 40: the number is free again; the admin offers it.
    assert.equal(nextOrdinal(await liveRows()), 3);
    const succ = await createAs(3, 'Three, the second time');

    assert.notEqual(succ, OLD, 'the successor was given the deleted key');
    assert.deepEqual(await whatTheReaderHas(succ), NOTHING, 'the successor inherited the reader’s data');
    // The reader's own records on the old key are untouched (deletion spares them), and inert.
    assert.equal((await whatTheReaderHas(OLD)).position.fraction, 0.6);

    // Continue Reading: the old position resolves to no card, and nothing is drawn for the
    // successor at 60%.
    const instalments = {
      [OLD]: { row: (await founder.ref(`series_instalments/${OLD}`).get()).val(), series: { status: 'published', title: 'N1' } },
      [succ]: { row: (await founder.ref(`series_instalments/${succ}`).get()).val(), series: { status: 'published', title: 'N1' } },
    };
    const cards = resolveCards([{ kind: 'instalment', id: OLD, fraction: 0.6, updatedAt: 1 }], { instalments, tier: 'gold', subscriptionTier: 'gold' });
    assert.deepEqual(cards, [], 'a position on the deleted instalment drew a card');

    // TWIN — the scheme this round replaced. Had the key been derived from the number, the
    // successor would sit at the old key and every one of the reader's records would be on it.
    const derived = `${SERIES}-i${3}`;
    const inherited = await whatTheReaderHas(derived);
    assert.throws(() => assert.deepEqual(inherited, NOTHING),
      'MUTATION TWIN DID NOT FAIL: a number-derived key would not have inherited anything, so the check above proves nothing');
  });

  test('a number held by a live instalment is refused, and is free the moment it is deleted', async () => {
    await assert.rejects(createAs(2, 'A second two'), /still held/);
    await deleteAs(`${SERIES}-i2`);
    const id = await createAs(2, 'A second two');
    assert.equal((await founder.ref(`series_instalments/${id}/ordinal`).get()).val(), 2);
    assert.equal(ordinalHolder(await liveRows(), 2)?.id, id);
  });
});

describe('N1 · a retired key is never reissued', () => {
  test('⚠ the mint reads the tombstone through the rules and skips the retired key', async () => {
    const first = await createAs(4, 'Four', fixed(7));
    assert.equal(first, newInstalmentKey(SERIES, { random: fixed(7) }));
    await deleteAs(first);
    assert.ok((await founder.ref(`series_instalments_deleted/${first}`).get()).exists());

    // The same bytes come up first; the mint must pass over them.
    const again = await createAs(4, 'Four again', seq(7, 9));
    assert.notEqual(again, first, 'a retired key was issued again');
    assert.equal(again, newInstalmentKey(SERIES, { random: fixed(9) }));

    // TWIN — without the tombstone the same bytes WOULD have reissued the retired key.
    const naive = await mintInstalmentKey(SERIES, async (id) => (await founder.ref(`series_instalments/${id}`).get()).exists(), { random: seq(7, 9) });
    assert.equal(naive, first, 'MUTATION TWIN DID NOT FAIL: the tombstone check is not what saved the key');
  });

  test('a legacy key that was deleted stays retired too', async () => {
    await deleteAs(OLD);
    assert.equal(await isTaken(OLD), true);
  });
});

describe('N1 · renumbering moves nothing', () => {
  test('changing 2 to 5 rewrites the number; the key, the detail and every reader record stay where they were', async () => {
    const id = `${SERIES}-i2`;
    await assertSucceeds(owner.ref(`series_reading_progress/${OWNER}/${id}`).set({ fraction: 0.25, updatedAt: 1 }));
    await assertSucceeds(owner.ref(`series_finished/${OWNER}/${id}`).set(Date.now() - 1000));
    await seed(env, { [`series_notes/${id}/n9`]: { uid: OWNER, kind: 'else', text: 'on two', createdAt: 1 }, [`series_room_members/${id}/${OWNER}`]: 1 });
    const before = await whatTheReaderHas(id);
    const detailBefore = (await founder.ref(`series_instalments_detail/${id}`).get()).val();

    assert.equal(ordinalHolder(await liveRows(), 5, { except: id }), null);
    await assertSucceeds(founder.ref().update(renumberPatch({ id, seriesId: SERIES, ordinal: 5, now: Date.now() })));

    assert.equal((await founder.ref(`series_instalments/${id}/ordinal`).get()).val(), 5);
    assert.deepEqual(await whatTheReaderHas(id), before, 'a reader record moved');
    assert.deepEqual((await founder.ref(`series_instalments_detail/${id}`).get()).val(), detailBefore, 'the detail record changed');
    assert.equal((await founder.ref(`series_instalments/${SERIES}-i5`).get()).exists(), false, 'the record moved to a number-shaped key');
    // And 2 is free for something else now.
    assert.equal(ordinalHolder(await liveRows(), 2), null);
  });

  test('a reader cannot renumber anything', async () => {
    await assertFails(owner.ref().update(renumberPatch({ id: `${SERIES}-i2`, seriesId: SERIES, ordinal: 9, now: Date.now() })));
  });
});
