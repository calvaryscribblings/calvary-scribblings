'use client';

// GIFT-3 — /gift#<token>: RECEIVING A GIFT. The token is the fragment, read here and sent in a request
// BODY to /api/gifts, so it never reaches a request line, a Referer or a log. Nothing here promises Story
// Island.
//
// GIFT-5c (Claude's v2 mock, approved 19 Dec 2026, ruling 43):
//   · the brand mark centred at the top, a 44px link;
//   · loading: the tag's outline in its exact place and turn, pulsing, with skeleton lines and a
//     skeleton button (aria-busy);
//   · arriving: the tag drops in and its bow draws; then the note, HOW IT BEGINS and the button, 80ms apart;
//   · accepting: "Opening your gift…", busy, the tag stays; accepted: the tag lifts away as a tick draws,
//     then one centred column;
//   · spent gifts (opened, withdrawn, already yours): the tag faded under a stamp, and the sentence;
//   · a bad link (a 404 only) and a gift that couldn't load (offline, 5xx, 429) are different screens:
//     the second says nothing is lost and offers Try again;
//   · an accept that fails for any reason but the four known codes keeps the tag and says so.

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/AuthContext';
import AuthModal from '../components/AuthModal';
import GiftTag from '../components/gifts/GiftTag';
import GiftStyle from '../components/gifts/GiftStyle';
import { Ring, LinkBlock } from '../components/gifts/GiftReady';
import { AlertIcon, WifiOffIcon } from '../components/gifts/GiftIcons';
import { GIFT_COPY as C, callGifts } from '../lib/giftUi';
import { CAPS, MOTION } from '../lib/giftLook';

const CSS = `
.gr-page { min-height: 100vh; background: #0c0918; color: #e6e0d6; position: relative; overflow: hidden; }
.gr-page::before { content: ''; position: absolute; left: 50%; top: 120px; width: 520px; height: 520px; transform: translateX(-50%); background: radial-gradient(circle, rgba(201,168,76,0.16), rgba(201,168,76,0) 62%); pointer-events: none; }
.gr-page::after { content: ''; position: absolute; left: 50%; bottom: -220px; width: 760px; height: 460px; transform: translateX(-50%); background: radial-gradient(ellipse, rgba(107,47,173,0.28), rgba(107,47,173,0) 65%); pointer-events: none; }
.gr-body { position: relative; z-index: 1; max-width: 460px; margin: 0 auto; padding: 16px 24px 64px; box-sizing: border-box; }
.gr-brand { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; margin: 0 auto; width: max-content; padding: 0 8px; text-decoration: none; border-radius: 12px; }
.gr-brand:focus-visible { outline: 2px solid #f5f0e8; outline-offset: 3px; }
.gr-next { animation: g-up12 ${MOTION.swap}ms ${MOTION.arrive} both; }
.gr-col { display: flex; flex-direction: column; align-items: center; text-align: center; }
`;

