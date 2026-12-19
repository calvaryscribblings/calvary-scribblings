'use client';

// GIFT-3 — the shared pieces of the gift screens: the gift glyph, the gold ring, and the GIFT READY
// block (in the sheet after a free gift; on /gifts?sent= after paying). The mock's sizes and colours.

import { useState } from 'react';
import Link from 'next/link';
import { GIFT_COPY as C, GIFT_INK as K } from '../../lib/giftUi';

export const SERIF = "'Cormorant Garamond', Georgia, serif";
export const CAPS = "'Cinzel', Georgia, serif";

/** The gift glyph: a stroked parcel with a bow, currentColor. */
export function GiftGlyph({ size = 12, stroke = 1.6 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7c-1.5-3-5-3.5-5-1.2C7 7 10 7 12 7z M12 7c1.5-3 5-3.5 5-1.2C17 7 14 7 12 7z" />
    </svg>
  );
}
function Check({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  );
}
/** The 56px ring, holding the gift glyph or a check. */
export function Ring({ check = false }) {
  return (
    <span data-gift-ring style={{ width: 56, height: 56, borderRadius: '50%', border: '1.5px solid rgba(201,168,76,0.55)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: K.gold, flexShrink: 0 }}>
      {check ? <Check /> : <GiftGlyph size={22} stroke={1.5} />}
    </span>
  );
}

export const goldButton = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: 52, padding: '0 1.2rem',
  background: K.gold, color: K.night, border: 0, borderRadius: 8, fontFamily: CAPS, fontSize: 13, fontWeight: 600,
  letterSpacing: '0.14em', textTransform: 'uppercase', cursor: 'pointer', textDecoration: 'none',
};
export const outlineButton = {
  ...goldButton, background: 'transparent', color: K.gold, border: '1px solid rgba(201,168,76,0.55)',
};
export const eyebrow = { margin: 0, fontFamily: CAPS, fontSize: 12, fontWeight: 600, letterSpacing: '0.2em', color: K.gold };

/** The link, its Copy, and Share… where the device has one. */
export function LinkField({ link }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field is selectable */ }
  };
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', minHeight: 52, border: '1px solid rgba(201,168,76,0.32)', borderRadius: 8, overflow: 'hidden' }}>
      <input readOnly value={link} aria-label="The gift link" data-gift-link onFocus={(e) => e.currentTarget.select()}
        style={{ flex: 1, minWidth: 0, padding: '0 0.9rem', background: 'transparent', border: 0, color: K.body, fontFamily: SERIF, fontSize: 16, textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }} />
      <button type="button" onClick={copy} data-gift-copy style={{ ...goldButton, width: 'auto', minHeight: 'auto', borderRadius: 0, padding: '0 1.1rem' }}>{copied ? C.copied : C.copy}</button>
    </div>
  );
}

/** GIFT READY: the ring, the headline, the link, Copy and Share…, and the Gifts page. */
export default function GiftReady({ link, title }) {
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return (
    <div data-gift-ready style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Ring />
      <p style={eyebrow}>{C.readyEyebrow}</p>
      <h2 style={{ margin: 0, fontFamily: SERIF, fontWeight: 400, fontSize: 32, lineHeight: 1.1, color: K.paper }}>{C.readyTitle}</h2>
      <p style={{ margin: 0, fontFamily: SERIF, fontSize: 18, lineHeight: 1.45, color: K.body }}>{C.readyLead}<i>{title}</i>.</p>
      <LinkField link={link} />
      {canShare && (
        <button type="button" data-gift-share style={outlineButton} onClick={() => navigator.share({ url: link }).catch(() => {})}>{C.share}</button>
      )}
      <p style={{ margin: 0, fontFamily: SERIF, fontSize: 14.5, lineHeight: 1.45, color: K.quiet }}>
        {C.readyFoot}<Link href="/gifts" data-gift-page-link style={{ color: K.gold, whiteSpace: 'nowrap' }}>{C.giftsPage}</Link>{C.readyFootTail}
      </p>
    </div>
  );
}
