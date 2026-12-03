// DELETING AN INSTALMENT — the plan, as a pure function.
//
// Deliberately the shape of app/lib/bookstore/withdrawal.js:deletionPlan(): the DECISION about
// what is removed is a pure function over a record, and the WRITER (admin-writes.js) only
// executes what this returns. The bookstore's reason was that "the master is not deleted if
// anyone owns the book" is a ruling, and a ruling that lives inside an async function that
// also talks to Storage cannot be tested without mocking the bucket. The same holds here, and
// the Series adds a second reason: the interesting half of this plan is what it REFUSES to
// touch, and a refusal is only ever provable against a function you can call.
//
// ─────────────────────────────────────────────────────────────────────────────────────────
// THE FOUR RULINGS THIS FUNCTION ENCODES (R31, 31 Aug 2026; 2 and 3 rewritten by SERIES-N1,
// 2 Dec 2026, ruling 40)
// ─────────────────────────────────────────────────────────────────────────────────────────
//
// 1. NOTHING IS HELD BACK, BECAUSE NOBODY OWNS AN INSTALMENT.
//
//    The bookstore holds the master when a purchase exists — deletionPlan() never puts an
//    owned master in a delete list, and its suite fails if it ever does. That precedent has
//    no analogue here and the absence is the answer rather than an oversight: there is no
//    series_purchases node, nothing durable is ever handed to a reader (the only path to the
//    bytes is a ~300-second signed URL from functions/api/series/stream.js), and a Platinum
//    membership is a subscription to a shelf, not a title someone bought. So the EPUB goes.
//    If instalments are ever sold individually, THIS is the function that has to learn about
//    it, and the bookstore's is the shape to copy.
//
// 2. KEYS ARE RETIRED, NUMBERS AREN'T.
//
//    An instalment has a KEY (its id: the address of the row, the detail, the EPUB, and every
//    record a reader keeps on it) and a NUMBER (`ordinal`, the reading order a reader sees).
//    Since SERIES-N1 they are separate: a new key is minted, never derived from the number
//    (app/lib/series/numbering.js), and the number is a label the admin can change.
//
//    The KEY is retired for good. The plan writes a TOMBSTONE at
//    series_instalments_deleted/{key}, and the mint treats a tombstoned key as taken, so a
//    deleted key is never issued again. Keys from before N1 (`beta-princess-i3`) are retired
//    the same way.
//
//    The NUMBER is not. Deleting instalment 3 frees 3: the admin offers the highest LIVE number
//    plus one, and an editor can choose 3 again for a new instalment, which gets a new key.
//    Instalments after it keep their own numbers; deletion renumbers nothing. Before N1 the
//    number was burned too (ruling 40 reversed that): the key was `<slug>-i<ordinal>`, so
//    reusing the number would have reused the key, and that is what ruling 3 forbids.
//
// 3. A READER'S SAVED POSITION IS NOT TOUCHED. IT CAN'T BE, AND THE RETIRED KEY IS WHY THAT IS
//    SAFE RATHER THAN MERELY UNAVOIDABLE.
//
//    series_reading_progress/{uid}/{instalmentId} is `auth.uid == $uid` for BOTH read and
//    write. An admin has no permission to that node, for anyone but themselves, and granting
//    one to service a delete would be a far larger change than a delete button. The same goes
//    for series_finished, users/{uid}/readInstalments and the Continue Reading records. So an
//    orphaned record is a fact of the design, not a choice this function is making.
//
//    On its own an orphan is inert: nothing lists it and the page it indexes no longer exists.
//    It would stop being inert the moment its KEY was reused, and the damage would be quiet.
//    The pin defends the CFI (a replacement file has a new GCS generation, cfiIsOurs() returns
//    false, the reader falls back to fraction), but NOTHING DEFENDS THE FRACTION. A reader 60%
//    through the old instalment would open its successor and be dropped 60% into a story they
//    have never read, with their old finished mark and their old room on it. Ruling 2 makes
//    that unreachable by retiring the key, not the number: a new instalment 3 has a new key,
//    and nothing filed under the old key can ever be found under it.
//
//    ⚠ This is NOT the lapse ruling (30 Aug) inherited. That one says progress survives a loss
//    of access, and it presumes the work still exists to come back to. Deletion is the case
//    where it doesn't, and its answer is its own: the position stays where it is, and the key
//    it points at is retired so nothing can ever occupy it again.
//
// 4. THE COVERS ARE LISTED, NOT DERIVED, AND THE PLAN SAYS SO.
//
//    uploadSeriesImage() writes `series_covers/{key}/{Date.now()}-{file.name}`. The object
//    name is not recoverable from the record — detail.coverUrl is a tokenised download URL,
//    not a path — so the plan returns PREFIXES for the caller to enumerate, and a single
//    exact objectPath only for the EPUB, whose path epubObjectPath() defines. Returning a
//    guessed cover path would delete nothing and report success.

