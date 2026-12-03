'use client';

// Where "now" sits relative to a contest board's window.
//
// Every contest banner needs this, and the obvious implementation gets it wrong
// twice over. These pages are prerendered to static HTML at build time
// (next.config.mjs sets output: 'export'), so calling Date.now() during render
// means a build-time clock decides what the HTML says while a runtime clock
// decides what React renders on hydration — a mismatch that widens the longer a
// deploy sits. React Compiler flags it as react-hooks/purity. Moving the clock
// read into an effect fixes the mismatch but trips react-hooks/set-state-in-effect.
//
// useSyncExternalStore is the primitive built for this: a value the server
// cannot know, with an explicit server snapshot. The prerendered HTML gets
// `hidden`, which is also the honest answer — a contest banner baked into static
// HTML at build time would be stale by the time anyone read it. React swaps in
// the client snapshot on hydration.

import { useSyncExternalStore } from 'react';
import { editionInView } from './leaderboards.js';
import { openEdition, editionWindow } from './quizEditions.js';
import { clientQuizEditions } from './editionSeam.js';
import { useEditionPreviewBoard } from './editionPreview.js';

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

// getSnapshot must return a value that is stable between calls within a render,
// or React re-renders forever chasing it. Bucketing the clock to the minute
// makes it stable at far finer resolution than any window boundary needs.
let bucket = -1;
let bucketedNow = 0;
function nowSnapshot() {
  const b = Math.floor(Date.now() / MINUTE);
  if (b !== bucket) { bucket = b; bucketedNow = b * MINUTE; }
  return bucketedNow;
}

// Nothing pushes updates; the value refreshes on the next render the page does
// anyway. A contest window is measured in weeks — it does not need a ticker.
const subscribe = () => () => {};

// 0 is before every real window, so the server snapshot renders nothing.
const serverSnapshot = () => 0;

// R34 — THE THIRD BRANCH.
//
// This hook shipped answering two questions, `visible` and `open`, and every
// caller read them as a pair: open ? "Now on" : "Starts 1 August". That is a
// two-valued answer to a three-valued question. `visible` runs for a fortnight
// past the close so the certified board stays linked while places are paid, and
// for the whole of that fortnight `open` is false — so the banner sitting above
// a frozen, certified board advertised a start date already a month in the past.
// Thirteen winners read it.
//
// `closed` is the missing branch and `phase` is the shape that makes the mistake
// hard to repeat: a caller that switches on `phase` gets a compile-visible list
// of the cases it has to answer, where `open ? a : b` silently folds two of them
// together. The word for the closed branch is CLOSED, which is what the app
// already says — the two surfaces should not disagree about a fact this plain.
//
// The clock, not the data, decides this. Whether the closing capture has landed
// is a different question, answered by the two-term frozen predicate inside
// SeasonBoard (final present AND closedAt a number). A banner saying "closed"
// after the window ends is true whether or not the capture has been taken; the
// board below it is what distinguishes "closing" from "closed".

/**
 * @param board  a config object from app/lib/leaderboards.js
 * @param leadInDays  how long before startsAt the banner starts teasing
 * @param tailDays    how long after endsAt it lingers while results are certified
 * @returns { visible, open, closed, phase } — phase is 'hidden' | 'pre' | 'open' | 'closed'.
 *          During prerender and first paint everything is false and phase is 'hidden'.
 */
export function useContestPhase(board, leadInDays = 7, tailDays = 14) {
  const clock = useSyncExternalStore(subscribe, nowSnapshot, serverSnapshot);
  // QUIZ-2.2: a founder's preview is judged at its own instant (previewAt), so an edition previewed
  // at its real dates draws open before they come. Every other board is judged at the clock.
  const now = clock && board && board.preview && Number.isFinite(board.previewAt) ? board.previewAt : clock;
  // QUIZ-2: a board with no dates (an edition not yet announced) is hidden, like the prerender.
  if (!now || !board || !Number.isFinite(board.startsAt) || !Number.isFinite(board.endsAt)) return { visible: false, open: false, closed: false, phase: 'hidden' };

  const visible = now >= board.startsAt - leadInDays * DAY && now <= board.endsAt + tailDays * DAY;
  const open    = now >= board.startsAt && now <= board.endsAt;
  const closed  = now > board.endsAt;

  return { visible, open, closed, phase: !visible ? 'hidden' : open ? 'open' : closed ? 'closed' : 'pre' };
}

// QUIZ-2 — THE EDITION A BANNER POINTS AT. Replaces SHOW_SUMMER_2026_BUTTON: instead of a hand-flipped
// boolean naming one edition, the banners ask which DATED edition's lead-in, window or tail holds now
// (editionInView in app/lib/leaderboards.js). Between editions, and while the next one is not on
// (QUIZ-2.2: dated AND its terms approved — Winter 2026 has its dates and waits on the terms), the
// answer is null: no chip and no edition button. So approving the terms is the edit that puts the
// edition on every banner, a week before it opens, and the banners let it go a fortnight after it
// closes, as they did for Summer 2026.
/** @returns {{ board: object|null, visible, open, closed, phase }} */
//
// QUIZ-2.1: a founder with the edition preview on (app/lib/editionPreview.js) gets the previewed
// edition here instead, drawn open (QUIZ-2.2: at its real dates), so every banner draws it as readers will. For
// anyone else `previewed` is null and nothing changes.
export function useProgramEdition() {
  const now = useSyncExternalStore(subscribe, nowSnapshot, serverSnapshot);
  const previewed = useEditionPreviewBoard();
  const board = previewed ?? (now ? editionInView(now) : null);
  const p = useContestPhase(board);
  return { board, ...p };
}

// QUIZ-2 — THE QUIZ EDITION OPEN NOW, for the quiz card: { id, opensAt, closesAt } or null. The card
// asks the endpoint about edition attempts only while this is not null, so between editions it makes
// no extra call. The server decides what an attempt scores; this only decides whether to ask.
//
// QUIZ-2.1: for a founder with the edition preview on, the previewed edition's window, marked
// `preview: true`. The server knows nothing of it, so the card asks the endpoint nothing for it.
export function useOpenQuizEdition() {
  const now = useSyncExternalStore(subscribe, nowSnapshot, serverSnapshot);
  const previewed = useEditionPreviewBoard();
  if (!now) return null;
  if (previewed) return { ...editionWindow(previewed), preview: true };
  return openEdition(clientQuizEditions(), now);
}
