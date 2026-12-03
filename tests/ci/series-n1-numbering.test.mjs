// SERIES-N1 — AN INSTALMENT'S NUMBER IS A LABEL; ITS KEY IS PERMANENT (ruling 40).
//
//   node --test tests/ci/series-n1-numbering.test.mjs        (pure; no emulator, no network)
//
// Until N1 an instalment's key was built from its number (`<slug>-i<ordinal>`), so deleting one
// burned the number: reusing the key would have handed the old instalment's saved positions,
// notes, finished marks, room membership and reads to the new one. Ruling 40 makes the number
// reusable, which is only safe once the KEY is no longer the number. This file holds:
//
//   · the key scheme: never derived from the number, never in the old `-i<n>` shape, never a key
//     that is already taken or tombstoned;
//   · the number: next = highest LIVE number + 1, a deleted number is offered again, two live
//     instalments can't share one, and renumbering writes the number and nothing else;
//   · the writer's source: no path left that builds a key from a number.
//
// Every claim has a MUTATION TWIN (mustFail), the same discipline as series-deletion.test.mjs.
// The reader-data half (a successor never sees its predecessor's position, notes or finished
// mark) runs against the real rules on the emulator: tests/rules/series-n1.test.mjs.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  KEY_ALPHABET, KEY_SUFFIX_LENGTH, LEGACY_KEY_RE,
  newInstalmentKey, mintInstalmentKey, nextOrdinal, ordinalHolder, checkOrdinal, renumberPatch,
  NUMBER_COPY,
} from '../../app/lib/series/numbering.js';
import * as deletion from '../../app/lib/series/deletion.js';
import { INSTALMENT_ID_RE, INSTALMENTS_PATH, SERIES_PATH } from '../../app/lib/series/schema.js';

function mustFail(label, fn) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  assert.ok(threw, `MUTATION TWIN DID NOT FAIL: "${label}" passes against a broken input, so the original assertion proves nothing`);
}
async function mustReject(label, fn) {
  let threw = false;
  try { await fn(); } catch { threw = true; }
  assert.ok(threw, `MUTATION TWIN DID NOT FAIL: "${label}"`);
}
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}
/** A deterministic byte source: each call returns the next fixed block. */
const bytesFrom = (...blocks) => { let i = 0; return (n) => Uint8Array.from(blocks[i++ % blocks.length].slice(0, n)); };
const ZEROS = new Array(KEY_SUFFIX_LENGTH || 8).fill(0);
const ONES = new Array(KEY_SUFFIX_LENGTH || 8).fill(1);

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('N1 · the key scheme', () => {
  test('a new key is `<series>-<suffix>`: readable, URL-safe, and inside INSTALMENT_ID_RE', () => {
    const k = newInstalmentKey('beta-princess');
    assert.match(k, new RegExp(`^beta-princess-[${KEY_ALPHABET}]{${KEY_SUFFIX_LENGTH}}$`));
    assert.ok(INSTALMENT_ID_RE.test(k), `${k} would be refused by the stream endpoint`);
    assert.equal(encodeURIComponent(k), k, 'the key is not URL-safe as it stands');
    mustFail('the key is inside INSTALMENT_ID_RE', () => assert.ok(INSTALMENT_ID_RE.test(`${k}/..`)));
  });

  test('the key takes no number: the same series and the same bytes give the same key whatever the number', () => {
    // newInstalmentKey has no ordinal parameter at all. Its arity is the proof that nothing can
    // derive from the number, and the call below would ignore an extra one if it were passed.
    assert.equal(newInstalmentKey.length <= 2, true);
    const r = () => bytesFrom(ZEROS);
    assert.equal(newInstalmentKey('x', { random: r() }), newInstalmentKey('x', { random: r() }));
    assert.notEqual(newInstalmentKey('x', { random: bytesFrom(ZEROS) }), newInstalmentKey('x', { random: bytesFrom(ONES) }),
      'the suffix does not come from the random source');
    mustFail('the suffix depends on the bytes', () =>
      assert.notEqual(newInstalmentKey('x', { random: bytesFrom(ZEROS) }), newInstalmentKey('x', { random: bytesFrom(ZEROS) })));
  });

  test('⚠ A NEW KEY CAN NEVER HAVE THE OLD SHAPE — no `i` in the alphabet, so `-i<n>` is unreachable', () => {
    assert.ok(!KEY_ALPHABET.includes('i'), 'the alphabet has an i, so a new key could read as `-i3`');
    for (let b = 0; b < 256; b++) {
      const k = newInstalmentKey('x', { random: () => new Uint8Array(KEY_SUFFIX_LENGTH).fill(b) });
      assert.ok(!LEGACY_KEY_RE.test(k), `${k} has the old number-shaped form`);
    }
    // 1000 real draws: none number-shaped, all distinct.
    const seen = new Set();
    for (let n = 0; n < 1000; n++) {
      const k = newInstalmentKey('x');
      assert.ok(!LEGACY_KEY_RE.test(k), k);
      seen.add(k);
    }
    assert.equal(seen.size, 1000, 'two draws in a thousand collided: the suffix is too short');
    assert.ok(LEGACY_KEY_RE.test('beta-princess-i3'), 'LEGACY_KEY_RE no longer recognises the old shape');
    mustFail('the old shape is recognised', () => assert.ok(!LEGACY_KEY_RE.test('beta-princess-i12')));
  });

  test('the suffix carries at least 40 bits, and the alphabet is 32 URL-safe lower-case characters', () => {
    assert.equal(KEY_ALPHABET.length, 32);
    assert.equal(new Set(KEY_ALPHABET).size, 32);
    assert.match(KEY_ALPHABET, /^[0-9a-z]+$/);
    assert.ok(KEY_SUFFIX_LENGTH * 5 >= 40);
  });

  test('a series slug too long for the key is refused, not truncated', () => {
    assert.throws(() => newInstalmentKey('a'.repeat(128)), /too long/);
    assert.throws(() => newInstalmentKey(''), /series/);
    assert.throws(() => newInstalmentKey('bad/slug'), /series/);
  });
});

