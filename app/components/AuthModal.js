'use client';

import { useState, useEffect, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
  deleteUser,
} from 'firebase/auth';
import { getDatabase, ref, update } from 'firebase/database';
import { auth } from '../lib/firebaseCore';
import { postAuthMail } from '../lib/authMail';
import { registerAccount, HandleRefused, AgeRefused } from '../lib/signup';
import { handleStatusLine, HANDLE_COPY } from '../lib/handle';
import { AGE_COPY } from '../lib/age';
import HandleField, { readHandleOwner, useHandleCheck } from './HandleField';
import { markSignupInFlight } from '../lib/profileCompletion';
import { answerYes, joinIfDue } from '../lib/newsletterAccount';
import { recordSource } from '../lib/arrivalStore';
import NewsletterTick from './NewsletterTick';
import { appleNameFrom, APPLE_PROVIDER_ID, APPLE_SCOPES, APPLE_COPY, APPLE_WEB_READY } from '../lib/appleSignIn';

// postAuthMail MOVED to app/lib/authMail.js in R9.5, unchanged apart from the status fields
// it now attaches to the error it throws. The verification resend calls the same endpoint
// now, and a second copy of this fetch sitting behind that button is exactly the drift the
// shared resend path exists to prevent. Behaviour here is identical — this modal reads
// err.message and nothing else.

// `skipVerify` (SHOP-B2, Ikenna's ruling, 24 Nov 2026): on the paperback shop's handoff page ONLY, a new email account
// goes straight on instead of to the "Check your inbox." screen. The verification email still goes;
// the reader is not asked to leave the tab the shop's session lives in. Everywhere else the screen
// stays exactly as it is. The shop handoff browser spec (test:shop-handoff) proves both.
// The pop-up, for Google and Apple alike. In an emulator build ONLY, a browser harness may stand in for
// the window itself (window.__FB_EMULATOR_POPUP__, see app/lib/firebase.js); the sign-in beneath it is
// still the emulator's. NEXT_PUBLIC_FB_EMULATOR is inlined at build, so in production this is
// signInWithPopup and nothing else.
function popupSignIn(provider) {
  if (process.env.NEXT_PUBLIC_FB_EMULATOR === '1' && typeof window !== 'undefined' && typeof window.__FB_EMULATOR_POPUP__ === 'function') {
    return window.__FB_EMULATOR_POPUP__(provider.providerId);
  }
  return signInWithPopup(auth, provider);
}

