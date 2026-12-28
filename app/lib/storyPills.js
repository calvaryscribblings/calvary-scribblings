// THE STORY PAGE'S THREE BUTTONS — Save for offline, Gift this story, Read in Book Reader.
//
// GIFT-3 (ruling 13): ink gold on the cream page, because the house's light gold measured about 2:1
// there. GIFT-5c (the v2 mock, rulings 41–42, 19 Dec 2026) makes them capsules:
//
//   · 36px tall with a 44px hit area, 1px rgba(127,103,38,0.45), no fill; text and icon #6f5a21 (ruling
//     41) in Cormorant Garamond 600 at 15px, padding 0 16px 0 13px, a 7px gap, sentence case; one 16px
//     icon family (components/gifts/GiftIcons.js), never an emoji or a text glyph.
//   · Every state in CSS, never a mouse handler: hover (pointer devices only), pressed, focus-visible,
//     saving (a turning ring in the icon's place), saved (filled), no connection (dashed, aria-disabled).
//     Each holds 4.5:1 or better; #6f5a21 on the pressed wash is 4.67:1.
//   · On a phone the group takes its own line under the back link, 8px apart; on a computer it sits to
//     the back link's right.
//
// MKT-1 adds Share (components/ShareStory.js), a 36px circle at every width: with the word on it the
// group left 222px for the back link, and "Flash Fiction · Slice of Life" needs more. From 600px it ends
// the group. On a phone the same button sits at the right edge of the back link's line.
export const INK_GOLD = '#6f5a21';
export const INK_GOLD_BORDER = 'rgba(127,103,38,0.45)';
export const INK_GOLD_BORDER_ON = 'rgba(127,103,38,0.75)';
export const INK_GOLD_WASH = 'rgba(127,103,38,0.08)';
export const INK_GOLD_WASH_ON = 'rgba(127,103,38,0.14)';
export const PAGE_CREAM = '#faf7f2';

export const STORY_PILLS_CSS = `
.story-pills { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
@media (max-width: 599px) { .story-pills { flex-basis: 100%; } }
.sp-pill { position: relative; display: inline-flex; align-items: center; gap: 7px; box-sizing: border-box; height: 36px; padding: 0 16px 0 13px;
  border: 1px solid ${INK_GOLD_BORDER}; border-radius: 999px; background: transparent; color: ${INK_GOLD};
  font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; font-size: 15px; line-height: 1; letter-spacing: 0; text-transform: none;
  text-decoration: none; white-space: nowrap; cursor: pointer; -webkit-tap-highlight-color: transparent;
  transition: background-color 120ms linear, border-color 120ms linear, transform 120ms cubic-bezier(0.22,1,0.36,1); }
.sp-pill::before { content: ''; position: absolute; left: -1px; right: -1px; top: -5px; bottom: -5px; }
.sp-pill svg { flex-shrink: 0; }
@media (hover: hover) and (pointer: fine) {
  .sp-pill:hover { background: ${INK_GOLD_WASH}; border-color: ${INK_GOLD_BORDER_ON}; }
  .sp-pill[data-state="saved"]:hover { background: #5f4c1b; border-color: #5f4c1b; }
  .sp-pill[data-state="offline"]:hover { background: transparent; border-color: ${INK_GOLD_BORDER}; }
}
.sp-pill:active { background: ${INK_GOLD_WASH_ON}; transform: scale(0.97); }
.sp-pill:focus-visible { outline: 2px solid ${INK_GOLD}; outline-offset: 2px; box-shadow: 0 0 0 2px ${PAGE_CREAM}; }
.sp-pill[data-state="saving"] { cursor: progress; }
.sp-pill[data-state="saved"] { background: ${INK_GOLD}; border-color: ${INK_GOLD}; color: #f5f0e8; }
.sp-pill[data-state="saved"]:active { background: #5f4c1b; }
.sp-pill[data-state="offline"] { border-style: dashed; cursor: default; }
.sp-pill[data-state="offline"]:active { background: transparent; transform: none; }
.sp-share { position: relative; flex: 0 0 auto; }
.sp-share-icon { height: 36px; }
@media (max-width: 599px) {
  .back-link-row { position: relative; }
  .back-link-row:has(.sp-share-icon) > .back-link { flex: 1 1 100%; box-sizing: border-box; min-height: 36px; padding-right: 44px; }
  .sp-share-icon { position: absolute; top: 0; right: 0; }
}
.sp-round { width: 36px; padding: 0; justify-content: center; }
.sp-round::before { left: -5px; right: -5px; }
.sp-note-at { position: absolute; top: calc(100% + 8px); right: 0; z-index: 2; pointer-events: none; }
.sp-note { display: block; padding: 6px 12px; border-radius: 8px; background: ${INK_GOLD}; color: #f5f0e8; white-space: nowrap;
  font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; font-size: 15px; line-height: 20px; letter-spacing: 0; text-transform: none; }
/* on a phone, above the circle: below it is the Gift pill */
@media (max-width: 599px) { .sp-share-icon .sp-note-at { top: auto; bottom: calc(100% + 4px); } }
.sp-share-end .sp-note-at { right: auto; left: 50%; transform: translateX(-50%); }
.sp-turning { animation: sp-turn 0.9s linear infinite; }
@keyframes sp-turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .sp-pill { transition-property: background-color, border-color; }
  .sp-pill:active { transform: none; }
  .sp-turning { animation: none; }
}
`;
