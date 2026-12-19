// GIFT-3 — THE GIFT TAG (the approved mock, part 4; and the shared link preview, ruling 22). A cream
// tag, 250 wide, its top corners clipped at 42px, a gradient from #f7f2ea to #ece4d3, an inner keyline
// in #9a7b35, a punched hole with a gold ring, tilted −4° about the hole, and a gold ribbon bow above it
// whose strands pass through the hole. Server-safe: no hooks, so the share-card script can render it.

const SERIF = "'Cormorant Garamond', Georgia, serif";
const CAPS = "'Cinzel', Georgia, serif";
const HOLE = { x: 125, y: 30 };

export const TAG_CSS = `
.gt-wrap { position: relative; width: 250px; margin: 86px auto 0; transform: rotate(-4deg); transform-origin: ${HOLE.x}px ${HOLE.y}px; }
.gt-cut { clip-path: polygon(42px 0, calc(100% - 42px) 0, 100% 42px, 100% 100%, 0 100%, 0 42px); }
.gt-outer { background: linear-gradient(180deg, #f7f2ea, #ece4d3); padding: 8px; min-height: 300px; box-sizing: border-box; box-shadow: 0 18px 40px rgba(0,0,0,0.35); }
.gt-line { background: #9a7b35; padding: 1px; min-height: 284px; box-sizing: border-box; clip-path: polygon(38px 0, calc(100% - 38px) 0, 100% 38px, 100% 100%, 0 100%, 0 38px); }
.gt-inner { background: linear-gradient(180deg, #f6f0e6, #ece4d3); min-height: 282px; box-sizing: border-box; padding: 58px 18px 22px; text-align: center; clip-path: polygon(37px 0, calc(100% - 37px) 0, 100% 37px, 100% 100%, 0 100%, 0 37px); }
.gt-deco { position: absolute; left: 0; top: -78px; width: 250px; height: 124px; pointer-events: none; overflow: visible; }
`;

/** The bow and the hole, drawn over the tag (the strands pass through the hole). */
export function TagDecoration() {
  return (
    <svg className="gt-deco" viewBox="0 -78 250 124" aria-hidden="true" focusable="false">
      {/* the hole: night through the tag, with a gold ring */}
      <circle cx={HOLE.x} cy={HOLE.y} r="7.5" fill="#0c0918" stroke="#c9a84c" strokeWidth="2" />
      {/* the strands, down into the hole */}
      <path d={`M${HOLE.x} -20 C ${HOLE.x - 6} 0, ${HOLE.x - 3} 18, ${HOLE.x - 2} ${HOLE.y}`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
      <path d={`M${HOLE.x} -20 C ${HOLE.x + 6} 0, ${HOLE.x + 3} 18, ${HOLE.x + 2} ${HOLE.y}`} fill="none" stroke="#b8963f" strokeWidth="2.6" strokeLinecap="round" />
      {/* the bow: two loops and two tails */}
      <path d={`M${HOLE.x} -22 C ${HOLE.x - 30} -62, ${HOLE.x - 58} -30, ${HOLE.x} -22 Z`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinejoin="round" />
      <path d={`M${HOLE.x} -22 C ${HOLE.x + 30} -62, ${HOLE.x + 58} -30, ${HOLE.x} -22 Z`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinejoin="round" />
      <path d={`M${HOLE.x - 2} -20 L ${HOLE.x - 26} 6`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
      <path d={`M${HOLE.x + 2} -20 L ${HOLE.x + 24} 8`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx={HOLE.x} cy="-22" r="4.2" fill="#c9a84c" />
    </svg>
  );
}

/** Long titles step down so the tag never overflows its 250px. */
const titleSize = (t) => { const n = [...String(t || '')].length; return n > 44 ? 26 : n > 24 ? 32 : 40; };

/**
 * The tag. `title` absent (the share card): the eyebrow alone, larger. Never a story's title in the
 * share card (ruling 22).
 */
export default function GiftTag({ eyebrow, title = null, author = null, from = null, fromLabel = null, big = false }) {
  return (
    <div className="gt-wrap" data-gift-tag>
      <style>{TAG_CSS}</style>
      <div className="gt-outer gt-cut">
        <div className="gt-line">
          <div className="gt-inner">
            <p style={{ margin: 0, fontFamily: CAPS, fontWeight: 600, fontSize: big ? 19 : 11.5, letterSpacing: '0.18em', color: '#6b5520', lineHeight: 1.5 }}>{eyebrow}</p>
            {title && <p data-gift-title style={{ margin: '10px 0 0', fontFamily: SERIF, fontWeight: 600, fontSize: titleSize(title), lineHeight: 1.05, color: '#2a1840', overflowWrap: 'anywhere' }}>{title}</p>}
            {author && <p style={{ margin: '8px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 17, color: '#4f473a' }}>by {author}</p>}
            {(title || big) && <span aria-hidden="true" style={{ display: 'block', width: 72, height: 1, background: '#9a7b35', margin: '16px auto 0' }} />}
            {fromLabel && <p data-gift-from style={{ margin: '14px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 18, color: '#2a1840' }}>from {from || fromLabel}</p>}
          </div>
        </div>
      </div>
      <TagDecoration />
    </div>
  );
}
