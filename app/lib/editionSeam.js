// QUIZ-2 — THE BROWSER TESTS' WAY TO OPEN AN EDITION. The shipped config has no dates (the edition is
// dark until Ikenna announces them), so a browser test of the quiz card's edition state, or of the
// board with dates, has nothing to open. Behind the SAME two-condition fence as app/lib/firebase.js
// (the emulator build flag AND a page on localhost — the hostname is the real fence, see that file),
// a test may set window.__QUIZ_EDITIONS__ (the quiz endpoint's windows) or window.__EDITION_OPENS_AT__
// (an opening day for the board config). On calvary-scribblings.co.uk neither is ever read.
import { QUIZ_EDITIONS } from './quizEditions.js';
import { quizEdition } from './leaderboards.js';

const fenced = () => typeof window !== 'undefined'
  && process.env.NEXT_PUBLIC_FB_EMULATOR === '1'
  && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

/** The quiz editions the card judges by: the config's, or (emulator tests only) the test's. */
export function clientQuizEditions() {
  if (fenced() && Array.isArray(window.__QUIZ_EDITIONS__)) return window.__QUIZ_EDITIONS__;
  return QUIZ_EDITIONS;
}

/**
 * A board config with the test's opening day (emulator tests only), or the config as it is. A test
 * that dates an edition means it to be ON, so the seam approves it too (QUIZ-2.2: editionLive needs
 * both), unless the test sets window.__EDITION_TERMS_APPROVED__ = false to see the gate hold.
 */
export function clientEditionBoard(board) {
  if (fenced() && Number.isFinite(window.__EDITION_OPENS_AT__)) {
    return quizEdition({ ...board, opensAt: window.__EDITION_OPENS_AT__, termsApproved: window.__EDITION_TERMS_APPROVED__ !== false });
  }
  return board;
}
