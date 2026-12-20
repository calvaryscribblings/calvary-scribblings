'use client';

import { useLayoutEffect, useRef, useState } from 'react';

// GIFT-3 — THE GIFT TAG (the approved mock, part 4). A cream tag, 250 wide, its top corners clipped at
// 42px, a gradient from #f7f2ea to #ece4d3, an inner keyline in #9a7b35, a punched hole with a gold ring,
// tilted −4° about the hole, and a gold ribbon bow above it whose strands pass through the hole.
//
// GIFT-5c (the v2 mock, approved 19 Dec 2026, ruling 43) — four ways to draw it:
//   · 'tag'      the tag. With `arrive`, it drops in from 24px above turning from −8° to −4° over 600ms,
//                and the bow draws itself from 200ms in, over 500ms.
//   · 'outline'  its outline in its exact place and turn, faint: pulsing slowly while the gift loads
//                (`loading`, with skeleton lines), still for a bad link or a gift that couldn't load.
//   · 'spent'    the tag at 38%, no bow, and a stamp across it (OPENED, WITHDRAWN, ALREADY YOURS):
//                Cinzel 600 15px tracked 0.24em, #7a1f2b, a 2.5px double border with 6px corners, turned
//                −11°, on a 55% paper wash. The stamp is aria-hidden; the page's sentence says it.
//   · `lifting`  the tag lifts and fades over 300ms (after Accept).
// Under Reduce Motion every one of these is a 120ms fade (app/lib/giftLook.js).
//
// GIFT-5d — THE TITLE FITS THE FACE BY MEASUREMENT. Stepping by character count let a 35–44 character
// title wrap to four lines at 32px and push "from …" past the border. Now, once the fonts have loaded, the
// tag measures its face and steps the title down (40, 32, 26, 22px) until the eyebrow, title, author, rule
// and "from …" sit inside the designed face (282px inside the keyline) with 16px to spare. It is hidden
// until it has fitted, and its arrival starts only then, so no reader sees it resize. Nothing is clipped:
// a title that won't fit even at 22px (a long unbroken word) breaks anywhere and the face grows around
// it, keeping the 16px. Text starts below the hole (58px down, the hole's foot at 37.5px).

const SERIF = "'Cormorant Garamond', Georgia, serif";
const CAPS = "'Cinzel', Georgia, serif";
const HOLE = { x: 125, y: 30 };
const SHAPE = '42,0 208,0 250,42 250,300 0,300 0,42';
export const TITLE_STEPS = Object.freeze([40, 32, 26, 22]);
export const FACE_HEIGHT = 282;     // inside the keyline, as designed
export const FACE_SPARE = 16;       // at least this much under the last line


export const TAG_CSS = `
.gt-wrap { position: relative; width: 250px; margin: 86px auto 0; transform: rotate(-4deg); transform-origin: ${HOLE.x}px ${HOLE.y}px; }
.gt-wrap[data-arrive] { animation: gt-drop 600ms cubic-bezier(0.22,1,0.36,1) both; }
.gt-wrap[data-lifting] { animation: gt-lift 300ms cubic-bezier(0.4,0,1,1) both; }
@keyframes gt-drop { from { opacity: 0; transform: translateY(-24px) rotate(-8deg); } to { opacity: 1; transform: translateY(0) rotate(-4deg); } }
@keyframes gt-lift { from { opacity: 1; transform: translateY(0) rotate(-4deg); } to { opacity: 0; transform: translateY(-24px) rotate(-4deg); } }
.gt-cut { clip-path: polygon(42px 0, calc(100% - 42px) 0, 100% 42px, 100% 100%, 0 100%, 0 42px); }
.gt-outer { background: linear-gradient(180deg, #f7f2ea, #ece4d3); padding: 8px; min-height: 300px; box-sizing: border-box; box-shadow: 0 18px 40px rgba(0,0,0,0.35); }
.gt-line { background: #9a7b35; padding: 1px; min-height: 284px; box-sizing: border-box; clip-path: polygon(38px 0, calc(100% - 38px) 0, 100% 38px, 100% 100%, 0 100%, 0 38px); }
.gt-inner { background: linear-gradient(180deg, #f6f0e6, #ece4d3); min-height: 282px; box-sizing: border-box; padding: 58px 16px 16px; text-align: center; clip-path: polygon(37px 0, calc(100% - 37px) 0, 100% 37px, 100% 100%, 0 100%, 0 37px); }
.gt-deco { position: absolute; left: 0; top: -78px; width: 250px; height: 124px; pointer-events: none; overflow: visible; }
.gt-deco .gt-bow { stroke-dasharray: 1; stroke-dashoffset: 0; }
.gt-wrap[data-arrive] .gt-bow { stroke-dashoffset: 1; animation: g-draw 500ms cubic-bezier(0.22,1,0.36,1) 200ms forwards; }
.gt-spent .gt-faded { opacity: 0.38; }
.gt-outline { position: relative; height: 300px; }
.gt-outline svg { position: absolute; inset: 0; overflow: visible; }
.gt-outline[data-loading] svg, .gt-outline[data-loading] .gt-skel { animation: g-pulse 1.6s ease-in-out infinite; }
.gt-skel { display: block; margin: 0 auto; background: rgba(245,240,232,0.08); border-radius: 6px; }
.gt-stamp { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%) rotate(-11deg); padding: 8px 16px; white-space: nowrap;
  font-family: ${CAPS}; font-weight: 600; font-size: 15px; letter-spacing: 0.24em; color: #7a1f2b;
  border: 2.5px double #7a1f2b; border-radius: 6px; background: rgba(245,240,232,0.55); }
@keyframes g-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes g-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes g-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes g-fade-out { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .gt-wrap[data-arrive] { animation: g-fade 120ms linear both; }
  .gt-wrap[data-lifting] { animation: g-fade-out 120ms linear both; }
  .gt-wrap[data-arrive] .gt-bow { animation: none; stroke-dashoffset: 0; }
  .gt-outline[data-loading] svg, .gt-outline[data-loading] .gt-skel { animation: none; opacity: 0.8; }
}
`;

