'use client';

// GIFT-5c — GIFT READY and its link (Claude's v2 mock, approved 19 Dec 2026, ruling 40), in the sheet after
// a free gift and on /gifts?sent= after paying, and the link block /gift and /gifts reuse.
//
//   · Ready is centred: a 56px ring whose gift glyph draws in, GIFT READY, "Your gift is ready." at 36,
//     the lead at 18 with the story's title in italics.
//   · Where navigator.share exists, the gold "Share the link" leads; it shares the LINK ALONE, never a
//     title or words naming the story (ruling 40). Then the link field with Copy at its right; elsewhere
//     the field and Copy lead.
//   · Copy turns to "Copied" with a tick for 1.6s, announced politely. A copy that fails says so and
//     selects the link, so the reader can copy it themself.
//   · Under it, the Gifts page line at 14, then (in the sheet) the allowance line at 16.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { GIFT_COPY as C } from '../../lib/giftUi';
import { SERIF, CAPS } from '../../lib/giftLook';
import { GiftIcon, ShareIcon, TickIcon, AlertIcon } from './GiftIcons';

export { SERIF, CAPS };

/** A gold-ringed disc holding the gift glyph (drawn in when `draw`) or a tick. */
export function Ring({ size = 56, check = false, draw = false, turning = false }) {
  return (
    <span data-gift-ring className="g-ring" style={{ width: size, height: size, position: 'relative' }}>
      {turning && (
        <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="g-turning" style={{ position: 'absolute', inset: -1 }}>
          <path d="M28 1.5a26.5 26.5 0 0 1 26.5 26.5" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      {check ? <TickIcon size={Math.round(size * 0.42)} stroke={1.8} draw={draw} /> : <GiftIcon size={Math.round(size * 0.4)} stroke={1.5} draw={draw} />}
    </span>
  );
}

/** Is there a native share sheet? Read after mount, so the server's markup and the first paint agree. */
export function useCanShare() {
  const [can, setCan] = useState(false);
  useEffect(() => { Promise.resolve().then(() => setCan(typeof navigator !== 'undefined' && typeof navigator.share === 'function')); }, []);
  return can;
}

/** The link, Copy (and its announcement), and a copy that failed. */
export function LinkField({ link }) {
  const input = useRef(null);
  const [state, setState] = useState('idle');     // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(link);
      setState('copied');
      timer.current = setTimeout(() => setState('idle'), 1600);
    } catch {
      setState('failed');
      input.current?.focus();
      input.current?.select();
    }
  };
  return (
    <div style={{ minWidth: 0 }}>
      <div className="g-linkfield">
        <input ref={input} readOnly value={link} aria-label="The gift link" data-gift-link onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="g-copy" onClick={copy} data-gift-copy data-state={state}>
          {state === 'copied' ? <><TickIcon size={16} />{C.copied}</> : C.copy}
        </button>
      </div>
      <span className="g-sr" aria-live="polite" data-gift-copied-announce>{state === 'copied' ? C.copiedAnnounce : ''}</span>
      {state === 'failed' && (
        <p className="g-notice g-swap" role="alert" data-gift-copy-failed style={{ margin: '8px 0 0' }}><AlertIcon size={18} />{C.copyFailed}</p>
      )}
    </div>
  );
}

/** Share the link (where the device can), then the link field and Copy. */
export function LinkBlock({ link }) {
  const canShare = useCanShare();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }} data-gift-linkblock>
      {canShare && (
        <button type="button" className="g-btn" data-gift-share onClick={() => navigator.share({ url: link }).catch(() => {})}>
          <ShareIcon size={20} />{C.share}
        </button>
      )}
      <LinkField link={link} />
    </div>
  );
}

/** GIFT READY. `focusRef` receives the heading, so focus never drops out of the sheet when this arrives. */
export default function GiftReady({ link, title, allowanceLine = null, focusRef = null }) {
  return (
    <div data-gift-ready className="g-swap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <Ring size={56} draw />
      <p className="g-label" style={{ marginTop: 16 }}>{C.readyEyebrow}</p>
      <h2 ref={focusRef} tabIndex={-1} className="g-t36 g-paper" style={{ margin: '8px 0 0', fontFamily: SERIF, outline: 'none' }}>{C.readyTitle}</h2>
      <p className="g-t18 g-body" style={{ margin: '16px 0 0' }}>{C.readyLead}<i>{title}</i>.</p>
      <div style={{ alignSelf: 'stretch', marginTop: 24, textAlign: 'left' }}><LinkBlock link={link} /></div>
      <p className="g-t14 g-quiet" style={{ margin: '16px 0 0' }}>
        {C.readyFoot}<Link href="/gifts" data-gift-page-link className="g-inline" style={{ whiteSpace: 'nowrap' }}>{C.giftsPage}</Link>{C.readyFootTail}
      </p>
      {allowanceLine && <p className="g-t16 g-soft" data-gift-left-after style={{ margin: '8px 0 0' }}>{allowanceLine}</p>}
    </div>
  );
}
