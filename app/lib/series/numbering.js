// SERIES-N1 — AN INSTALMENT'S KEY AND ITS NUMBER ARE TWO THINGS (ruling 40, 2 Dec 2026).
//
// Pure: no Firebase, no clock it isn't handed, so node --test and the rules suite both load it.
// admin-writes.js does the reads and the write; this decides.
//
// ── THE KEY IS PERMANENT, AND IT IS NOT THE NUMBER ─────────────────────────────────────────
//
// Until N1 the key was `<seriesSlug>-i<ordinal>`. Every record a reader keeps on an instalment is
// filed under that key: the saved position (series_reading_progress/{uid}/{key}), the Continue
// Reading hide, the finished mark (series_finished), the room membership and the notes
// (series_room_members, series_notes and the rest of the room), the read (users/{uid}/
// readInstalments, the reads ledger). So a key that is ever issued twice hands one instalment's
// readers' data to another, quietly. That is why R31 burned the NUMBER on deletion. Ruling 40
// says readers read the number as the reading order and a gap reads as a fault, so the number
// has to be reusable — and the only way that is safe is for the key not to be the number.
//
// A new key is `<seriesSlug>-<8 characters>` from the 32-character alphabet below: lower-case,
// URL-safe, inside INSTALMENT_ID_RE, readable in a log because it starts with the series. The
// alphabet has no `i` (nor l, o, u: Crockford's base 32), so a new key can never end in the old
// `-i<digits>` shape, and nothing that once parsed a number out of a key could find one in it.
// 8 characters are 40 bits. The mint still checks every candidate against the live row, the
// detail record and the tombstone, so a key is never issued if it exists or ever existed.
//
// EXISTING KEYS STAY AS THEY ARE. `beta-princess-i3` remains that instalment's key for good. If
// its number changes, the `i3` in the key simply stops meaning anything, and nothing reads it.
//
// ── THE NUMBER IS A LABEL ──────────────────────────────────────────────────────────────────
//
// `ordinal` on the public row. Unique among a series' live instalments (any status: a deleted
// one has no row), editable in the admin, and offered as highest live + 1. A deleted
// instalment's number is free the moment its row goes. Renumbering writes the number and
// nothing else: no key, no reader record, no file moves.
//
// Uniqueness is the writer's check, a read then a write, as R31 accepted for the create: a rules
// expression can't query siblings, there are two admin accounts, and the failure is a visible
// duplicate an editor fixes. See createInstalment() and renumberInstalment().

import { INSTALMENTS_PATH, SERIES_PATH } from './schema.js';

/** Crockford's base 32, lower-case: no i, l, o or u. 32 characters, so a byte & 31 is uniform. */
export const KEY_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const KEY_SUFFIX_LENGTH = 8;

/** The shape every key had before N1. Recognised so a test can prove a new key never has it. */
export const LEGACY_KEY_RE = /-i\d+$/;

const SERIES_SLUG_RE = /^[a-z0-9-]+$/;
const MAX_KEY = 128; // INSTALMENT_ID_RE's bound

/** Admin-only copy. Nothing here is shown to a reader. */
export const NUMBER_COPY = {
  label: 'Number',
  help: 'The reading order readers see. Changing it moves nothing: readers keep their place, their notes and their finished mark.',
  notANumber: 'The number must be a whole number, 1 or more.',
  taken: (n) => `Instalment ${n} already exists in this series. Choose a number no other instalment has.`,
  change: (n) => `Change to ${n}`,
  changed: (n) => `Now instalment ${n}. The series page, the instalment page and the notes room show the new number the next time they’re opened. Links already shared still open it.`,
  noKey: 'Couldn’t find an unused key for the new instalment. Try again.',
};

function randomBytes(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/**
 * A fresh key for an instalment of `seriesId`. Takes NO number: there is nothing to derive from.
 * `random(n)` returns n bytes; the default is the platform's CSPRNG (browser and Node 22 alike).
 */
export function newInstalmentKey(seriesId, { random = randomBytes } = {}) {
  if (typeof seriesId !== 'string' || !seriesId || !SERIES_SLUG_RE.test(seriesId)) {
    throw new Error('newInstalmentKey: a series slug is required');
  }
  if (seriesId.length + 1 + KEY_SUFFIX_LENGTH > MAX_KEY) throw new Error('newInstalmentKey: the series slug is too long for a key');
  const bytes = random(KEY_SUFFIX_LENGTH);
  let suffix = '';
  for (let i = 0; i < KEY_SUFFIX_LENGTH; i++) suffix += KEY_ALPHABET[bytes[i] & 31];
  return `${seriesId}-${suffix}`;
}

/**
 * A key that is not taken. `isTaken(key)` must answer for the live row, the detail record AND the
 * tombstone (series_instalments_deleted), so a retired key is never issued again. A read that
 * fails throws out of here: an unanswered question is not "free".
 */
export async function mintInstalmentKey(seriesId, isTaken, { random, tries = 8 } = {}) {
  for (let i = 0; i < tries; i++) {
    const key = newInstalmentKey(seriesId, random ? { random } : {});
    if (!(await isTaken(key))) return key;
  }
  throw new Error('mintInstalmentKey: no unused key found');
}

function toList(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  return Object.entries(v || {}).map(([id, r]) => ({ ...(r || {}), id }));
}

/**
 * The number the admin offers for a new instalment: the highest LIVE number + 1. Tombstones play
 * no part (ruling 40): delete the top instalment and its number is offered again.
 */
export function nextOrdinal(rows) {
  const ords = toList(rows).map((r) => (Number.isInteger(r?.ordinal) ? r.ordinal : 0));
  return Math.max(0, ...ords) + 1;
}

/** The live instalment already holding `ordinal`, other than `except`; null when it's free. */
export function ordinalHolder(rows, ordinal, { except = null } = {}) {
  return toList(rows).find((r) => r.ordinal === ordinal && r.id !== except) || null;
}

/** null when `v` can be an instalment number, otherwise the admin's message. */
export function checkOrdinal(v) {
  return Number.isInteger(v) && v >= 1 ? null : NUMBER_COPY.notANumber;
}

/**
 * The whole of a renumber, as one multi-path patch: the number, the row's updatedAt and the
 * parent's. Addressed to the key it was given; nothing keyed to the instalment is in it.
 */
export function renumberPatch({ id, seriesId, ordinal, now }) {
  if (!id || typeof id !== 'string') throw new Error('renumberPatch: id is required');
  if (!seriesId || typeof seriesId !== 'string') throw new Error('renumberPatch: seriesId is required');
  if (checkOrdinal(ordinal)) throw new Error('renumberPatch: ordinal must be a positive integer');
  return {
    [`${INSTALMENTS_PATH}/${id}/ordinal`]: ordinal,
    [`${INSTALMENTS_PATH}/${id}/updatedAt`]: now,
    [`${SERIES_PATH}/${seriesId}/updatedAt`]: now,
  };
}