import { epubObjectPath, instalmentImageKey } from './schema.js';

/**
 * What deleting `id` removes.
 *
 *   deletionPlan({ id, seriesId, ordinal })
 *     → { dbPaths, epubPath, storagePrefixes, tombstonePath, tombstone, spared }
 *
 * `dbPaths` are RTDB paths to null out, `epubPath` is one exact object, `storagePrefixes` are
 * folders to enumerate and empty, and `spared` names what is deliberately left alone so a
 * reader of a log — or of a test — can see the refusal rather than infer it from an absence.
 *
 * PURE. It reads nothing, writes nothing and takes no clock it was not handed, so the suite
 * can assert the whole shape including the negative half.
 */
export function deletionPlan({ id, seriesId, ordinal, now = Date.now() } = {}) {
  if (!id || typeof id !== 'string') throw new Error('deletionPlan: id is required');
  if (!seriesId || typeof seriesId !== 'string') throw new Error('deletionPlan: seriesId is required');
  if (!Number.isInteger(ordinal) || ordinal < 1) throw new Error('deletionPlan: ordinal must be a positive integer');

  return {
    // The row and the detail, together — the same pairing createInstalment() and
    // updateInstalment() write, and for the same reason: they are two visibilities of one
    // thing and a half-deleted instalment is worse than either state. RTDB applies a
    // multi-path update atomically, so nulling both in one call is all-or-nothing.
    dbPaths: [
      `series_instalments/${id}`,
      `series_instalments_detail/${id}`,
    ],

    // Exactly one object, at the path epubObjectPath() defines. Not read from detail.epubPath:
    // that field is RECORDED, never authoritative (see the schema note), and a delete that
    // trusted it would miss a file whenever the record and the bucket had drifted — which is
    // the one moment a delete is most needed.
    epubPath: epubObjectPath(id),

    // Enumerate-and-empty. See ruling 4.
    storagePrefixes: [
      `series_covers/${instalmentImageKey(id, 'cover')}`,
      `series_covers/${instalmentImageKey(id, 'sponsor')}`,
    ],

    tombstonePath: `series_instalments_deleted/${id}`,
    // The number it had is recorded for a human reading the node. It reserves nothing: the
    // number is free again (ruling 2). Only the KEY, the path, is retired.
    tombstone: { seriesId, ordinal, deletedAt: now },

    // Named, not merely absent. See rulings 1 and 3.
    spared: [
      'series_reading_progress/{uid}/' + id,
      `series/${seriesId}`,
    ],
  };
}

/** Is this key retired? The mint treats a retired key as taken (numbering.js, ruling 2). */
export function isTombstoned(tombstones, id) {
  if (!id) return false;
  if (Array.isArray(tombstones)) return tombstones.some((t) => t?.id === id);
  return !!(tombstones && Object.prototype.hasOwnProperty.call(tombstones, id));
}
