// FTO-3.1 — the judging build's shared ground: where reading copies and the names check live, and how
// their state reads. Pure: no I/O. Used by the scheduled job (scripts/fifty-to-one/housekeeping.mjs),
// the Functions (names-check.js, list.js, _house.js) and the admin page. Contract: docs/FIFTY-TO-ONE.md,
// "Judging (FTO-3.x)". Rulings 1–5 of 10 Dec 2026.
//
// THE OBJECTS (the entries bucket, so the 8 May run deletes them with everything else):
//   copies/{no}/copy-{gen}.json      the reading copy, made from the manuscript at generation {gen}
//   copies/{no}/hits-{gen}.json      the names check's hits in it and its synopsis (with a few words
//                                    either side: entry text, so it lives here, never in the database)
//   copies/{no}/judges-v{n}.json     the judges' copy, version {n} of the keeper's decisions: names and
//                                    passages taken out, the cuts at 5,000 and 15,000 words. Written
//                                    only once the copy is cleared; the judging build reads nothing else.
//   test entries: the same under test/copies/{T-nnn}/, so "Delete test entries" takes them with the rest.
//
// THE RECORDS (closed to every client, like all of fifty_to_one):
//   fifty_to_one/copies/{no}        { state: 'made'|'failed', code?, at, gen, words?, footnotes?, hits?,
//                                     hitKeys?: { key: true }, object?, hitsObject?, judges?: { version, object, at, cuts } }
//   fifty_to_one/names_check/{no}   { decisions?: { key: 'out'|'keep' }, passages?: { n: true }, version, cleared?: { at, by } }
//   test entries: fifty_to_one/test/copies/…, fifty_to_one/test/names_check/…

import { FTO_ROOT, LIMITS } from './fiftyToOneEntry.js';

export const COPY_PATHS = Object.freeze({
  copiesRoot: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}copies`,
  checksRoot: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}names_check`,
  copy: (no, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}copies/${no}`,
  check: (no, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}names_check/${no}`,
});

export const COPY_OBJECTS = Object.freeze({
  prefix: (no, test = false) => `${test ? 'test/' : ''}copies/${no}/`,
  copy: (no, test, gen) => `${test ? 'test/' : ''}copies/${no}/copy-${gen}.json`,
  hits: (no, test, gen) => `${test ? 'test/' : ''}copies/${no}/hits-${gen}.json`,
  judges: (no, test, version) => `${test ? 'test/' : ''}copies/${no}/judges-v${version}.json`,
});

/** A hit's key: where it starts, in the copy (p) or the synopsis (s). Safe as a database key. */
export const HIT_KEY = /^[ps]\d{1,6}_\d{1,7}$/;
/** A paragraph number, for a passage taken out. */
export const PARA_KEY = /^\d{1,6}$/;

/** What the founders see of a copy: its state and word count, never a name. */
export const COPY_STATE_WORDS = Object.freeze({
  none: 'Reading copy not made yet',
  failed: 'Reading copy couldn’t be made',
  to_check: 'Reading copy to check for names',
  cleared: 'Reading copy cleared for the judges',
});
export const COPY_FAIL_WORDS = Object.freeze({
  no_text: 'no text could be read in it',
  docx_unreadable: 'the Word file couldn’t be read',
  pdf_unreadable: 'the PDF couldn’t be read',
  unknown_kind: 'the file’s kind isn’t Word or PDF',
  download_failed: 'the file couldn’t be fetched from storage',
});

/** 'none' | 'failed' | 'to_check' | 'cleared'. */
export function copyStateOf(copy, check) {
  if (!copy || typeof copy !== 'object') return 'none';
  if (copy.state === 'failed') return 'failed';
  if (copy.state !== 'made') return 'none';
  return check?.cleared?.at ? 'cleared' : 'to_check';
}

/** Ruling 4: a count outside 40,000–100,000 is flagged. null when there's no count. */
export const outOfRange = (n) => (Number.isInteger(n) ? n < LIMITS.wordsMin || n > LIMITS.wordsMax : null);

/** How many of a copy's hits are settled, for the keeper's progress line. */
export function settledCount(hitKeys = {}, decisions = {}) {
  const keys = Object.keys(hitKeys || {});
  return { hits: keys.length, settled: keys.filter((k) => decisions?.[k] === 'out' || decisions?.[k] === 'keep').length };
}