/** The bow and the hole, drawn over the tag (the strands pass through the hole). `bow` false: the hole alone. */
export function TagDecoration({ bow = true }) {
  const b = { className: 'gt-bow', pathLength: 1 };
  return (
    <svg className="gt-deco" viewBox="0 -78 250 124" aria-hidden="true" focusable="false">
      <circle cx={HOLE.x} cy={HOLE.y} r="7.5" fill="#0c0918" stroke="#c9a84c" strokeWidth="2" />
      {bow && (
        <>
          <path {...b} d={`M${HOLE.x} -20 C ${HOLE.x - 6} 0, ${HOLE.x - 3} 18, ${HOLE.x - 2} ${HOLE.y}`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
          <path {...b} d={`M${HOLE.x} -20 C ${HOLE.x + 6} 0, ${HOLE.x + 3} 18, ${HOLE.x + 2} ${HOLE.y}`} fill="none" stroke="#b8963f" strokeWidth="2.6" strokeLinecap="round" />
          <path {...b} d={`M${HOLE.x} -22 C ${HOLE.x - 30} -62, ${HOLE.x - 58} -30, ${HOLE.x} -22 Z`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinejoin="round" />
          <path {...b} d={`M${HOLE.x} -22 C ${HOLE.x + 30} -62, ${HOLE.x + 58} -30, ${HOLE.x} -22 Z`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinejoin="round" />
          <path {...b} d={`M${HOLE.x - 2} -20 L ${HOLE.x - 26} 6`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
          <path {...b} d={`M${HOLE.x + 2} -20 L ${HOLE.x + 24} 8`} fill="none" stroke="#c9a84c" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx={HOLE.x} cy="-22" r="4.2" fill="#c9a84c" />
        </>
      )}
    </svg>
  );
}

/** A first guess by length, so most titles fit on the first measurement; the measurement decides. */
const titleGuess = (t) => { const n = [...String(t || '')].length; return n > 44 ? 26 : n > 24 ? 32 : 40; };

/**
 * The largest step at which the face's content ends FACE_SPARE above its designed foot. Measured in the
 * DOM, synchronously, on the face as drawn (fonts loaded). The smallest step when none fits.
 */
export function fitTitle(inner, titleEl) {
  // In the face's own layout (offsets), never getBoundingClientRect: the tag is turned −4°, and a turned
  // box's bounding rect is its corners', some 16px taller than the face it measures.
  const fits = () => {
    const kids = [...inner.children];
    const last = kids.length ? Math.max(...kids.map((k) => k.offsetTop + k.offsetHeight)) - inner.offsetTop : 0;
    const wide = titleEl.scrollWidth <= titleEl.clientWidth + 0.5;
    return wide && last + FACE_SPARE <= FACE_HEIGHT;
  };
  for (const size of TITLE_STEPS) {
    titleEl.style.fontSize = `${size}px`;
    if (fits()) return size;
  }
  return TITLE_STEPS[TITLE_STEPS.length - 1];
}

function TagFace({ eyebrow, title, author, from, fromLabel, big, innerRef, titleRef, size }) {
  return (
    <div className="gt-outer gt-cut">
      <div className="gt-line">
        <div className="gt-inner" ref={innerRef} data-gift-face>
          <p style={{ margin: 0, fontFamily: CAPS, fontWeight: 600, fontSize: big ? 19 : 11.5, letterSpacing: '0.18em', color: '#6b5520', lineHeight: 1.5 }}>{eyebrow}</p>
          {title && <p ref={titleRef} data-gift-title data-size={size} style={{ margin: '10px 0 0', fontFamily: SERIF, fontWeight: 600, fontSize: size, lineHeight: 1.05, color: '#2a1840', overflowWrap: 'anywhere', textWrap: 'balance' }}>{title}</p>}
          {author && <p style={{ margin: '8px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 17, color: '#4f473a' }}>by {author}</p>}
          {(title || big) && <span aria-hidden="true" style={{ display: 'block', width: 72, height: 1, background: '#9a7b35', margin: '16px auto 0' }} />}
          {fromLabel && <p data-gift-from style={{ margin: '14px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 18, color: '#2a1840' }}>from {from || fromLabel}</p>}
        </div>
      </div>
    </div>
  );
}

/**
 * The tag. `title` absent: the eyebrow alone. Never a story's title in the share card (ruling 22).
 * variant: 'tag' | 'outline' | 'spent'; `stamp` (spent); `loading` (outline); `arrive`, `lifting` (tag).
 */
export default function GiftTag({ eyebrow, title = null, author = null, from = null, fromLabel = null, big = false,
  variant = 'tag', stamp = null, loading = false, arrive = false, lifting = false }) {
  if (variant === 'outline') {
    return (
      <div className="gt-wrap" data-gift-tag="outline" aria-hidden="true">
        <style>{TAG_CSS}</style>
        <div className="gt-outline" data-loading={loading || undefined}>
          <svg viewBox="0 0 250 300" width="250" height="300" focusable="false">
            <polygon points={SHAPE} fill="rgba(245,240,232,0.04)" stroke="rgba(245,240,232,0.22)" strokeWidth="1.5" strokeLinejoin="round" />
            <circle cx={HOLE.x} cy={HOLE.y} r="7.5" fill="none" stroke="rgba(245,240,232,0.22)" strokeWidth="1.5" />
          </svg>
          {loading && (
            <div style={{ position: 'relative', paddingTop: 70 }}>
              <span className="gt-skel" style={{ width: 110, height: 10 }} />
              <span className="gt-skel" style={{ width: 170, height: 30, marginTop: 16 }} />
              <span className="gt-skel" style={{ width: 130, height: 30, marginTop: 8 }} />
              <span className="gt-skel" style={{ width: 96, height: 14, marginTop: 16 }} />
              <span className="gt-skel" style={{ width: 120, height: 14, marginTop: 32 }} />
            </div>
          )}
        </div>
      </div>
    );
  }
  // a new title, author or sender is a new fit: remount, so the fit starts again hidden
  return <FittedTag key={`${title}|${author}|${from}|${fromLabel}|${eyebrow}`} {...{ eyebrow, title, author, from, fromLabel, big, variant, stamp, arrive, lifting }} />;
}

/** The tag itself, its title fitted to the face before it shows. */
function FittedTag({ eyebrow, title, author, from, fromLabel, big, variant, stamp, arrive, lifting }) {
  const inner = useRef(null);
  const titleEl = useRef(null);
  const [size, setSize] = useState(title ? titleGuess(title) : null);
  const [fitted, setFitted] = useState(!title);
  useLayoutEffect(() => {
    if (!title) return undefined;
    let off = false;
    const fit = () => { if (off || !inner.current || !titleEl.current) return; setSize(fitTitle(inner.current, titleEl.current)); setFitted(true); };
    // a microtask still runs before the first paint; with the fonts still loading, the tag waits for them
    (document.fonts && document.fonts.status !== 'loaded' ? document.fonts.ready : Promise.resolve()).then(fit);
    return () => { off = true; };
  }, [title]);
  const spent = variant === 'spent';
  return (
    <div className={`gt-wrap${spent ? ' gt-spent' : ''}`} data-gift-tag={spent ? 'spent' : 'tag'} data-fitted={fitted || undefined} aria-hidden={spent || undefined}
      data-arrive={(arrive && fitted) || undefined} data-lifting={lifting || undefined} style={fitted ? undefined : { visibility: 'hidden' }}>
      <style>{TAG_CSS}</style>
      <div className="gt-faded">
        <TagFace eyebrow={eyebrow} title={title} author={author} from={from} fromLabel={fromLabel} big={big} innerRef={inner} titleRef={titleEl} size={size} />
        <TagDecoration bow={!spent} />
      </div>
      {spent && stamp && <span className="gt-stamp" aria-hidden="true" data-gift-stamp={stamp}>{stamp}</span>}
    </div>
  );
}
