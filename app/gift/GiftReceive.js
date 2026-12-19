'use client';

// GIFT-3 — /gift#<token>: RECEIVING A GIFT (the approved mock, parts 4 and 5). The token is the
// fragment, read here and sent in a request BODY to /api/gifts, so it never reaches a request line, a
// Referer or a log. The night ground, the tag, the note, how the story begins, "Accept your gift", and
// every other state: opened by someone else, opened by you (the accepted view), your own, withdrawn,
// a bad link, and already yours by an earlier gift. Nothing here promises Story Island.

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/AuthContext';
import AuthModal from '../components/AuthModal';
import GiftTag from '../components/gifts/GiftTag';
import { Ring, LinkField, goldButton, eyebrow, SERIF, CAPS } from '../components/gifts/GiftReady';
import { GIFT_COPY as C, GIFT_INK as K, callGifts } from '../lib/giftUi';

const CSS = `
.gr-page { min-height: 100vh; background: #0c0918; color: #e6e0d6; position: relative; overflow: hidden; }
.gr-page::before { content: ''; position: absolute; left: 50%; top: 120px; width: 520px; height: 520px; transform: translateX(-50%); background: radial-gradient(circle, rgba(201,168,76,0.16), rgba(201,168,76,0) 62%); pointer-events: none; }
.gr-page::after { content: ''; position: absolute; left: 50%; bottom: -220px; width: 760px; height: 460px; transform: translateX(-50%); background: radial-gradient(ellipse, rgba(107,47,173,0.28), rgba(107,47,173,0) 65%); pointer-events: none; }
.gr-body { position: relative; z-index: 1; max-width: 460px; margin: 0 auto; padding: 28px 22px 64px; box-sizing: border-box; }
.gr-brand { display: flex; align-items: center; gap: 10px; text-decoration: none; }
.gr-page a:focus-visible, .gr-page button:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }
`;

