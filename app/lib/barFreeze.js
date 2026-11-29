// BAR-1 / BAR-1.1 — WHEN THE FOUNDER RECORDER FREEZES. Pure, no imports: app/components/BarReadout.js
// runs it on every frame, and tests/ci/bar-1.test.mjs replays real readings through the same two
// functions.
//
// BAR-1.1 (28 Nov 2026): SHORT VIEW NEEDS THE PAGE TO HAVE FOCUS. Ikenna's panel froze twice on
// /stories/… (18:05:13 and 18:38:34) while he tapped Safari's address bar to copy the link. Safari's
// own keyboard shrank the visual viewport (666 → 395.3 with the app banner; 714 → 443) while no field
// on the page had focus. The bar stayed on the glass (shown, barScr 0.0) the whole time. That is
// Safari's interface, not the fault. While the address bar (or any other browser interface) holds the
// keyboard, the page doesn't have focus, so SHORT VIEW doesn't count. If the view is still short once
// the page has focus back, the 600ms hold starts then, and it freezes.
//   ⚠ Whether document.hasFocus() is false during Safari's address-bar editing on iOS is UNPROVEN;
//   the recorder's new `p` column will show it on his phone (docs/BAR-1-BAR-ON-THE-GLASS.md).

/**
 * How long a trigger must hold before the record freezes. A CHOSEN number: longer than a rubber band
 * or a keyboard's close (both well under half a second), far shorter than a reader looking at a bar in
 * the wrong place. ANCESTOR freezes at once: a containing block is never a transient.
 */
export const TRIGGER_HOLD_MS = 600;

/**
 * What is wrong in one reading, or null.
 *   painted, state, screenTop, shift, zoomed  the bar, as BarReadout reads it
 *   field   a field on the page has focus (its keyboard: short is right)
 *   page    document.hasFocus(): false while the browser's own interface holds focus
 *   vvH, innerH  the visual viewport's height and the window's
 */
export function freezeTrigger(x) {
  // Below the top only: a story bar mid-slide is legitimately between −height and 0.
  if (x.painted && x.state === 'shown' && x.screenTop > 1) return 'OFF-GLASS';
  if (x.shift) return 'FOLLOWING';
  if (!x.zoomed && !x.field && x.page === true && Number.isFinite(x.vvH) && x.vvH < x.innerH - 2) return 'SHORT VIEW';
  return null;
}

/**
 * The hold. `held` is { trigger, since } or null; `seen` is this reading's trigger (or 'ANCESTOR').
 * A trigger freezes once the SAME trigger has been seen continuously for TRIGGER_HOLD_MS; a reading
 * with nothing wrong, or a different trigger, starts the clock again.
 */
export function holdTrigger(held, seen, now) {
  if (!seen) return { held: null, trigger: null };
  const h = held && held.trigger === seen ? held : { trigger: seen, since: now };
  return { held: h, trigger: h.trigger === 'ANCESTOR' || now - h.since >= TRIGGER_HOLD_MS ? h.trigger : null };
}
