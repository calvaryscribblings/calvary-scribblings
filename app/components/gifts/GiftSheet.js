'use client';

// GIFT-5c — THE SHEET (Claude's v2 mock, approved 19 Dec 2026). A bottom sheet on a phone (20px top, a
// gold hairline, a 36×4 grabber, a 44px header row); from 600px a centred dialog up to 440px wide.
//
//   · Motion: the page dims over 240ms as the sheet rises over 360ms (the dialog fades up 12px over
//     240ms); leaving reverses in 240ms. Inside, states cross-fade and the sheet's height eases between
//     them, so nothing jumps. Reduce Motion: a 120ms fade, nothing moves (app/lib/giftLook.js).
//   · The action block keeps its height in every state. Loading shows a skeleton button and line, never
//     a price before the allowance is known; an allowance that can't be read says so, with Try again,
//     and offers no paying.
//   · Sending: the button stays focused and busy (aria-busy, never `disabled`), the note goes read-only,
//     and Escape still closes the sheet (a document listener, so it never depends on where focus is).
//   · Failures: a notice above the button in the words of giftUi.failureWords; never a server's or a
//     browser's own text. none_left and no_free_gifts turn the button into the pay button; signed_out
//     offers the site's sign-in, inside the sheet, so the note survives it.
//   · Ready: GIFT READY in place, with focus moved to its heading.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { GIFT_COPY as C, freeLeftLine, renewLine, payLabel, callGifts, failureWords, PAY_INSTEAD, PRICE_TEXT } from '../../lib/giftUi';
import { useCurrency } from '../../lib/currency';
import { NOTE_MAX } from '../../lib/gifts';
import { SERIF, CAPS, MOTION } from '../../lib/giftLook';
import GiftReady from './GiftReady';
import GiftStyle from './GiftStyle';
import Priced from './Priced';
import { AlertIcon, CloseIcon } from './GiftIcons';
import GrowTextarea from '../GrowTextarea';
import AuthModal from '../AuthModal';

const CSS = `
.gs-back { position: fixed; inset: 0; z-index: 2000; background: rgba(6,4,14,0.64); display: flex; align-items: flex-end; justify-content: center;
  animation: g-fade ${MOTION.swap}ms ${MOTION.arrive} both; }
.gs-back[data-leaving] { animation: g-fade-out ${MOTION.swap}ms ${MOTION.leave} both; }
.gs-sheet { position: relative; width: 100%; max-height: 92vh; overflow-y: auto; overscroll-behavior: contain; background: #0c0918;
  border-top: 1px solid rgba(201,168,76,0.28); border-radius: 20px 20px 0 0; padding: 8px 24px calc(24px + env(safe-area-inset-bottom)); box-sizing: border-box;
  animation: g-rise ${MOTION.sheet}ms ${MOTION.arrive} both; }
.gs-back[data-leaving] .gs-sheet { animation: g-sink ${MOTION.swap}ms ${MOTION.leave} both; }
.gs-grab { width: 36px; height: 4px; border-radius: 2px; background: rgba(245,240,232,0.24); margin: 0 auto 8px; }
.gs-size { transition: height ${MOTION.swap}ms ${MOTION.arrive}; overflow: hidden; }
.gs-cover { width: 64px; height: 96px; object-fit: cover; flex-shrink: 0; border-radius: 4px; box-shadow: 0 8px 20px -8px rgba(0,0,0,0.7); }
.gs-kind { margin: 8px 0 0; font-family: ${CAPS}; font-weight: 600; font-size: 12px; letter-spacing: 0.16em; color: #a8a093; text-transform: uppercase; }
.gs-action { min-height: 84px; display: flex; flex-direction: column; gap: 8px; }
@media (min-width: 600px) {
  .gs-back { align-items: center; padding: 24px; }
  .gs-sheet { max-width: 440px; border-radius: 16px; border: 1px solid rgba(201,168,76,0.28); padding: 16px 24px 24px; animation: g-up12 ${MOTION.swap}ms ${MOTION.arrive} both; }
  .gs-back[data-leaving] .gs-sheet { animation: g-down12 ${MOTION.swap}ms ${MOTION.leave} both; }
  .gs-grab { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .gs-back, .gs-sheet { animation: g-fade ${MOTION.reduced}ms linear both !important; }
  .gs-back[data-leaving], .gs-back[data-leaving] .gs-sheet { animation: g-fade-out ${MOTION.reduced}ms linear both !important; }
  .gs-size { transition: none; }
}
`;