export default function AuthModal({ onClose, skipVerify = false }) {
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [dob, setDob] = useState('');
  const [handle, setHandle] = useState('');
  const [wantsNews, setWantsNews] = useState(false);   // MKT-1: never ticked for them
  const [handleCheck, setHandleCheck] = useHandleCheck(handle, { enabled: mode === 'register' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(false);
  const pollingRef = useRef(null);
  const welcomeSentRef = useRef(false);

  useEffect(() => {
    if (mode !== 'verify') return;
    welcomeSentRef.current = false;

    pollingRef.current = setInterval(async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        await user.reload();
        if (user.emailVerified && !welcomeSentRef.current) {
          welcomeSentRef.current = true;
          clearInterval(pollingRef.current);
          joinIfDue(user);   // MKT-1: the address is confirmed, so a yes at sign-up can join now
          // The welcome note is a courtesy sent AFTER verification has already
          // succeeded, so a failure here must not hold the modal open in front
          // of a reader who is, by this point, fully signed in and verified.
          // Logged rather than surfaced — but no longer swallowed unexamined.
          postAuthMail('welcome', user, user.displayName?.split(' ')[0])
            .catch((err) => console.error('[AuthModal] welcome mail failed:', err.message));
          onClose();
        }
      } catch {
        // Silent — polling will retry
      }
    }, 3000);

    return () => clearInterval(pollingRef.current);
  }, [mode]);

  const clearMessages = () => { setError(''); setSuccess(''); };
  const switchMode = (m) => { setMode(m); clearMessages(); };

  const handleSubmit = async () => {
    clearMessages();
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email, password);
        onClose();
      } else if (mode === 'register') {
        if (!name.trim()) { setError('Please enter your name.'); setLoading(false); return; }
        if (password !== confirmPassword) { setError("Passwords don't match."); setLoading(false); return; }
        if (!dob) { setError(AGE_COPY.missing); setLoading(false); return; }

        // The order, and what each failure leaves behind, is app/lib/signup.js. In short: a
        // failure before the profile is written deletes the account again and sends nothing;
        // a failed verification mail keeps the (complete) account and points at Resend.
        const { getApp } = await import('firebase/app');
        const db = getDatabase(getApp());
        let mailError = null, joined = null;
        // While this runs, the account exists before its profile does; the completion step
        // (ProfileCompletion) must not mistake it for a reader with no identity.
        const settle = markSignupInFlight();
        try {
          ({ mailError, user: joined } = await registerAccount({ email, password, name, dob, handle }, {
            readHandleOwner,
            createUser: (e, p) => createUserWithEmailAndPassword(auth, e, p),
            setDisplayName: (u, displayName) => updateProfile(u, { displayName }),
            writeProfile: (updates) => update(ref(db), updates),
            deleteAccount: (u) => deleteUser(u),
            sendVerification: (u, firstName) => postAuthMail('send-verification', u, firstName),
            now: () => Date.now(),
          }));
        } catch (err) {
          settle();
          // Refused before anything was created: say why.
          if (err instanceof AgeRefused) {
            setError(err.message);
            setLoading(false);
            return;
          }
          if (err instanceof HandleRefused) {
            setHandleCheck(err.check);
            setError(handleStatusLine(err.check).text);
            setLoading(false);
            return;
          }
          // createUser's own refusals (email in use, weak password) never reach the rollback,
          // so they carry no rolledBack and fall through to the message table below. Anything
          // that does carry it failed AFTER the account existed, and the reader needs to know
          // whether they can simply try again.
          if (err.rolledBack === undefined) throw err;
          console.error('[AuthModal] signup could not be completed:', err.message);
          if (err.handleTaken) setHandleCheck({ state: 'taken', handle: err.handle });
          setError(err.rolledBack
            ? (err.handleTaken ? HANDLE_COPY.raceLost(err.handle) : "We couldn't finish creating your account, so nothing was saved. Please try again.")
            : "We couldn't finish creating your account. Please contact us before trying again.");
          setLoading(false);
          return;
        }
        settle();
        // MKT-1: the account is complete. A yes is its own write after it, never waited for.
        if (wantsNews) answerYes(joined, 'sign-up');
        recordSource(joined);
        if (mailError) console.error('[AuthModal] verification mail failed:', mailError);

        if (skipVerify) { onClose(); return; }
        switchMode('verify');
        if (mailError) {
          setError(`Your account was created, but we couldn't send the verification email (${mailError}) — tap Resend below.`);
        }
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email);
        setSuccess('Password reset email sent. Check your inbox.');
      }
    } catch (e) {
      const msgs = {
        'auth/user-not-found': 'No account found with this email.',
        'auth/wrong-password': 'Incorrect password.',
        'auth/email-already-in-use': 'An account with this email already exists.',
        'auth/weak-password': 'Password must be at least 6 characters.',
        'auth/invalid-email': 'Please enter a valid email address.',
        'auth/invalid-credential': 'Incorrect email or password.',
      };
      setError(msgs[e.code] || e.message || 'Something went wrong. Please try again.');
    }
    setLoading(false);
  };

  const handleGoogle = async () => {
    clearMessages();
    try {
      const provider = new GoogleAuthProvider();
      await popupSignIn(provider);
      onClose();
    } catch (e) {
      setError('Google sign-in failed. Please try again.');
    }
  };

  // APPLE-W1 — the same pop-up route as Google, and the same failure line. A first sign-in's name
  // (Apple shares it once) becomes the account's display name, so the completion step starts from
  // it; the step waits for that (markSignupInFlight) before it reads the name.
  const handleApple = async () => {
    clearMessages();
    const settle = markSignupInFlight();
    try {
      const provider = new OAuthProvider(APPLE_PROVIDER_ID);
      for (const s of APPLE_SCOPES) provider.addScope(s);
      const result = await popupSignIn(provider);
      const name = appleNameFrom(result, getAdditionalUserInfo(result));
      if (name && !result.user.displayName) await updateProfile(result.user, { displayName: name }).catch(() => {});
      onClose();
    } catch (e) {
      setError(APPLE_COPY.failed);
    } finally {
      settle();
    }
  };

  const handleResend = async () => {
    if (resendCooldown) return;
    try {
      const user = auth.currentUser;
      if (!user) return;
      clearMessages();
      setResendCooldown(true);
      setTimeout(() => setResendCooldown(false), 30000);
      // Success is claimed AFTER the send succeeds, not before it is attempted.
      // The old order set the success message first and ignored the result, so
      // "Verification email resent" appeared even as the request 401'd.
      await postAuthMail('send-verification', user, user.displayName?.split(' ')[0]);
      setSuccess('Verification email resent');
    } catch (err) {
      console.error('[AuthModal] resend failed:', err.message);
      setError(`Couldn't resend: ${err.message}`);
    }
  };

  const titles = {
    signin: 'Welcome back.',
    register: 'Join the island.',
    forgot: 'Reset password.',
    verify: 'Check your inbox.',
  };
  const subtitles = {
    signin: 'Sign in to your account',
    register: 'Create your free reader account',
    forgot: "Enter your email and we'll send a reset link",
    verify: `We've sent a verification link to ${email}`,
  };
  const buttonLabels = {
    signin: 'Sign in',
    register: 'Create account',
    forgot: 'Send reset link',
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400&family=Inter:wght@300;400;500&display=swap');

        .auth-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.88);
          backdrop-filter: blur(10px);
          z-index: 2000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1rem;
          animation: am-fade 0.2s ease;
          overflow-y: auto;
        }
        @keyframes am-fade { from { opacity: 0; } to { opacity: 1; } }

        .auth-modal {
          background: #0d0d0d;
          border: 1px solid rgba(255,255,255,0.09);
          border-radius: 2px;
          width: 100%;
          max-width: 420px;
          position: relative;
          overflow: hidden;
          animation: am-up 0.3s cubic-bezier(0.22,1,0.36,1);
          margin: auto;
        }
        @keyframes am-up {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        /* GIFT-5c: under Reduce Motion the fade-and-rise is a 120ms fade; nothing moves. */
        @media (prefers-reduced-motion: reduce) {
          .auth-backdrop, .auth-modal { animation: am-fade 120ms linear; }
        }

        .auth-top-bar { height: 3px; background: #6b2fad; }
        .auth-inner { padding: 2.25rem 2.25rem 1.75rem; }

        .auth-close {
          position: absolute;
          top: 1.1rem;
          right: 1.25rem;
          background: none;
          border: none;
          color: rgba(255,255,255,0.2);
          font-size: 1.1rem;
          cursor: pointer;
          line-height: 1;
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-weight: 300;
          transition: color 0.2s;
          z-index: 1;
        }
        .auth-close:hover { color: rgba(255,255,255,0.6); }

        .auth-eyebrow {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 0.68rem;
          font-weight: 600;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.28);
          margin-bottom: 1.5rem;
        }
        .auth-eyebrow span { color: #9b6dff; }

        .auth-title {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 2.2rem;
          font-weight: 300;
          color: #f5f0e8;
          line-height: 1.05;
          margin-bottom: 0.3rem;
          letter-spacing: -0.01em;
        }

        .auth-subtitle {
          font-size: 0.76rem;
          color: rgba(255,255,255,0.28);
          margin-bottom: 1.75rem;
          letter-spacing: 0.02em;
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-weight: 500;
          line-height: 1.5;
        }

        .auth-error {
          background: rgba(220,38,38,0.08);
          border: 1px solid rgba(220,38,38,0.2);
          border-radius: 1px;
          padding: 0.6rem 0.85rem;
          font-size: 0.78rem;
          color: #fca5a5;
          margin-bottom: 1.1rem;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-success {
          background: rgba(34,197,94,0.08);
          border: 1px solid rgba(34,197,94,0.2);
          border-radius: 1px;
          padding: 0.6rem 0.85rem;
          font-size: 0.78rem;
          color: #86efac;
          margin-bottom: 1.1rem;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-google {
          width: 100%;
          background: #fff;
          border: none;
          border-radius: 1px;
          padding: 0.8rem;
          font-size: 0.9rem;
          font-weight: 500;
          color: #1f1f1f;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.6rem;
          font-family: 'Cormorant Garamond', Georgia, serif;
          letter-spacing: 0.01em;
          margin-bottom: 1rem;
          transition: opacity 0.2s;
        }
        .auth-google:hover { opacity: 0.92; }
        /* APPLE-W1 — Apple's white button (Apple's rules: on a dark ground, the white style; Apple's
           logo and title in black; a system font for the title). The box is the Google button's
           exactly (the same class, so width, height, padding, radius, gap and margin cannot drift),
           with a fixed height on both so the two line up whatever the fonts measure. */
        .auth-google, .auth-apple { height: 44px; box-sizing: border-box; }
        .auth-google:has(+ .auth-apple) { margin-bottom: 8px; }
        .auth-google.auth-apple { color: #000; font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif; font-size: 0.86rem; letter-spacing: 0; }

        .auth-or {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin-bottom: 1rem;
        }
        .auth-or::before, .auth-or::after {
          content: '';
          flex: 1;
          height: 1px;
          background: rgba(255,255,255,0.06);
        }
        .auth-or span {
          font-size: 0.7rem;
          font-weight: 500;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.18);
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-field { margin-bottom: 1rem; }

        .auth-row2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.75rem;
          align-items: end;   /* "Confirm password" takes two lines on a phone: the boxes still line up */
        }

        .auth-label {
          display: block;
          font-size: 0.68rem;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.6);
          margin-bottom: 0.4rem;
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-weight: 500;
        }

        .auth-dob-tag {
          font-size: 0.55rem;
          font-weight: 500;
          letter-spacing: 0.08em;
          background: rgba(107,47,173,0.15);
          border: 1px solid rgba(107,47,173,0.25);
          color: #9b6dff;
          padding: 0.1rem 0.45rem;
          border-radius: 1px;
          text-transform: uppercase;
          vertical-align: middle;
          margin-left: 0.4rem;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-input {
          width: 100%;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 1px;
          padding: 0.78rem 0.95rem;
          font-size: 0.92rem;
          color: #e8e0d4;
          font-family: 'Cormorant Garamond', Georgia, serif;
          outline: none;
          transition: border-color 0.2s, background 0.2s;
          box-sizing: border-box;
        }
        .auth-input:focus {
          border-color: rgba(107,47,173,0.55);
          background: rgba(107,47,173,0.04);
        }
        .auth-input::placeholder {
          color: rgba(255,255,255,0.13);
          font-style: italic;
        }
        .auth-input[type="date"] { color-scheme: dark; font-family: 'Cormorant Garamond', Georgia, serif; font-size: 0.82rem; }

        .auth-hint {
          font-size: 0.7rem;
          font-weight: 500;
          color: rgba(255,255,255,0.6);
          margin-top: 0.3rem;
          font-style: italic;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-forgot {
          text-align: right;
          margin-top: -0.4rem;
          margin-bottom: 0.85rem;
        }
        .auth-forgot button {
          background: none;
          border: none;
          color: rgba(155,109,255,0.5);
          font-size: 0.8rem;
          font-weight: 500;
          cursor: pointer;
          padding: 0;
          font-family: 'Cormorant Garamond', Georgia, serif;
          transition: color 0.2s;
        }
        .auth-forgot button:hover { color: #9b6dff; }

        .auth-btn {
          width: 100%;
          background: #6b2fad;
          border: none;
          border-radius: 1px;
          padding: 0.88rem;
          font-size: 0.75rem;
          font-weight: 600;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: #fff;
          cursor: pointer;
          font-family: 'Cormorant Garamond', Georgia, serif;
          transition: background 0.2s, transform 0.1s;
        }
        .auth-btn:hover { background: #7c3aed; }
        .auth-btn:active { transform: scale(0.99); }
        .auth-btn:disabled { opacity: 0.45; cursor: not-allowed; }

        .auth-footer {
          padding: 1rem 2.25rem;
          border-top: 1px solid rgba(255,255,255,0.06);
          background: rgba(255,255,255,0.012);
          text-align: center;
        }
        .auth-footer p {
          font-size: 0.74rem;
          font-weight: 500;
          color: rgba(255,255,255,0.28);
          margin: 0;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }
        .auth-footer button {
          background: none;
          border: none;
          color: #9b6dff;
          cursor: pointer;
          font-size: inherit;
          font-family: inherit;
          font-weight: 500;
          padding: 0;
          transition: color 0.2s;
        }
        .auth-footer button:hover { color: #c4b5fd; }

        .auth-verify-icon {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          background: rgba(107,47,173,0.12);
          border: 1px solid rgba(107,47,173,0.25);
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 0 1.5rem;
        }

        .auth-verify-steps {
          margin: 1.5rem 0;
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }
        .auth-verify-step {
          display: flex;
          align-items: flex-start;
          gap: 0.75rem;
          font-size: 0.78rem;
          color: rgba(255,255,255,0.45);
          font-family: 'Cormorant Garamond', Georgia, serif;
          line-height: 1.5;
        }
        .auth-verify-step-num {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: rgba(107,47,173,0.2);
          border: 1px solid rgba(107,47,173,0.3);
          color: #9b6dff;
          font-size: 0.68rem;
          font-weight: 600;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin-top: 1px;
          font-family: 'Cormorant Garamond', Georgia, serif;
        }

        .auth-resend {
          background: none;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 1px;
          width: 100%;
          padding: 0.78rem;
          font-size: 0.75rem;
          font-weight: 500;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.4);
          cursor: pointer;
          font-family: 'Cormorant Garamond', Georgia, serif;
          transition: border-color 0.2s, color 0.2s;
          margin-top: 0.75rem;
        }
        .auth-resend:hover:not(:disabled) { border-color: rgba(107,47,173,0.4); color: #9b6dff; }
        .auth-resend:disabled { opacity: 0.35; cursor: not-allowed; }
      `}</style>

      <div className="auth-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="auth-modal">
          <div className="auth-top-bar" />
          <button className="auth-close" onClick={onClose}>✕</button>

          <div className="auth-inner">
            <div className="auth-eyebrow">Calvary <span>Scribblings</span></div>

            {mode === 'verify' ? (
              <>
                <div className="auth-verify-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#9b6dff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2"/>
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                  </svg>
                </div>
                <h2 className="auth-title">{titles.verify}</h2>
                <p className="auth-subtitle">{subtitles.verify}</p>

                {error && <div className="auth-error">{error}</div>}
                {success && <div className="auth-success">{success}</div>}

                <div className="auth-verify-steps">
  <div className="auth-verify-step">
    <div className="auth-verify-step-num">1</div>
    <span>Check your inbox for an email from Calvary Scribblings — and your junk or spam folder if you don't see it</span>
  </div>
  <div className="auth-verify-step">
    <div className="auth-verify-step-num">2</div>
    <span>Click the verification link inside</span>
  </div>
  <div className="auth-verify-step">
    <div className="auth-verify-step-num">3</div>
    <span>Return here — your account will activate automatically</span>
  </div>
</div>

                <button className="auth-btn" onClick={onClose}>Done — I'll verify shortly</button>
                <button className="auth-resend" onClick={handleResend} disabled={resendCooldown}>
                  {resendCooldown ? 'Email sent — check your inbox' : 'Resend verification email'}
                </button>
              </>
            ) : (
              <>
                <h2 className="auth-title">{titles[mode]}</h2>
                <p className="auth-subtitle">{subtitles[mode]}</p>

                {error && <div className="auth-error">{error}</div>}
                {success && <div className="auth-success">{success}</div>}

                {mode !== 'forgot' && (
                  <>
                    <button className="auth-google" onClick={handleGoogle}>
                      <svg width="16" height="16" viewBox="0 0 48 48">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                      </svg>
                      Continue with Google
                    </button>
                    {(APPLE_WEB_READY || process.env.NEXT_PUBLIC_FB_EMULATOR === '1') && (
                    <button className="auth-google auth-apple" data-auth-apple onClick={handleApple}>
                      <svg width="14" height="16" viewBox="0 0 814 1000" aria-hidden="true">
                        <path fill="#000" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/>
                      </svg>
                      {APPLE_COPY.button}
                    </button>
                    )}
                    <div className="auth-or"><span>or</span></div>
                  </>
                )}

                {mode === 'register' && (
                  <div className="auth-field">
                    <label className="auth-label">Full name</label>
                    <input className="auth-input" type="text" placeholder="Your name" value={name} onChange={e => setName(e.target.value)} />
                  </div>
                )}

                {mode === 'register' && (
                  <div className="auth-field">
                    <HandleField id="auth-handle" value={handle} onChange={setHandle} check={handleCheck}
                      inputClassName="auth-input" labelClassName="auth-label" hintClassName="auth-hint" />
                  </div>
                )}

                <div className="auth-field">
                  <label className="auth-label">Email address</label>
                  <input className="auth-input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
                </div>

                {mode !== 'forgot' && (
                  mode === 'register' ? (
                    <div className="auth-row2">
                      <div className="auth-field">
                        <label className="auth-label">Password</label>
                        <input className="auth-input" type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} />
                      </div>
                      <div className="auth-field">
                        <label className="auth-label">Confirm password</label>
                        <input className="auth-input" type="password" placeholder="••••••••" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
                      </div>
                    </div>
                  ) : (
                    <div className="auth-field">
                      <label className="auth-label">Password</label>
                      <input
                        className="auth-input"
                        type="password"
                        placeholder="••••••••"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                      />
                    </div>
                  )
                )}

                {mode === 'signin' && (
                  <div className="auth-forgot">
                    <button onClick={() => switchMode('forgot')}>Forgot password?</button>
                  </div>
                )}

                {mode === 'register' && (
                  <div className="auth-field">
                    <label className="auth-label">
                      {AGE_COPY.label}
                      <span className="auth-dob-tag">Age Go</span>
                    </label>
                    <input className="auth-input" type="date" value={dob} onChange={e => setDob(e.target.value)} />
                    <div className="auth-hint">{AGE_COPY.hint}</div>
                  </div>
                )}

                {mode === 'register' && <NewsletterTick id="auth-news" checked={wantsNews} onChange={setWantsNews} />}

                <button className="auth-btn" onClick={handleSubmit} disabled={loading}>
                  {loading ? 'Please wait...' : buttonLabels[mode]}
                </button>
              </>
            )}
          </div>

          {mode !== 'verify' && (
            <div className="auth-footer">
              <p>
                {mode === 'signin' && <>No account? <button onClick={() => switchMode('register')}>Create one — it's free</button></>}
                {mode === 'register' && <>Already a member? <button onClick={() => switchMode('signin')}>Sign in</button></>}
                {mode === 'forgot' && <>Remember your password? <button onClick={() => switchMode('signin')}>Sign in</button></>}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}