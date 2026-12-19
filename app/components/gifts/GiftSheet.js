'use client';

// GIFT-3 — THE SHEET (the approved mock, part 2): a bottom sheet on a phone, a centred dialog up to
// 440px wide on a wide screen. The story, the note, and either "Send it free" (with the month's free
// gifts left, from the real allowance) or "Pay £1 and get the link" by the reader's currency. After a
// free gift it shows GIFT READY in place. A real dialog: focus moves in and is trapped, Escape closes,
// and focus goes back to the pill.

import { useCallback, useEffect, useRef, useState } from 'react';
import { GIFT_COPY as C, GIFT_INK as K, freeLeftLine, renewLine, payLabel, callGifts } from '../../lib/giftUi';
import { useCurrency } from '../../lib/currency';
import { NOTE_MAX } from '../../lib/gifts';
import GiftReady, { SERIF, CAPS, goldButton, eyebrow } from './GiftReady';
import GrowTextarea from '../GrowTextarea';

const CSS = `
.gs-back { position: fixed; inset: 0; z-index: 2000; background: rgba(5,3,12,0.62); display: flex; align-items: flex-end; justify-content: center; }
.gs-sheet { position: relative; width: 100%; max-height: 92vh; overflow-y: auto; background: #0c0918; border-top: 1px solid rgba(201,168,76,0.28); border-radius: 16px 16px 0 0; padding: 10px 20px calc(22px + env(safe-area-inset-bottom)); box-sizing: border-box; color: #e6e0d6; }
.gs-handle { width: 36px; height: 4px; border-radius: 2px; background: rgba(245,240,232,0.24); margin: 0 auto 10px; }
@media (min-width: 600px) {
  .gs-back { align-items: center; }
  .gs-sheet { max-width: 440px; border-radius: 16px; border: 1px solid rgba(201,168,76,0.28); padding: 18px 24px 24px; }
  .gs-handle { display: none; }
}
.gs-note { box-sizing: border-box; width: 100%; padding: 10px 12px; background: transparent; color: #f5f0e8; border: 1px solid rgba(201,168,76,0.32); border-radius: 8px; font-family: ${SERIF}; font-size: 17px; line-height: 1.4; resize: vertical; }
.gs-note::placeholder { color: #a39c93; }
.gs-sheet button:focus-visible, .gs-sheet textarea:focus-visible, .gs-sheet a:focus-visible, .gs-sheet input:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }
`;

const FOCUSABLE = 'button:not([disabled]), [href], textarea, input, [tabindex]:not([tabindex="-1"])';

export default function GiftSheet({ story, user, onClose }) {
  const box = useRef(null);
  const closeRef = useRef(null);
  const [currency] = useCurrency();
  const [allowance, setAllowance] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(null);

  useEffect(() => {
    let off = false;
    callGifts(user, { action: 'allowance' }).then((a) => { if (!off) setAllowance(a); }).catch(() => { if (!off) setAllowance({ left: 0, eligible: false }); });
    return () => { off = true; };
  }, [user]);

  // focus in, trapped; Escape closes
  useEffect(() => { closeRef.current?.focus(); }, []);
  const onKey = useCallback((e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key !== 'Tab' || !box.current) return;
    const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, [onClose]);

  const send = async () => {
    setBusy(true); setError('');
    try {
      if (allowance?.left > 0) {
        const r = await callGifts(user, { action: 'create', slug: story.slug, note, free: true });
        setReady(r.link);
      } else {
        const r = await callGifts(user, { action: 'checkout', slug: story.slug, note, currency });
        window.location.assign(r.url);
        return;
      }
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const free = allowance && allowance.left > 0;
  const usedUp = allowance && allowance.eligible && allowance.left === 0;
  const count = [...note].length;

  return (
    <div className="gs-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-gift-sheet-backdrop>
      <style>{CSS}</style>
      <div ref={box} className="gs-sheet" role="dialog" aria-modal="true" aria-labelledby="gs-title" onKeyDown={onKey} data-gift-sheet={ready ? 'ready' : 'compose'}>
        <div className="gs-handle" aria-hidden="true" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <p id="gs-title" style={eyebrow}>{C.eyebrow}</p>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={C.close} data-gift-close
            style={{ width: 44, height: 44, marginRight: -10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 0, color: K.soft, cursor: 'pointer' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {ready ? <div style={{ marginTop: 8 }}><GiftReady link={ready} title={story.title} /></div> : (
          <>
            <div style={{ display: 'flex', gap: 14, marginTop: 10 }} data-gift-story>
              {story.cover
                // eslint-disable-next-line @next/next/no-img-element -- a 64×96 cover; the export has no image optimiser
                ? <img src={story.cover} alt="" width={64} height={96} style={{ width: 64, height: 96, objectFit: 'cover', flexShrink: 0, borderRadius: 2 }} />
                : <span style={{ width: 64, height: 96, flexShrink: 0, background: '#1c1730', borderRadius: 2 }} />}
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontFamily: SERIF, fontWeight: 600, fontSize: 26, lineHeight: 1.1, color: K.paper, overflowWrap: 'anywhere' }}>{story.title}</p>
                {story.author && <p style={{ margin: '4px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 16, color: K.soft }}>by {story.author}</p>}
                {story.kind && <p style={{ margin: '6px 0 0', fontFamily: SERIF, fontSize: 12.5, letterSpacing: '0.1em', textTransform: 'uppercase', color: K.quiet }}>{story.kind}</p>}
              </div>
            </div>
            <p style={{ margin: '16px 0 0', fontFamily: SERIF, fontSize: 18, lineHeight: 1.45, color: K.body }}>{C.body}</p>
            <label htmlFor="gs-note" style={{ display: 'block', margin: '16px 0 6px', fontFamily: SERIF, fontSize: 16, color: K.soft }}>{C.noteLabel}</label>
            <GrowTextarea id="gs-note" className="gs-note" rows={3} maxLength={NOTE_MAX * 2} value={note} placeholder={C.notePlaceholder}
              onChange={(e) => setNote([...e.target.value].slice(0, NOTE_MAX).join(''))} data-gift-note data-field-large />
            <p style={{ margin: '4px 0 0', textAlign: 'right', fontFamily: SERIF, fontSize: 14, color: K.quiet }} data-gift-count>{count} / {NOTE_MAX}</p>
            <div style={{ marginTop: 14 }}>
              <button type="button" style={{ ...goldButton, opacity: busy || !allowance ? 0.6 : 1 }} disabled={busy || !allowance} onClick={send} data-gift-send={free ? 'free' : 'pay'}>
                {busy ? C.sending : free ? C.sendFree : payLabel(currency)}
              </button>
              {free && <p style={{ margin: '8px 0 0', fontFamily: SERIF, fontSize: 15.5, color: K.soft, textAlign: 'center' }} data-gift-left>{freeLeftLine(allowance.left, allowance.cap)}</p>}
              {usedUp && <p style={{ margin: '8px 0 0', fontFamily: SERIF, fontSize: 15.5, color: K.soft, textAlign: 'center' }} data-gift-renew>{renewLine(allowance.month)}</p>}
              {error && <p role="alert" style={{ margin: '8px 0 0', fontFamily: SERIF, fontSize: 15.5, color: '#f0a3a3', textAlign: 'center' }}>{error}</p>}
            </div>
            <p style={{ margin: '14px 0 0', fontFamily: SERIF, fontSize: 14.5, lineHeight: 1.45, color: K.quiet }}>{C.finePrint}</p>
          </>
        )}
      </div>
    </div>
  );
}

export { CAPS };
