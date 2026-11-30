// QUIZ-2.1 — THE FOUNDER PREVIEW OF A QUIZ EDITION: the policy, pure (the hook is
// app/lib/editionPreview.js; the tests read this file directly).
//
// THE FLAG. founder_preview/{uid}/edition = true, a child of the node the web and the app already
// share for the founder preview (W4b, app/lib/gatePreviewPolicy.js). Off is its absence. Only that
// founder reads or writes it (database.rules.json); the app's edition round reads the same child.
// The archive preview's own value at founder_preview/{uid} was a leaf `true`. It has done nothing
// since the gate went on (30 Sept: previewInForce answers false), and the rules still accept it, so
// the live code that writes it keeps working. Turning the edition preview on over it replaces it.
//
// WHAT A FOUNDER SEES. The edition as readers will once its dates are set: as if it had opened at
// 00:00 London today, so it is open, and every surface that follows the edition (the banners, the
// board, the terms, the quiz card) draws its open state. Nothing is written for it and the server
// knows nothing of it: no edition attempt is possible before the real opening, so in the preview
// TAKE IT FOR THE EDITION sends nothing.
//
// WHO. A founder, with the flag on, while the edition has no dates. Nobody else, ever: a reader's
// browser never reads the flag, and the rules refuse them one. Once the dates are set the real
// edition is what everyone sees, founders included.
import { isFounder } from './founders.js';
import { founderPreviewPath } from './gatePreviewPolicy.js';
import { isDated, londonMidnight, quizEdition } from './leaderboards.js';

export const EDITION_PREVIEW_CHILD = 'edition';
export const editionPreviewPath = (uid) => `${founderPreviewPath(uid)}/${EDITION_PREVIEW_CHILD}`;

/** Pure: is the edition preview on for this uid, given the stored value? */
export const editionPreviewOn = (uid, stored) => stored === true && isFounder(uid);

/** 00:00 London on the London calendar day holding `now`. */
export function londonToday(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(now)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return londonMidnight(p.year, p.month, p.day);
}

/**
 * The edition a founder previews: `board` as if it opened at 00:00 London today, marked
 * `preview: true`. Null unless the uid is a founder with the flag on, the board is a quiz edition,
 * and it has no dates of its own.
 */
export function previewEditionBoard(board, { uid, stored, now }) {
  if (!board || board.kind !== 'quiz-edition' || isDated(board)) return null;
  if (!editionPreviewOn(uid, stored) || !Number.isFinite(now)) return null;
  return { ...quizEdition({ ...board, opensAt: londonToday(now) }), preview: true };
}
