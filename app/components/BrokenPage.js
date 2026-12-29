'use client';
// QUIZ-3 — THE HOUSE PAGE FOR A PAGE THAT BROKE, drawn as the house 404 is (NotFoundPage.js). Two hosts:
// app/error.js, inside the root layout, which hands it the tab links and the tab bar; and app/global-error.js,
// for a fault in the layout itself, which hands it nothing. So this file imports nothing but its words, and
// every face falls back to one already on the device.
//
// Try again reloads the document rather than re-rendering: a tab left open across a deploy is holding files
// that no longer exist, and only a new document names the new ones. The library link is a plain one likewise.
import { BROKEN_PAGE_COPY as copy } from '../lib/unavailableCopy';

const DISPLAY = "'Cormorant Garamond', Georgia, serif";
const LABEL = "'Cinzel', 'Cormorant Garamond', Georgia, serif";

const btn = (primary) => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 24px',
  borderRadius: 999, textDecoration: 'none', fontFamily: LABEL, fontSize: 11, letterSpacing: '0.18em',
  textTransform: 'uppercase', color: '#f5f0e8', cursor: 'pointer', boxSizing: 'border-box',
  border: `1px solid ${primary ? 'rgba(201,168,76,0.55)' : 'rgba(245,240,232,0.2)'}`,
  background: primary ? 'rgba(201,168,76,0.10)' : 'transparent',
});

export default function BrokenPage({ where, links = null, bar = null }) {
  return (
    <div data-broken={where} style={{ minHeight: '100vh', background: '#080610', color: '#f5f0e8', fontFamily: DISPLAY, display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4%', height: 64, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <a href="/public-library" style={{ fontSize: '1rem', fontWeight: 700, color: '#c4b5fd', textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Calvary Scribblings</a>
        {links}
      </header>
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '56px 24px' }}>
        <div role="alert" style={{ maxWidth: 440, textAlign: 'center' }}>
          <div style={{ fontFamily: LABEL, fontSize: 10, letterSpacing: '0.3em', color: '#c9a84c' }}>{copy.eyebrow}</div>
          <div aria-hidden="true" style={{ width: 56, height: 1, background: 'rgba(201,168,76,0.45)', margin: '8px auto 0' }} />
          <div aria-hidden="true" style={{ fontSize: 22, color: 'rgba(201,168,76,0.7)', marginTop: 24 }}>&#10022;</div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 6vw, 2.1rem)', fontWeight: 600, lineHeight: 1.2, margin: '16px 0 0', textWrap: 'balance' }}>{copy.title}</h1>
          <p style={{ fontSize: 17, lineHeight: 1.55, color: 'rgba(245,240,232,0.78)', margin: '12px 0 0', textWrap: 'pretty' }}>{copy.body}</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 28 }}>
            <button type="button" onClick={() => window.location.reload()} style={btn(true)}>{copy.retry}</button>
            <a href="/public-library" style={btn(false)}>{copy.home}</a>
          </div>
        </div>
      </main>
      {bar}
    </div>
  );
}
