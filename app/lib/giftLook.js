// GIFT-5c — THE GIFT SCREENS' ONE LOOK AND ONE MOTION (Claude's v2 mock, approved by Ikenna on 19 Dec
// 2026 with rulings 38 and 40–44). Every gift screen draws from here: the sheet, Ready, /gift, /gifts and
// the gifted shelf. app/lib/giftUi.js holds the words; this holds how they are set and how they move.
//
//   TYPE    Cormorant Garamond for words; labels in Cinzel 600 12px tracked 0.2em. Sizes 14, 16, 18,
//           20, 26 and 36 only (a major second from 16). Headings balance, prose wraps pretty.
//   SPACE   8, 16, 24, 32, 48. Corners 12 (buttons, fields, rows, cards), 20 (the sheet's top), 16
//           (the dialog), capsules round.
//   MOTION  120ms press, 240ms swap, 360ms the sheet arriving, 600ms the tag. Arrivals ease out
//           (0.22,1,0.36,1), departures ease in (0.4,0,1,1). Under Reduce Motion every one of them is a
//           120ms fade: nothing moves, turns or draws.

export const SERIF = "'Cormorant Garamond', Georgia, serif";
export const CAPS = "'Cinzel', Georgia, serif";

export const INK = Object.freeze({
  night: '#0c0918', paper: '#f5f0e8', body: '#e6e0d6', soft: '#cfc6b6', quiet: '#a8a093',
  gold: '#c9a84c', goldPressed: '#b8973f', lightGold: '#e2c876', rose: '#e8a3a3', sage: '#9cc0a4',
  stamp: '#7a1f2b', stone: '#6d675f',
});
export const SIZE = Object.freeze({ s14: 14, s16: 16, s18: 18, s20: 20, s26: 26, s36: 36 });
export const SPACE = Object.freeze({ s8: 8, s16: 16, s24: 24, s32: 32, s48: 48 });
export const MOTION = Object.freeze({
  press: 120, swap: 240, sheet: 360, tag: 600,
  arrive: 'cubic-bezier(0.22,1,0.36,1)', leave: 'cubic-bezier(0.4,0,1,1)',
  reduced: 120,
});