describe('N1 · minting: a key that is taken or retired is never issued', () => {
  test('a taken key is skipped, and the next draw is used', async () => {
    const first = newInstalmentKey('x', { random: bytesFrom(ZEROS) });
    const taken = new Set([first]);
    const k = await mintInstalmentKey('x', async (id) => taken.has(id), { random: bytesFrom(ZEROS, ONES) });
    assert.notEqual(k, first);
    assert.equal(k, newInstalmentKey('x', { random: bytesFrom(ONES) }));
    await mustReject('a taken key is skipped', async () =>
      assert.notEqual(await mintInstalmentKey('x', async () => false, { random: bytesFrom(ZEROS, ONES) }), first));
  });

  test('⚠ A RETIRED KEY IS NEVER REISSUED — a tombstone makes a key taken', async () => {
    // The caller's isTaken reads the row, the detail and the tombstone. A key that exists only
    // as a tombstone is taken.
    const retired = newInstalmentKey('x', { random: bytesFrom(ZEROS) });
    const tombstones = { [retired]: { seriesId: 'x', ordinal: 3, deletedAt: 1 } };
    const isTaken = async (id) => deletion.isTombstoned(tombstones, id);
    const k = await mintInstalmentKey('x', isTaken, { random: bytesFrom(ZEROS, ONES) });
    assert.notEqual(k, retired);
    await mustReject('the tombstone is consulted', async () =>
      assert.notEqual(await mintInstalmentKey('x', async () => false, { random: bytesFrom(ZEROS) }), retired));
  });

  test('when every draw is taken, minting fails loudly instead of returning a taken key', async () => {
    await assert.rejects(mintInstalmentKey('x', async () => true, { tries: 4 }), /no unused key/);
  });

  test('an isTaken that cannot answer stops the mint (a failed read is not "free")', async () => {
    await assert.rejects(mintInstalmentKey('x', async () => { throw new Error('denied'); }), /denied/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('N1 · the number: next = highest live + 1, and a deleted number is free again', () => {
  test('deleting the TOP instalment offers its number again', () => {
    const afterDeletingFour = [{ ordinal: 1 }, { ordinal: 2 }, { ordinal: 3 }];
    assert.equal(nextOrdinal(afterDeletingFour), 4);
    mustFail('the deleted number is offered', () => assert.equal(nextOrdinal(afterDeletingFour), 5));
  });

  test('the tombstones play no part any more — passing them changes nothing', () => {
    const rows = [{ ordinal: 1 }, { ordinal: 2 }];
    const tombstones = { 'x-i3': { seriesId: 'x', ordinal: 3, deletedAt: 1 } };
    assert.equal(nextOrdinal(rows, tombstones), 3);
    assert.equal(nextOrdinal({ 'x-i1': { ordinal: 1 } }), 2);
    assert.equal(nextOrdinal([]), 1);
    assert.equal(nextOrdinal(null), 1);
    mustFail('tombstones are ignored', () => assert.equal(nextOrdinal(rows, tombstones), 4));
  });

  test('the old burn-counting function is gone from deletion.js', () => {
    assert.equal(deletion.nextFreeOrdinal, undefined, 'nextFreeOrdinal still exists and still burns numbers');
    assert.equal(typeof deletion.isTombstoned, 'function', 'the tombstone check went with it — keys must stay retired');
  });

  test('a deleted MIDDLE number can be chosen again', () => {
    const rows = [{ id: 'a', ordinal: 1 }, { id: 'b', ordinal: 2 }, { id: 'd', ordinal: 4 }];
    assert.equal(ordinalHolder(rows, 3), null, '3 is free once its instalment is deleted');
    mustFail('3 is free', () => assert.equal(ordinalHolder(rows, 4), null));
  });
});

describe('N1 · two live instalments in one series cannot share a number', () => {
  const rows = [{ id: 'x-aaaa', ordinal: 1 }, { id: 'x-bbbb', ordinal: 2 }];

  test('ordinalHolder names the live instalment already holding a number', () => {
    assert.equal(ordinalHolder(rows, 2)?.id, 'x-bbbb');
    assert.equal(ordinalHolder({ 'x-bbbb': { ordinal: 2 } }, 2)?.id, 'x-bbbb', 'the snapshot shape loses the key');
    assert.equal(ordinalHolder(rows, 3), null);
    mustFail('a clash is found', () => assert.equal(ordinalHolder(rows, 2), null));
  });

  test('an instalment keeping its own number is not a clash with itself', () => {
    assert.equal(ordinalHolder(rows, 2, { except: 'x-bbbb' }), null);
    assert.equal(ordinalHolder(rows, 2, { except: 'x-aaaa' })?.id, 'x-bbbb');
    mustFail('except is honoured', () => assert.equal(ordinalHolder(rows, 2, { except: 'x-aaaa' }), null));
  });

  test('checkOrdinal: a whole number, 1 or more', () => {
    assert.equal(checkOrdinal(1), null);
    assert.equal(checkOrdinal(12), null);
    for (const bad of [0, -1, 1.5, '3', NaN, null, undefined, Infinity]) {
      assert.equal(checkOrdinal(bad), NUMBER_COPY.notANumber, `${String(bad)} was accepted`);
    }
    mustFail('0 is refused', () => assert.equal(checkOrdinal(0), null));
  });
});

describe('N1 · renumbering moves nothing', () => {
  const NOW = 1_800_000_000_000;

  test('the patch is the number and the two updatedAt stamps, and nothing else', () => {
    const p = renumberPatch({ id: 'x-abcd2345', seriesId: 'x', ordinal: 5, now: NOW });
    assert.deepEqual(p, {
      [`${INSTALMENTS_PATH}/x-abcd2345/ordinal`]: 5,
      [`${INSTALMENTS_PATH}/x-abcd2345/updatedAt`]: NOW,
      [`${SERIES_PATH}/x/updatedAt`]: NOW,
    });
    // Every path is under the instalment's own row or the parent's stamp: no reader node, no
    // detail record, no file, no key.
    for (const path of Object.keys(p)) {
      assert.ok(!/series_reading_progress|series_finished|series_notes|series_room_members|readInstalments|reading_position|series_instalments_detail/.test(path), path);
    }
    mustFail('nothing else is written', () => assert.deepEqual(
      { ...p, 'series_reading_progress/u/x-abcd2345': null }, p));
  });

  test('the key never changes in a renumber: the patch addresses the same id it was given', () => {
    const p = renumberPatch({ id: 'beta-princess-i3', seriesId: 'beta-princess', ordinal: 7, now: NOW });
    assert.ok(Object.keys(p).some((k) => k === 'series_instalments/beta-princess-i3/ordinal'),
      'a legacy key keeps its key when its number changes — the `i3` in it stops meaning anything, and that is fine');
    assert.ok(!Object.keys(p).some((k) => /beta-princess-i7/.test(k)), 'the renumber moved the record to a number-shaped key');
  });

  test('a bad number makes no patch', () => {
    assert.throws(() => renumberPatch({ id: 'x-a', seriesId: 'x', ordinal: 0, now: NOW }));
    assert.throws(() => renumberPatch({ id: '', seriesId: 'x', ordinal: 2, now: NOW }));
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('N1 · the writer: nothing builds a key from a number', () => {
  const src = readFileSync(new URL('../../app/lib/series/admin-writes.js', import.meta.url), 'utf8');
  const code = stripComments(src);

  test('instalmentId(slug, ordinal) is gone, and no template builds `-i${…}`', () => {
    assert.ok(!/export function instalmentId\b/.test(code), 'the number-derived key builder is still exported');
    assert.ok(!/-i\$\{/.test(code), 'a key is still built from a number');
  });

  test('createInstalment mints the key, then refuses a number a live instalment holds — before the validators', () => {
    const fn = code.slice(code.indexOf('export async function createInstalment'), code.indexOf('export async function updateInstalment'));
    assert.ok(/mintInstalmentKey\(/.test(fn), 'createInstalment does not mint its key');
    assert.ok(/ordinalHolder\(/.test(fn), 'createInstalment does not check the number against the live instalments');
    assert.ok(fn.indexOf('ordinalHolder(') < fn.indexOf('validateInstalmentDetail('), 'the clash is found after the form is judged');
    assert.ok(fn.indexOf('ordinalHolder(') < fn.indexOf('await update(ref(db)'), 'the clash is checked after the write');
    assert.ok(/mintInstalmentKey\(seriesId, keyIsTaken\)/.test(fn), 'the mint is not asked about retired keys');
    const taken = code.slice(code.indexOf('async function keyIsTaken'), code.indexOf('async function seriesRows'));
    for (const node of ['INSTALMENTS_PATH', 'INSTALMENTS_DETAIL_PATH', 'INSTALMENTS_DELETED_PATH']) {
      assert.ok(new RegExp(`\\$\\{${node}\\}/\\$\\{id\\}`).test(taken), `keyIsTaken does not read ${node}`);
    }
    assert.match(taken, /return row\.exists\(\) \|\| detail\.exists\(\) \|\| dead\.exists\(\);/,
      'keyIsTaken reads the tombstone and then ignores it');
  });

  test('renumberInstalment checks the clash, then writes renumberPatch() and nothing else', () => {
    const at = code.indexOf('export async function renumberInstalment');
    assert.ok(at > 0, 'there is no renumberInstalment');
    const fn = code.slice(at, code.indexOf('\nexport ', at + 10));
    assert.ok(/ordinalHolder\(/.test(fn));
    assert.ok(/renumberPatch\(/.test(fn));
    assert.equal((fn.match(/await update\(/g) || []).length, 1);
    assert.ok(fn.indexOf('ordinalHolder(') < fn.indexOf('await update('));
    assert.ok(/isAdmin\(\)/.test(fn), 'renumberInstalment does not check the admin');
  });

  test('updateInstalment still cannot change the number (renumbering is its own deliberate write)', () => {
    const fn = code.slice(code.indexOf('export async function updateInstalment'), code.indexOf('export async function setInstalmentStatus'));
    assert.ok(/ordinal: existingRow\.ordinal/.test(fn));
  });

  test('the delete still writes the tombstone, in the same update as the removal', () => {
    const fn = code.slice(code.indexOf('export async function deleteInstalment'));
    assert.ok(/patch\[plan\.tombstonePath\] = plan\.tombstone/.test(fn));
  });
});

describe('N1 · the rulings and the notes say what is now true', () => {
  const del = readFileSync(new URL('../../app/lib/series/deletion.js', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../../app/lib/series/schema.js', import.meta.url), 'utf8');

  test('deletion.js: keys are retired, numbers are not', () => {
    assert.match(del, /KEYS ARE RETIRED, NUMBERS AREN.T/);
    assert.doesNotMatch(del, /THE ORDINAL GAP IS PERMANENT/);
    assert.doesNotMatch(del, /instalmentId\(slug, ordinal\)/);
  });

  test('schema.js: the number is a label, the key is not derived from it', () => {
    assert.doesNotMatch(schema, /instalmentId\(\) derives the key from the ordinal/);
    assert.match(schema, /SERIES-N1/);
  });
});
