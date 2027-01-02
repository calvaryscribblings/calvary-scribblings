'use client';
// ACCOUNT-1 — /account, the page Story Island's reader link opens. The rules and every word are
// app/lib/accountPage.js; this file prints no sentence of its own.
//
//   · Signed out: "Your account", and the site's own sign-in (AuthModal) opened at once, as
//     the shop handoff page opens it; the button under the heading opens it again. A new account completes
//     its handle and date of birth first (the completion step is NOT exempt here, as everywhere).
//   · Signed in: the reader's name as /profile shows it, and the four ways on. No prices, no pitch.
//   · A failed read: the account frame's own unavailable state, with its Retry.
//
// ⛔ NOTHING ON THIS PAGE NAVIGATES BY ITSELF. No router, no location, no redirect, in any state:
// the address is compiled into the iPhone app, and Apple's condition is that it opens straight onto
// this page. A reader leaves by tapping a link and only then. tests/account/account-page.test.mjs
// reads this file for it; tests/account/account.spec.mjs watches the address in a browser.
import { useState } from 'react';
import Link from 'next/link';
import AccountFrame, { AccountSkeleton } from '../components/AccountFrame';
import Unavailable from '../components/Unavailable';
import AuthModal from '../components/AuthModal';
import { useAuth } from '../lib/AuthContext';
import { useReliableLoad } from '../lib/useReliable';
import { ACCOUNT_COPY, visibleAccountLinks, accountName } from '../lib/accountPage';

const DISPLAY = "'Cormorant Garamond', Georgia, serif";
const SANS = 'Inter, system-ui, sans-serif';

const CSS = `
  .ac-body { max-width: 740px; margin: 0 auto; padding: 1.5rem 1.5rem 7rem; }
  .ac-title { font-family: ${DISPLAY}; font-size: clamp(1.9rem, 5vw, 2.4rem); font-weight: 400; color: #ffffff; line-height: 1.05; letter-spacing: -0.01em; margin: 0; white-space: nowrap; }
  .ac-name { font-family: ${DISPLAY}; font-size: 1.18rem; color: rgba(245,240,232,0.72); margin: 0.6rem 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ac-links { list-style: none; margin: 2rem 0 0; padding: 0; }
  .ac-links li + li { margin-top: 0.38rem; }
  .ac-link { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 52px; padding: 0 1.1rem; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; font-family: ${DISPLAY}; font-size: 1.08rem; color: #f5f0e8; text-decoration: none; white-space: nowrap; transition: border-color 0.18s, background 0.18s; }
  .ac-link:hover { background: rgba(167,139,250,0.06); border-color: rgba(167,139,250,0.32); }
  .ac-link:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
  .ac-link svg { flex-shrink: 0; color: rgba(167,139,250,0.85); }
  .ac-signin { margin-top: 2rem; min-height: 44px; padding: 0.78rem 1.4rem; border-radius: 9px; background: #6b2fad; color: #ffffff; border: 1px solid #6b2fad; font-family: ${SANS}; font-size: 0.72rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; white-space: nowrap; }
  .ac-signin:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
`;

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M9 5 L16 12 L9 19" />
    </svg>
  );
}

/** The frame, the heading, and whatever this state draws beneath it. */
function Page({ state, children }) {
  return (
    <AccountFrame>
      {/* QUIZ-2.2: the tab title. React 19 hoists a <title> into the document head from anywhere,
          and the static export carries it, so no layout is added above /account (see the test).
          TITLES-1: kept out of search the same way. */}
      <title>{ACCOUNT_COPY.tabTitle}</title>
      <meta name="robots" content="noindex, nofollow" />
      <style>{CSS}</style>
      <main className="ac-body" data-account={state}>
        <h1 className="ac-title" data-account-heading>{ACCOUNT_COPY.heading}</h1>
        {children}
      </main>
    </AccountFrame>
  );
}

export default function AccountPage() {
  const { user, loading } = useAuth() || {};
  const uid = user?.uid || null;

  // The one read: the name /profile shows. Signed out there is nothing to read. The result carries
  // the uid it was read for: at the render where a reader signs in, the signed-out read is still
  // 'ready' (with nothing in it) until the effect starts the new one, and drawing from it would flash
  // the fallback name and then the skeleton before the real name.
  const { phase, data, failure, refreshing, retry } = useReliableLoad(async () => {
    if (!uid) return { uid: null, name: null };
    const { db } = await import('../lib/firebaseCore');
    const { ref, get } = await import('firebase/database');
    const snap = await get(ref(db, `users/${uid}/displayName`));
    return { uid, name: snap.val() };
  }, [uid]);

  // Signed out: the sign-in opens at once, as the shop handoff page opens it. Once closed it stays closed
  // until the reader asks for it again.
  const [dismissed, setDismissed] = useState(false);

  if (loading) return <Page state="loading"><AccountSkeleton /></Page>;

  if (!user) {
    return (
      <Page state="signed-out">
        <button type="button" className="ac-signin" data-account-signin onClick={() => setDismissed(false)}>{ACCOUNT_COPY.signIn}</button>
        {!dismissed && <AuthModal onClose={() => setDismissed(true)} />}
      </Page>
    );
  }

  if (phase === 'failed') {
    return <Page state="unavailable"><Unavailable kind={failure} onRetry={retry} refreshing={refreshing} /></Page>;
  }
  if (phase !== 'ready' || data?.uid !== uid) return <Page state="loading"><AccountSkeleton /></Page>;

  return (
    <Page state="signed-in">
      <p className="ac-name" data-account-name>{accountName(data.name, user.displayName)}</p>
      <ul className="ac-links">
        {visibleAccountLinks(uid).map((l) => (
          <li key={l.key}>
            <Link className="ac-link" href={l.href} data-account-link={l.key}>
              <span>{l.label}</span>
              <Chevron />
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
