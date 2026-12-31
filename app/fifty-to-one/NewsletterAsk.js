'use client';

// MKT-1 — the newsletter, for a reader who reaches Fifty to One once it's full or closed. It sits in
// the entry card under the card's own words, in the entry form's field and the card's light button.
// Nothing here touches the entry: it talks to the newsletter Worker (app/lib/newsletter.js) alone.

import { useRef, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { joinNewsletter, looksLikeEmail, NEWSLETTER_COPY as N } from '../lib/newsletter.js';

export const FTO_NEWSLETTER_COPY = {
  line: 'The longlist, the shortlist and the winner will all be in our Friday newsletter.',
  field: 'Email address',
  button: 'Send me the newsletter',
};
const C = FTO_NEWSLETTER_COPY;

export default function NewsletterAsk() {
  const { user } = useAuth() || {};
  const [typed, setTyped] = useState(null);           // null: untouched, so the account's address shows
  const [phase, setPhase] = useState('idle');         // idle | busy | joined | already | invalid | later | failed
  const busy = useRef(false);                         // two presses in one frame are one request
  const field = useRef(null);
  const email = typed ?? user?.email ?? '';
  const bad = phase === 'invalid' || phase === 'later' || phase === 'failed';

  const submit = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    if (!looksLikeEmail(email)) { setPhase('invalid'); field.current?.focus(); return; }
    busy.current = true;
    setPhase('busy');
    const own = user?.email && email.trim().toLowerCase() === user.email.toLowerCase();
    const r = await joinNewsletter({ email, name: own ? user.displayName : '', place: 'fifty-to-one' });
    busy.current = false;
    setPhase(r);
  };

  return (
    <div className="fto-news" data-newsletter={phase}>
      <p className="fto-news-line">{C.line}</p>
      {/* the live region is there before its words are, so a screen reader hears them arrive */}
      <div role="status">{(phase === 'joined' || phase === 'already') && <p className="fto-news-done">{N[phase]}</p>}</div>
      {phase !== 'joined' && phase !== 'already' && (
        <form onSubmit={submit} noValidate>
          <label htmlFor="fto-news-email" className="fto-label">{C.field}</label>
          <div className="fto-news-row">
            <input
              id="fto-news-email" ref={field} type="email" inputMode="email" autoComplete="email" spellCheck="false" maxLength={320}
              className={`fto-field${bad ? ' fto-field-bad' : ''}`} data-field-large readOnly={phase === 'busy'}
              aria-invalid={phase === 'invalid' ? 'true' : undefined} aria-describedby={bad ? 'fto-news-err' : undefined}
              value={email} onChange={(e) => { setTyped(e.target.value); if (bad) setPhase('idle'); }}
            />
            <button type="submit" className="fto-light-btn" aria-busy={phase === 'busy' ? 'true' : undefined}>{C.button}</button>
          </div>
          {bad && (
            <p id="fto-news-err" role="alert" className="fto-err fto-news-err">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5v.5" /></svg>
              <span>{N[phase]}</span>
            </p>
          )}
        </form>
      )}
    </div>
  );
}