const FOCUSABLE = 'button, [href], textarea, input, [tabindex]:not([tabindex="-1"])';

/** The sheet's height follows its content, eased (ResizeObserver on the inner block). */
function useEasedHeight() {
  const inner = useRef(null);
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [inner, h];
}

export default function GiftSheet({ story, user, onClose }) {
  const box = useRef(null);
  const closeRef = useRef(null);
  const sendRef = useRef(null);
  const readyHeading = useRef(null);
  const [inner, height] = useEasedHeight();
  const [currency] = useCurrency();
  const [allowance, setAllowance] = useState(null);   // null loading · 'failed' · the answer
  const [attempt, setAttempt] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);            // a failure code
  const [payInstead, setPayInstead] = useState(false);
  const [ready, setReady] = useState(null);            // { link, left, cap }
  const [askSignIn, setAskSignIn] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const price = PRICE_TEXT[currency] || PRICE_TEXT.gbp;

  useEffect(() => {
    let off = false;
    callGifts(user, { action: 'allowance' })
      .then((a) => { if (!off) setAllowance(a && typeof a === 'object' ? a : 'failed'); })
      .catch(() => { if (!off) setAllowance('failed'); });
    return () => { off = true; };
  }, [user, attempt]);

  const close = useCallback(() => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(onClose, MOTION.swap);
  }, [leaving, onClose]);

  // Escape closes from anywhere (focus may be on a busy button, or nowhere); Tab stays inside.
  useEffect(() => {
    const onKey = (e) => {
      if (askSignIn) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const inside = box.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, askSignIn]);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => { if (ready) readyHeading.current?.focus(); }, [ready]);

  const known = allowance && allowance !== 'failed';
  const free = known && allowance.left > 0 && !payInstead;

  const send = async () => {
    if (busy || !known) return;
    setBusy(true); setError(null);
    try {
      if (free) {
        const r = await callGifts(user, { action: 'create', slug: story.slug, note, free: true });
        const left = Number(r?.allowance?.left);
        setReady({ link: r.link, left: Number.isFinite(left) ? left : null, cap: Number(r?.allowance?.cap) || allowance.cap });
      } else {
        const r = await callGifts(user, { action: 'checkout', slug: story.slug, note, currency });
        window.location.assign(r.url);
        return;   // busy until the payment page takes over
      }
    } catch (e) {
      const code = e?.code || 'unavailable';
      if (PAY_INSTEAD.includes(code)) setPayInstead(true);
      setError(code);
    }
    setBusy(false);
  };

  const count = [...note].length;
  const usedUp = known && allowance.eligible && allowance.left === 0;
  const errorLine = error ? failureWords(error, { price }) : null;

  return (
    <div className="gs-back g-root" data-leaving={leaving || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} data-gift-sheet-backdrop>
      <GiftStyle />
      <style>{CSS}</style>
      <div ref={box} className="gs-sheet" role="dialog" aria-modal="true" aria-labelledby="gs-title" data-gift-sheet={ready ? 'ready' : 'compose'}>
        <div className="gs-grab" aria-hidden="true" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <p id="gs-title" className="g-label">{C.eyebrow}</p>
          <button ref={closeRef} type="button" className="g-icon-btn" onClick={close} aria-label={C.close} data-gift-close style={{ marginRight: -12 }}>
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="gs-size" style={height ? { height } : undefined}>
          <div ref={inner}>
            {ready ? (
              <div style={{ paddingTop: 8 }} key="ready">
                <GiftReady link={ready.link} title={story.title} focusRef={readyHeading}
                  allowanceLine={ready.left !== null && ready.cap ? freeLeftLine(ready.left, ready.cap) : null} />
              </div>
            ) : (
              <div key="compose">
                <div style={{ display: 'flex', gap: 16, marginTop: 8 }} data-gift-story>
                  {story.cover
                    // eslint-disable-next-line @next/next/no-img-element -- a 64×96 cover; the export has no image optimiser
                    ? <img src={story.cover} alt="" width={64} height={96} className="gs-cover" />
                    : <span className="gs-cover" style={{ background: '#1c1730', display: 'block' }} />}
                  <div style={{ minWidth: 0 }}>
                    <p className="g-t26 g-paper" style={{ margin: 0, fontWeight: 600, overflowWrap: 'anywhere', textWrap: 'balance' }}>{story.title}</p>
                    {story.author && <p className="g-t16 g-soft" style={{ margin: '4px 0 0', fontStyle: 'italic' }}>by {story.author}</p>}
                    {story.kind && <p className="gs-kind">{story.kind}</p>}
                  </div>
                </div>
                <p className="g-t18 g-body" style={{ margin: '16px 0 0' }}>{C.body}</p>
                <label htmlFor="gs-note" className="g-t16 g-soft" style={{ display: 'block', margin: '16px 0 8px' }}>{C.noteLabel}</label>
                <GrowTextarea id="gs-note" className="g-field" rows={3} maxLength={NOTE_MAX * 2} value={note} placeholder={C.notePlaceholder}
                  readOnly={busy} aria-readonly={busy || undefined}
                  onChange={(e) => setNote([...e.target.value].slice(0, NOTE_MAX).join(''))} data-gift-note data-field-large />
                <p className="g-t14 g-quiet g-onum" style={{ margin: '4px 0 0', textAlign: 'right' }} data-gift-count>{count} / {NOTE_MAX}</p>

                {errorLine && (
                  <div className="g-notice g-swap" role="alert" data-gift-error={error} style={{ marginTop: 16 }}>
                    <AlertIcon size={18} />
                    <span>
                      {error === 'no_email'
                        ? <>Paying in naira needs an email address on your account. Add one in <Link href="/settings">{C.settings}</Link>, then come back.</>
                        : error === 'currency'
                          ? <>That currency can’t be used here. Choose pounds, dollars or naira on the <Link href="/bookstore">Book Store page</Link>.</>
                          : <Priced text={errorLine} price={price} />}
                    </span>
                  </div>
                )}

                <div className="gs-action" style={{ marginTop: 16 }} data-gift-action={allowance === null ? 'loading' : allowance === 'failed' ? 'failed' : free ? 'free' : 'pay'}>
                  {allowance === null && (
                    <>
                      <div className="g-skel" style={{ height: 52, borderRadius: 12 }} data-gift-skeleton />
                      <div className="g-skel" style={{ height: 16, width: '60%', margin: '4px auto 0' }} />
                    </>
                  )}
                  {allowance === 'failed' && (
                    <div className="g-swap" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <p className="g-notice" role="alert" data-gift-allowance-failed style={{ margin: 0 }}><AlertIcon size={18} />{C.allowanceFailed}</p>
                      <button type="button" className="g-btn2 g-block" onClick={() => { setAllowance(null); setAttempt((n) => n + 1); }} data-gift-retry>{C.tryAgain}</button>
                    </div>
                  )}
                  {known && error === 'signed_out' && (
                    <button type="button" className="g-btn2 g-block" onClick={() => setAskSignIn(true)} data-gift-signin>{C.signIn}</button>
                  )}
                  {known && error !== 'signed_out' && (
                    <div className="g-swap" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button ref={sendRef} type="button" className="g-btn" aria-busy={busy || undefined} onClick={send} data-gift-send={free ? 'free' : 'pay'}>
                        {busy ? C.sending : free ? C.sendFree : <span data-gift-pay-label><Priced text={payLabel(currency)} price={price} /></span>}
                      </button>
                      {free && <p className="g-t16 g-soft" style={{ margin: 0, textAlign: 'center' }} data-gift-left>{freeLeftLine(allowance.left, allowance.cap)}</p>}
                      {!free && usedUp && <p className="g-t16 g-soft" style={{ margin: 0, textAlign: 'center' }} data-gift-renew>{renewLine(allowance.month)}</p>}
                    </div>
                  )}
                </div>
                <p className="g-t14 g-quiet" style={{ margin: '16px 0 0' }}>{C.finePrint}</p>
              </div>
            )}
          </div>
        </div>
      </div>
      {askSignIn && <AuthModal onClose={() => { setAskSignIn(false); setError(null); }} />}
    </div>
  );
}