const subscribe = (on) => { window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); };
const readHash = () => window.location.hash.replace(/^#/, '');

function Brand() {
  return (
    <Link href="/" className="gr-brand" data-gift-brand>
      {/* eslint-disable-next-line @next/next/no-img-element -- a 24px mark; the export has no image optimiser */}
      <img src="/cs-logo-512-v3.png" alt="" width={24} height={24} style={{ width: 24, height: 24, objectFit: 'contain' }} />
      <span style={{ fontFamily: CAPS, fontWeight: 600, fontSize: 12, letterSpacing: '0.2em', color: K.quiet }}>{C.brand}</span>
    </Link>
  );
}
const Home = () => <Link href="/" data-gift-home style={{ display: 'inline-block', marginTop: 22, fontFamily: SERIF, fontStyle: 'italic', fontSize: 18, color: K.gold }}>{C.home}</Link>;
function Message({ state, children }) {
  return (
    <div data-gift-state={state} style={{ marginTop: 40 }}>
      <p style={{ margin: 0, fontFamily: SERIF, fontSize: 24, lineHeight: 1.3, color: K.paper }}>{children}</p>
      <Home />
    </div>
  );
}

/** The accepted view (part 5). */
export function Accepted({ title, from, href }) {
  return (
    <div data-gift-state="accepted" style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Ring check />
      <p style={eyebrow}>{C.acceptedEyebrow}</p>
      <h1 style={{ margin: 0, fontFamily: SERIF, fontWeight: 400, fontSize: 36, lineHeight: 1.1, color: K.paper }}><i>{title}</i>{C.acceptedTail}</h1>
      <p style={{ margin: 0, fontFamily: SERIF, fontSize: 18, lineHeight: 1.45, color: K.body }}>A gift from {from || C.fromReader}. It stays open for you, whenever you want it.</p>
      <a href={href} style={goldButton} data-gift-read>{C.readNow}</a>
      <Home />
    </div>
  );
}

export default function GiftReceive() {
  const { user, loading } = useAuth() || {};
  const token = useSyncExternalStore(subscribe, readHash, () => '');
  const [view, setView] = useState(null);           // the tag's data, or { state }
  const [phase, setPhase] = useState('loading');     // loading | tag | accepted | <message state>
  const [busy, setBusy] = useState(false);
  const [askSignIn, setAskSignIn] = useState(false);
  const [wantAccept, setWantAccept] = useState(false);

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
    }).catch(() => { if (!off) setPhase('bad'); });
    return () => { off = true; };
  }, [token, user, loading]);

  const accept = useCallback(async () => {
    if (!user) { setWantAccept(true); setAskSignIn(true); return; }
    setBusy(true);
    try {
      await callGifts(user, { action: 'accept', token });
      setPhase('accepted');
    } catch (e) {
      setPhase({ already_yours: 'already', opened: 'opened', own_gift: 'yours', cancelled: 'withdrawn' }[e.code] || 'bad');
    }
    setBusy(false);
  }, [user, token]);

  // signed in from the sign-in this page opened: go on to accept, once
  useEffect(() => {
    if (!user || !wantAccept || phase !== 'tag') return;
    Promise.resolve().then(() => { setWantAccept(false); accept(); });
  }, [user, wantAccept, phase, accept]);

  const title = view?.title || '';
  let body;
  if (phase === 'loading') body = <div data-gift-state="loading" style={{ minHeight: 420 }} />;
  else if (phase === 'bad') body = <Message state="bad">{C.badLink}</Message>;
  else if (phase === 'withdrawn') body = <Message state="withdrawn">{C.withdrawn}</Message>;
  else if (phase === 'opened') body = <Message state="opened">{C.openedElse}</Message>;
  else if (phase === 'already') body = <Message state="already">You already have <i>{title}</i>. This gift stays open for someone else.</Message>;
  else if (phase === 'yours') {
    body = (
      <div data-gift-state="yours" style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ margin: 0, fontFamily: SERIF, fontSize: 24, lineHeight: 1.3, color: K.paper }}>{C.yours}</p>
        <LinkField link={typeof window === 'undefined' ? '' : window.location.href} />
        <Home />
      </div>
    );
  } else if (phase === 'accepted') body = <Accepted title={title} from={view?.from} href={`/stories/${view?.slug}`} />;
  else {
    body = (
      <div data-gift-state="tag">
        <GiftTag eyebrow={C.tagEyebrow} title={title} author={view.author} from={view.from} fromLabel={C.fromReader} />
        {view.note && <p data-gift-note-shown style={{ margin: '34px 0 0', fontFamily: SERIF, fontStyle: 'italic', fontSize: 21, lineHeight: 1.4, color: K.body, textAlign: 'center' }}>‘{view.note}’</p>}
        {view.opening && (
          <div style={{ marginTop: 28 }}>
            <p style={{ margin: 0, fontFamily: CAPS, fontSize: 11.5, fontWeight: 600, letterSpacing: '0.2em', color: K.gold }}>{C.begins}</p>
            <p data-gift-opening style={{ margin: '8px 0 0', fontFamily: SERIF, fontSize: 17.5, lineHeight: 1.5, color: K.soft }}>{view.opening}</p>
          </div>
        )}
        <button type="button" style={{ ...goldButton, marginTop: 28, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={accept} data-gift-accept>{C.accept}</button>
        <p style={{ margin: '10px 0 0', fontFamily: SERIF, fontSize: 14.5, lineHeight: 1.45, color: K.quiet, textAlign: 'center' }}>{C.acceptNote}</p>
      </div>
    );
  }

  return (
    <div className="gr-page" data-gift-page>
      <style>{CSS}</style>
      <div className="gr-body">
        <Brand />
        {body}
      </div>
      {askSignIn && !user && <AuthModal onClose={() => setAskSignIn(false)} />}
    </div>
  );
}
