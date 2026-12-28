'use client';
// SHARE-1 (Ikenna's approved drawing, 28 Dec 2026), made from the gift page's parts. Opening it changes
// nothing: only the button leaves the newsletter. The words and the request are app/lib/newsletter.js.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import GiftStyle from '../../components/gifts/GiftStyle';
import { Brand, GROUND_CSS } from '../../components/gifts/GiftGround';
import { Ring } from '../../components/gifts/GiftReady';
import { LEAVE_COPY as C, leaveNewsletter, leaveQuery } from '../../lib/newsletter';

const subscribe = (on) => { window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); };
const readHash = () => window.location.hash;

export default function LeaveNewsletter() {
  const hash = useSyncExternalStore(subscribe, readHash, () => null);   // null: the exported page, before it can read the link
  const query = hash === null ? null : leaveQuery(hash);
  const [answer, setAnswer] = useState({ query: null, said: null });      // what the last press on this link came to
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  const said = answer.query === query ? answer.said : null;
  const state = hash === null ? 'loading' : !query || said === 'dead' ? 'dead' : said === 'done' ? 'done' : 'ask';

  // the button has gone: say what happened
  useEffect(() => { if (said === 'done' || said === 'dead') heading.current?.focus(); }, [said]);

  async function press() {
    if (busy) return;
    setBusy(true); setAnswer({ query, said: null });
    setAnswer({ query, said: await leaveNewsletter(query) });
    setBusy(false);
  }

  const words = { ask: [C.ask, C.askBody], done: [C.done, C.doneBody], dead: [C.dead, C.deadBody] }[state];
  return (
    <main className="gr-page g-root">
      <GiftStyle />
      <style>{GROUND_CSS}</style>
      <div className="gr-body">
        <Brand />
        <div key={state} data-leave={state} className="gr-col g-swap" style={{ marginTop: state === 'done' ? 48 : 88 }}>
          {state === 'done' && <Ring size={72} check draw />}
          <p className="g-label" style={state === 'done' ? { marginTop: 24 } : undefined}>{C.label}</p>
          {words && (
            <>
              <h1 ref={heading} tabIndex={-1} className="g-t36 g-paper" style={{ margin: '8px 0 0', outline: 'none' }}>{words[0]}</h1>
              <p className="g-t18 g-body" style={{ margin: '16px 0 0', textWrap: 'balance', overflowWrap: 'anywhere' }}>{words[1]}</p>
            </>
          )}
          {state === 'ask' && (
            <>
              <button type="button" className="g-btn" aria-busy={busy} onClick={press} style={{ marginTop: 32 }}>{C.leave}</button>
              <p role="alert" className="g-t16 g-paper" style={{ margin: said === 'failed' ? '16px 0 0' : 0, textWrap: 'balance' }}>{said === 'failed' ? C.failed : ''}</p>
              <Link href="/" className="g-link" style={{ marginTop: 8 }}>{C.keep}</Link>
            </>
          )}
          {(state === 'done' || state === 'dead') && <Link href="/" className="g-link" style={{ marginTop: 16 }}>{C.home}</Link>}
        </div>
      </div>
    </main>
  );
}