/** The whole stylesheet, injected once per screen by <GiftStyle />. Class names start g-. */
export const GIFT_CSS = `
.g-root { font-family: ${SERIF}; color: ${INK.body}; }
.g-root h1, .g-root h2, .g-root .g-h { text-wrap: balance; }
.g-root p { text-wrap: pretty; }
.g-label { margin: 0; font-family: ${CAPS}; font-weight: 600; font-size: 12px; letter-spacing: 0.2em; color: ${INK.gold}; text-transform: uppercase; }
.g-t14 { font-size: 14px; line-height: 20px; }
.g-t16 { font-size: 16px; line-height: 24px; }
.g-t18 { font-size: 18px; line-height: 26px; }
.g-t20 { font-size: 20px; line-height: 28px; }
.g-t26 { font-size: 26px; line-height: 32px; }
.g-t36 { font-size: 36px; line-height: 40px; font-weight: 400; }
.g-paper { color: ${INK.paper}; } .g-body { color: ${INK.body}; } .g-soft { color: ${INK.soft}; } .g-quiet { color: ${INK.quiet}; }
.g-goldtext { color: ${INK.gold}; } .g-lightgold { color: ${INK.lightGold}; }
.g-onum { font-variant-numeric: oldstyle-nums; }

/* the gold button (ruling 42) */
.g-btn { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box;
  width: 100%; min-height: 52px; padding: 0 24px; border: 0; border-radius: 12px; background: ${INK.gold}; color: ${INK.night};
  font-family: ${SERIF}; font-weight: 600; font-size: 20px; line-height: 24px; text-decoration: none; cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255,246,214,0.45), 0 8px 24px -12px rgba(201,168,76,0.65);
  transition: transform ${MOTION.press}ms ${MOTION.arrive}, background-color ${MOTION.press}ms linear; -webkit-tap-highlight-color: transparent; }
.g-btn:active { background: ${INK.goldPressed}; transform: scale(0.985); }
.g-btn:focus-visible, .g-btn2:focus-visible, .g-link:focus-visible, .g-field:focus-visible, .g-icon-btn:focus-visible { outline: 2px solid ${INK.paper}; outline-offset: 3px; }
.g-btn[aria-busy="true"] { cursor: progress; }
.g-btn[aria-busy="true"]::after { content: ''; position: absolute; left: 0; bottom: 0; width: 40%; height: 3px; background: rgba(12,9,24,0.55); animation: g-bar 1.1s ${MOTION.arrive} infinite; }
@keyframes g-bar { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
/* the second-rank button */
.g-btn2 { display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box; min-height: 44px; padding: 0 24px;
  background: transparent; border: 1px solid rgba(201,168,76,0.5); border-radius: 12px; color: ${INK.gold};
  font-family: ${SERIF}; font-weight: 600; font-size: 18px; line-height: 24px; text-decoration: none; cursor: pointer;
  transition: transform ${MOTION.press}ms ${MOTION.arrive}, background-color ${MOTION.press}ms linear; -webkit-tap-highlight-color: transparent; }
.g-btn2:hover { background: rgba(201,168,76,0.08); }
.g-btn2:active { transform: scale(0.985); background: rgba(201,168,76,0.14); }
.g-btn2.g-block { width: 100%; }
/* a text link that is still a 44px target */
.g-link { display: inline-flex; align-items: center; min-height: 44px; color: ${INK.gold}; font-family: ${SERIF}; font-style: italic; font-size: 18px; text-decoration: none; }
.g-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.g-inline { color: ${INK.gold}; text-decoration: underline; text-underline-offset: 3px; }
.g-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; background: transparent; border: 0; border-radius: 12px; color: ${INK.soft}; cursor: pointer; }
.g-icon-btn:hover { color: ${INK.paper}; }

/* fields */
.g-field { box-sizing: border-box; width: 100%; padding: 12px 16px; background: rgba(245,240,232,0.03); color: ${INK.paper}; border: 1px solid rgba(201,168,76,0.32);
  border-radius: 12px; font-family: ${SERIF}; font-size: 18px; line-height: 26px; resize: none;
  transition: border-color ${MOTION.press}ms linear, box-shadow ${MOTION.press}ms linear; }
.g-field::placeholder { color: ${INK.quiet}; }
.g-field:focus { outline: none; border-color: ${INK.gold}; box-shadow: 0 0 0 3px rgba(201,168,76,0.18); }
.g-field[readonly] { color: ${INK.soft}; }

/* the link field, with Copy at its right */
.g-linkfield { min-width: 0; display: flex; align-items: stretch; min-height: 52px; border: 1px solid rgba(201,168,76,0.32); border-radius: 12px; overflow: hidden; background: rgba(245,240,232,0.03); }
.g-linkfield input { flex: 1; min-width: 0; width: 0; padding: 0 16px; background: transparent; border: 0; color: ${INK.body}; font-family: ${SERIF}; font-size: 16px; text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
.g-linkfield input:focus-visible { outline: 2px solid ${INK.paper}; outline-offset: -4px; border-radius: 8px; }
.g-copy { display: inline-flex; align-items: center; gap: 8px; min-width: 104px; justify-content: center; padding: 0 16px; border: 0; border-left: 1px solid rgba(201,168,76,0.32);
  background: rgba(201,168,76,0.1); color: ${INK.gold}; font-family: ${SERIF}; font-weight: 600; font-size: 18px; cursor: pointer; }
.g-copy:hover { background: rgba(201,168,76,0.16); }
.g-copy:focus-visible { outline: 2px solid ${INK.paper}; outline-offset: -4px; }

/* the failure notice */
.g-notice { display: flex; gap: 8px; align-items: flex-start; padding: 12px 16px; border-radius: 12px; background: rgba(232,163,163,0.08); border: 1px solid rgba(232,163,163,0.35);
  color: ${INK.paper}; font-size: 16px; line-height: 24px; text-align: left; }
.g-notice svg { flex-shrink: 0; margin-top: 3px; color: ${INK.rose}; }
.g-notice a { color: ${INK.lightGold}; }

/* rows and cards */
.g-card { border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.025); border-radius: 12px; }
.g-ring { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; border: 1.5px solid rgba(201,168,76,0.55); color: ${INK.gold}; flex-shrink: 0; }

/* skeletons: the shape of what is coming, pulsing slowly */
.g-skel { background: rgba(245,240,232,0.07); border-radius: 8px; animation: g-pulse 1.6s ease-in-out infinite; }
@keyframes g-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }

/* motion: one grammar */
@keyframes g-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes g-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes g-rise { from { transform: translateY(100%); } to { transform: translateY(0); } }
@keyframes g-sink { from { transform: translateY(0); } to { transform: translateY(100%); } }
@keyframes g-up12 { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
@keyframes g-down12 { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(12px); } }
@keyframes g-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes g-turn { to { transform: rotate(360deg); } }
.g-swap { animation: g-fade ${MOTION.swap}ms ${MOTION.arrive} both; }
.g-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: g-draw 400ms ${MOTION.arrive} forwards; }
.g-turning { animation: g-turn 1.4s linear infinite; transform-origin: 50% 50%; }
.g-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

@media (prefers-reduced-motion: reduce) {
  /* every animated piece carries one of these classes; each becomes a 120ms fade */
  .g-anim, .g-swap, .g-draw, .g-turning, .g-skel, .g-btn[aria-busy="true"]::after {
    animation: g-fade ${MOTION.reduced}ms linear both !important;
  }
  .g-anim-out { animation: g-fade-out ${MOTION.reduced}ms linear both !important; }
  .g-root * { transition-property: opacity, background-color, border-color, color, box-shadow !important; transition-duration: ${MOTION.reduced}ms !important; }
  .g-draw { stroke-dasharray: none !important; stroke-dashoffset: 0 !important; }
  .g-btn:active, .g-btn2:active { transform: none; }
  .g-btn[aria-busy="true"]::after { width: 100%; opacity: 0.6; transform: none; }
}
`;
