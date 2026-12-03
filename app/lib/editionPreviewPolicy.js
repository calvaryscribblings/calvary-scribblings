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
// WHAT A FOUNDER SEES. The edition as readers will once it is on, drawn OPEN, so every surface that
// follows the edition (the banners, the board, the terms, the quiz card) draws its open state.
// QUIZ-2.2: an edition with dates is previewed AT THEM (Winter: 2 – 16 January 2027), standing on
// `previewAt`, the instant the preview pretends it is: now if now is inside the window, else the
// nearest end of it (the opening, before 2 January). An edition still undated is previewed as if it
// had opened at 00:00 London today, for its own lengthDays, as in QUIZ-2.1. Nothing is written for it and the server
// knows nothing of it: no edition attempt is possible before the real opening, so in the preview
// TAKE IT FOR THE EDITION sends nothing.
//
// WHO. A founder, with the flag on, while the edition is not on (editionLive: dated AND its terms
// approved). Nobody else, ever: a reader's browser never reads the flag, and the rules refuse them
// one. Once it is on, the real edition is what everyone sees, founders included.
import { isFounder } from './founders.js';
import { founderPreviewPath } from './gatePreviewPolicy.js';
import { isDated, editionLive, londonMidnight, quizEdition } from './leaderboards.js';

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
 * The edition a founder previews, marked `preview: true` and carrying `previewAt` (the instant every
 * surface judges its phase at, so it draws open). At its own dates when it has them; as if it opened
 * at 00:00 London today when it has none. Null unless the uid is a founder with the flag on, the
 * board is a quiz edition, and it is not yet on (editionLive).
 */
export function previewEditionBoard(board, { uid, stored, now }) {
  if (!board || board.kind !== 'quiz-edition' || editionLive(board)) return null;
  if (!editionPreviewOn(uid, stored) || !Number.isFinite(now)) return null;
  const base = isDated(board) ? board : quizEdition({ ...board, opensAt: londonToday(now) });
  const previewAt = Math.min(Math.max(now, base.startsAt), base.endsAt);
  return { ...base, preview: true, previewAt };
}
