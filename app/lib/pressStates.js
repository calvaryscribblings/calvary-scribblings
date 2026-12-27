// FTO-4.2 — HOW A BUTTON ANSWERS THE HAND, as CSS, for buttons that keep their own look. The states are
// the house's dark-page button's (.g-btn2 in app/lib/giftLook.js), with no numbers of its own:
//   hover           a wash of 0.08, on pointer devices only
//   pressed         a wash of 0.14 and scale(0.985)
//   focus-visible   a 2px outline, 3px off
//   the change      MOTION.press (120ms), transform on MOTION.arrive, colour linear
//   Reduce Motion   the press by colour alone
// .g-btn2 has no disabled state: dimmed to 0.45 as the house's sign-in button is (AuthModal.js), with a
// not-allowed cursor and no hover or press. Busy keeps its colour and shows .g-btn's sliding bar.
import { MOTION, INK } from './giftLook.js';

export const HOVER_WASH = 0.08;
export const PRESS_WASH = 0.14;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The wash over `bg` (a hex), or over whatever is behind when `bg` is null. */
export function washed(bg, wash, alpha) {
  const w = rgb(wash);
  if (!bg) return `rgba(${w.join(', ')}, ${alpha})`;
  return `rgb(${rgb(bg).map((b, i) => Math.round(b + (w[i] - b) * alpha)).join(', ')})`;
}

/** The states for one selector. `bg` its resting fill (hex, or null for none), `wash` and `ring` hexes. */
export function pressStates(sel, { bg = null, wash = INK.gold, ring = INK.paper } = {}) {
  const live = `${sel}:not(:disabled):not([aria-busy="true"])`;
  return `
${sel}{transition:transform ${MOTION.press}ms ${MOTION.arrive},background-color ${MOTION.press}ms linear;-webkit-tap-highlight-color:transparent}
@media (hover:hover) and (pointer:fine){${live}:hover{background-color:${washed(bg, wash, HOVER_WASH)}}}
${live}:active{background-color:${washed(bg, wash, PRESS_WASH)};transform:scale(0.985)}
${sel}:focus-visible{outline:2px solid ${ring};outline-offset:3px}
${sel}:disabled:not([aria-busy="true"]){opacity:0.45;cursor:not-allowed}
${sel}[aria-busy="true"]{position:relative;overflow:hidden;cursor:progress}
${sel}[aria-busy="true"]::after{content:'';position:absolute;left:0;bottom:0;width:40%;height:3px;background:currentColor;opacity:0.55;animation:press-bar 1.1s ${MOTION.arrive} infinite}
@media (prefers-reduced-motion:reduce){
${sel}{transition-property:background-color}
${live}:active{transform:none}
${sel}[aria-busy="true"]::after{width:100%;animation:none}
}`;
}

/** Once per stylesheet that uses pressStates. */
export const PRESS_KEYFRAMES = '@keyframes press-bar{from{transform:translateX(-100%)}to{transform:translateX(250%)}}';
