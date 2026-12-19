// GIFT-3 (ruling 13, 19 Dec 2026) — THE STORY PAGE'S PILLS, in ink gold. Save for offline, Read in Book
// Reader and Gift this story share this one look: light gold on cream measured about 2:1, so the text
// is ink gold #7f6726 and the border rgba(127,103,38,0.45). The house's light gold stays on dark grounds.
export const INK_GOLD = '#7f6726';
export const INK_GOLD_BORDER = 'rgba(127,103,38,0.45)';
export const INK_GOLD_BORDER_ON = 'rgba(127,103,38,0.75)';
export const INK_GOLD_WASH = 'rgba(127,103,38,0.08)';
export const INK_GOLD_WASH_ON = 'rgba(127,103,38,0.10)';
export const STORY_PILL = Object.freeze({
  display: 'inline-flex', alignItems: 'center', gap: '0.4em',
  fontSize: '0.78rem', letterSpacing: '0.1em', textTransform: 'uppercase',
  color: INK_GOLD, fontFamily: "'Cormorant Garamond', Georgia, serif", background: 'transparent',
  border: `1px solid ${INK_GOLD_BORDER}`, padding: '0.3em 0.8em',
  borderRadius: '2px', cursor: 'pointer', transition: 'all 0.2s', lineHeight: 1.4, textDecoration: 'none',
});
