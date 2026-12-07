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
 *   count    entries accepted so far; null/undefined while unknown (always, in FTO-1)
 *   control  the admin switch: 'open' | 'closed'; anything else (absent, 'auto') leaves it to
 *            the count and the clock
 */
export function heroState({ now, count = null, control = null } = {}) {
  if (control === 'open') return 'open';
  if (control === 'closed') return 'closed';
  if (Number.isFinite(count) && count >= CAP) return 'full';
  if (!Number.isFinite(now)) return 'soon';
  if (now < OPENS_MS) return 'soon';
  if (now >= CLOSES_MS) return 'closed';
  return 'open';
}
