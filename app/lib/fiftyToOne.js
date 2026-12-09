// FTO-1 — Fifty to One: the hero button's state, and the one place its window is written down.
//
// ONE PURE FUNCTION, TWO ROUNDS. FTO-1 (the page, before entries open) calls heroState with the
// clock alone. FTO-2 adds the entry count and the admin's open/close switch, read by a Function,
// and the entry Function calls THIS SAME function with its own `now` before it accepts anything,
// so the browser never decides whether entries are open. Nothing here imports Firebase, so node
// tests load it directly (tests/fifty-to-one/hero-state.test.mjs).
//
// THE WINDOW, IN LONDON TIME. Entries open at 00:00:00 on Tuesday 5 January 2027. They count until
// 23:59:59 on Monday 11 January (ruling 66), so the page shows "closed" from 00:00:00 on Tuesday
// 12 January. Both instants go through londonWallToUtcMs, so the rule holds whatever the clocks
// do (January is GMT, so today they are also the UTC instants).
//
// PRECEDENCE: the admin switch, then the count, then the clock. The switch can open as well as
// close, so a place freed by an ineligible entry can be reopened (the mock's part 2 note).
//
// FTO-2.1, Ikenna's rulings on the FTO-2.0 plan:
//   · F1: the switch's "open" lifts the CLOCK, never the cap. 50 standing entries is full, open
//     or not; only "closed" outranks it.
//   · F2: `count` is STANDING entries (an ineligible or withdrawn one frees its place).
//   · THE LATCH (Ikenna, 8 Dec): once the 50th entry is in, entries stay closed until he reopens
//     them by hand, even if a place frees up. The entry Function sets the latch when standing
//     reaches 50; only the admin's reopen clears it. So a latched "full" outranks "open" too.

import { londonWallToUtcMs } from './londonTime.js';

export const OPENS_MS = londonWallToUtcMs('2027-01-05T00:00');
export const CLOSES_MS = londonWallToUtcMs('2027-01-12T00:00');
export const CAP = 50;

/** The four states, and what the button says and does in each. `href: null` is not a link. */
export const HERO_BUTTON = Object.freeze({
  soon: Object.freeze({ label: 'Entries open Tuesday 5 January', href: '#enter' }),
  open: Object.freeze({ label: 'Enter your novel', href: '#enter' }),
  closed: Object.freeze({ label: 'Entries are closed', href: null }),
  full: Object.freeze({ label: 'All 50 places are taken', href: null }),
});

/**
 * 'soon' | 'open' | 'closed' | 'full'.
 *   now      epoch ms
 *   count    STANDING entries (F2); null/undefined while unknown (always, on the FTO-1 page)
 *   control  the admin switch: 'open' | 'closed'; anything else (absent, 'auto') leaves it to
 *            the count and the clock
 *   latched  true once the 50th entry has arrived and the admin has not reopened since
 */
export function heroState({ now, count = null, control = null, latched = false } = {}) {
  if (control === 'closed') return 'closed';
  if (Number.isFinite(count) && count >= CAP) return 'full';   // F1: "open" never lifts the cap
  if (latched === true) return 'full';                          // the latch: reopened by hand only
  if (control === 'open') return 'open';
  if (!Number.isFinite(now)) return 'soon';
  if (now < OPENS_MS) return 'soon';
  if (now >= CLOSES_MS) return 'closed';
  return 'open';
}

/**
 * FTO-2.3 — the state the PUBLIC sees: heroState, except that entries never read "open" while the
 * full rules are unpublished (RULES_VERSION null in app/lib/fiftyToOneEntry.js), whatever the
 * switch says: nobody can agree to rules that do not exist. The button then keeps its opening
 * words before and during the window, and "closed" or "full" still show as they are.
 * A founder's test mode is not public and does not go through here.
 */
export function entryState({ now, count = null, control = null, latched = false, rulesPublished = false } = {}) {
  const s = heroState({ now, count, control, latched });
  return s === 'open' && rulesPublished !== true ? 'soon' : s;
}