const subscribe = (on) => { window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); };
const readHash = () => window.location.hash.replace(/^#/, '');

function Brand() {
  return (
    <Link href="/" className="gr-brand" data-gift-brand>
      {/* eslint-disable-next-line @next/next/no-img-element -- a 24px mark; the export has no image optimiser */}
      <img src="/cs-logo-512-v3.png" alt="" width={24} height={24} style={{ width: 24, height: 24, objectFit: 'contain' }} />
      <span style={{ fontFamily: CAPS, fontWeight: 600, fontSize: 12, letterSpacing: '0.2em', color: '#a8a093' }}>{C.brand}</span>
    </Link>
  );
}
/** "See what else is on the island", as a second-rank button (under a spent gift, a bad link) or a 44px link. */
const Home = ({ button = false }) => (button
  ? <Link href="/" data-gift-home className="g-btn2 g-block" style={{ marginTop: 16 }}>{C.home}</Link>
  : <Link href="/" data-gift-home className="g-link" style={{ marginTop: 8 }}>{C.home}</Link>);
/** A step that arrives after the tag, `i` steps of 80ms apart. */
const Next = ({ i, arrive, children, style }) => (
  <div className={arrive ? 'gr-next g-anim' : undefined} style={{ ...style, ...(arrive ? { animationDelay: `${MOTION.tag + i * 80}ms` } : null) }}>{children}</div>
);

/** The accepted view: one centred column. "yours." never stands alone. */
export function Accepted({ title, from, href }) {
  return (
    <div data-gift-state="accepted" className="gr-col g-swap" style={{ marginTop: 48 }}>
      <Ring size={72} check draw />
      <p className="g-label" style={{ marginTop: 24 }}>{C.acceptedEyebrow}</p>
      <h1 className="g-t36 g-paper" style={{ margin: '8px 0 0' }}><i>{title}</i>{' '}<span style={{ whiteSpace: 'nowrap' }}>{C.acceptedTail.trim()}</span></h1>
      <p className="g-t18 g-body" style={{ margin: '16px 0 0' }}>A gift from {from || C.fromReader}. It stays open for you, whenever you want it.</p>
      <a href={href} className="g-btn" style={{ marginTop: 32 }} data-gift-read>{C.readNow}</a>
      <p className="g-t16 g-soft" style={{ margin: '16px 0 0' }} data-gift-in-library>{C.inLibrary}</p>
      <Home />
    </div>
  );
}

/** A gift that can't be opened by this reader: the tag faded under its stamp, and the sentence. */
function Spent({ state, view, stamp, children }) {
  return (
    <div data-gift-state={state} className="g-swap">
      <GiftTag variant="spent" stamp={stamp} eyebrow={C.tagEyebrow} title={view?.title || null} author={view?.author || null} from={view?.from} fromLabel={view?.title ? C.fromReader : null} />
      <div className="gr-col" style={{ marginTop: 32 }}>{children}</div>
    </div>
  );
}

export default function GiftReceive() {
  const { user, loading } = useAuth() || {};
  const token = useSyncExternalStore(subscribe, readHash, () => '');
  const [view, setView] = useState(null);           // the tag's data, or { state }
  const [phase, setPhase] = useState('loading');     // loading | tag | lifting | accepted | yours | opened | withdrawn | already | bad | failed
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [acceptFailed, setAcceptFailed] = useState(false);
  const [askSignIn, setAskSignIn] = useState(false);
  const [wantAccept, setWantAccept] = useState(false);
  const [arrive, setArrive] = useState(true);

  useEffect(() => {
    if (loading) return undefined;
    let off = false;
    if (!token) { Promise.resolve().then(() => { if (!off) setPhase('bad'); }); return () => { off = true; }; }
    callGifts(user || null, { action: 'view', token }).then((v) => {
      if (off) return;
      setView(v);
      if (v.state === 'cancelled') setPhase('withdrawn');
      else if (v.state === 'unavailable') setPhase('bad');
      else if (v.openedByYou) setPhase('accepted');
      else if (v.yours) setPhase('yours');
      else if (v.state === 'opened') setPhase('opened');
      else setPhase('tag');
    }).catch((e) => { if (!off) setPhase(e?.status === 404 ? 'bad' : 'failed'); });
    return () => { off = true; };
  }, [token, user, loading, attempt]);

  const accept = useCallback(async () => {
    if (busy) return;
    if (!user) { setWantAccept(true); setAskSignIn(true); return; }
    setBusy(true); setAcceptFailed(false); setArrive(false);
    try {
      await callGifts(user, { action: 'accept', token });
      setPhase('lifting');
      setTimeout(() => setPhase('accepted'), 300);
    } catch (e) {
      const next = { already_yours: 'already', opened: 'opened', own_gift: 'yours', cancelled: 'withdrawn' }[e?.code];
      if (next) setPhase(next); else setAcceptFailed(true);
    }
    setBusy(false);
  }, [user, token, busy]);

  // signed in from the sign-in this page opened: go on to accept, once
  useEffect(() => {
    if (!user || !wantAccept || phase !== 'tag') return;
    Promise.resolve().then(() => { setWantAccept(false); accept(); });
  }, [user, wantAccept, phase, accept]);

  const title = view?.title || '';
  const tag = (extra = {}) => (
    <GiftTag eyebrow={C.tagEyebrow} title={title} author={view?.author} from={view?.from} fromLabel={C.fromReader} {...extra} />
  );
  let body;
  if (phase === 'loading') {
    body = (
      <div data-gift-state="loading" aria-busy="true" aria-label="Opening the gift">
        <GiftTag variant="outline" loading eyebrow="" />
        <div className="gr-col" style={{ marginTop: 40, gap: 8 }}>
          <div className="g-skel" style={{ width: '70%', height: 18 }} />
          <div className="g-skel" style={{ width: '50%', height: 18 }} />
        </div>
        <div className="g-skel" style={{ height: 52, borderRadius: 12, marginTop: 32 }} />
      </div>
    );
  } else if (phase === 'bad') {
    body = (
      <div data-gift-state="bad" className="g-swap">
        <GiftTag variant="outline" eyebrow="" />
        <div className="gr-col" style={{ marginTop: 40 }}>
          <p className="g-t26 g-paper" style={{ margin: 0 }}>{C.badLink}</p>
          <Home button />
        </div>
      </div>
    );
  } else if (phase === 'failed') {
    body = (
      <div data-gift-state="failed" className="g-swap">
        <GiftTag variant="outline" eyebrow="" />
        <div className="gr-col" style={{ marginTop: 40 }}>
          <span style={{ color: '#e8a3a3' }}><WifiOffIcon size={26} /></span>
          <p className="g-t26 g-paper" style={{ margin: '16px 0 0' }}>{C.loadFailed}</p>
          <p className="g-t18 g-soft" style={{ margin: '8px 0 0' }}>{C.loadFailedNext}</p>
          <button type="button" className="g-btn" style={{ marginTop: 24 }} onClick={() => { setPhase('loading'); setAttempt((n) => n + 1); }} data-gift-retry>{C.tryAgain}</button>
        </div>
      </div>
    );
  } else if (phase === 'withdrawn') {
    body = <Spent state="withdrawn" view={view} stamp={C.stampWithdrawn}><p className="g-t26 g-paper" style={{ margin: 0 }}>{C.withdrawn}</p><Home button /></Spent>;
  } else if (phase === 'opened') {
    body = (
      <Spent state="opened" view={view} stamp={C.stampOpened}>
        <p className="g-t26 g-paper" style={{ margin: 0 }}>{C.openedElse}</p>
        <p className="g-t18 g-soft" style={{ margin: '8px 0 0' }}>{C.openedOnce}</p>
        <Home button />
      </Spent>
    );
  } else if (phase === 'already') {
    body = (
      <Spent state="already" view={view} stamp={C.stampAlready}>
        <p className="g-t26 g-paper" style={{ margin: 0 }}>You already have <i>{title}</i>. This gift stays open for someone else.</p>
        <a href={`/stories/${view?.slug}`} className="g-btn" style={{ marginTop: 24 }} data-gift-read>{C.readNow}</a>
        <Home button />
      </Spent>
    );
  } else if (phase === 'yours') {
    body = (
      <div data-gift-state="yours" className="g-swap">
        {tag()}
        <p className="g-t26 g-paper" style={{ margin: '40px 0 24px', textAlign: 'center' }}>{C.yours}</p>
        <LinkBlock link={typeof window === 'undefined' ? '' : window.location.href} />
        <div className="gr-col"><Home /></div>
      </div>
    );
  } else if (phase === 'accepted') {
    body = <Accepted title={title} from={view?.from} href={`/stories/${view?.slug}`} />;
  } else {
    body = (
      <div data-gift-state="tag">
        {tag({ arrive, lifting: phase === 'lifting' })}
        <div style={phase === 'lifting' ? { opacity: 0, transition: `opacity 300ms ${MOTION.leave}` } : undefined}>
          {view.note && (
            <Next i={0} arrive={arrive} style={{ marginTop: 40 }}>
              <p data-gift-note-shown className="g-t20 g-body" style={{ margin: 0, fontStyle: 'italic', textAlign: 'center', textWrap: 'balance' }}>‘{view.note}’</p>
            </Next>
          )}
          {view.opening && (
            <Next i={1} arrive={arrive} style={{ marginTop: 32 }}>
              <p className="g-label">{C.begins}</p>
              <p data-gift-opening className="g-t18 g-soft" style={{ margin: '8px 0 0' }}>{view.opening}</p>
            </Next>
          )}
          <Next i={2} arrive={arrive} style={{ marginTop: 32 }}>
            {acceptFailed && (
              <p className="g-notice g-swap" role="alert" data-gift-accept-failed style={{ margin: '0 0 16px' }}><AlertIcon size={18} />{C.acceptFailed}</p>
            )}
            <button type="button" className="g-btn" aria-busy={busy || undefined} onClick={accept} data-gift-accept>{busy ? C.opening : C.accept}</button>
            <p className="g-t14 g-quiet" style={{ margin: '8px 0 0', textAlign: 'center' }}>{C.acceptNote}</p>
          </Next>
        </div>
      </div>
    );
  }

  return (
    <div className="gr-page g-root" data-gift-page>
      <GiftStyle />
      <style>{CSS}</style>
      <div className="gr-body">
        <Brand />
        {body}
      </div>
      {askSignIn && !user && <AuthModal onClose={() => setAskSignIn(false)} />}
    </div>
  );
}
