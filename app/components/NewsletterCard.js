'use client';
// MKT-1 — A PROPOSAL, SWITCHED OFF (NEWSLETTER_CARD_ON in app/lib/newsletterAccount.js). One small
// card on /public-library for a signed-in reader who has never answered. Their answer is kept on the
// account, and it never asks again. It waits for a confirmed address, so its yes can be kept at once.
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { NEWSLETTER_CARD_COPY as C, NEWSLETTER_CARD_ON, answerYes, keepAnswer, readAnswer } from '../lib/newsletterAccount';
import { NEWSLETTER_COPY as N } from '../lib/newsletter';
import { pressStates, PRESS_KEYFRAMES } from '../lib/pressStates';

// The emulator draws it so it can be tested and pictured; NEXT_PUBLIC_FB_EMULATOR is never set in a real build.
const ON = NEWSLETTER_CARD_ON || process.env.NEXT_PUBLIC_FB_EMULATOR === '1';

export default function NewsletterCard() {
  const { user } = useAuth() || {};
  if (!ON || !user || user.isAnonymous || !user.emailVerified) return null;
  return <Ask key={user.uid} user={user} />;         // another account starts afresh
}

function Ask({ user }) {
  const uid = user.uid;
  const [asking, setAsking] = useState(false);       // true once we know they have never answered
  const [phase, setPhase] = useState('idle');        // idle | yes | no | joined | already | failed

  useEffect(() => {
    let on = true;
    readAnswer(uid).then((a) => { if (on && a === null) setAsking(true); }, () => {});   // unreadable: ask another day
    return () => { on = false; };
  }, [uid]);

  if (!asking) return null;
  const busy = phase === 'yes' || phase === 'no';
  const done = phase === 'joined' || phase === 'already';

  const yes = async () => { if (busy) return; setPhase('yes'); setPhase(await answerYes(user, 'library-card')); };
  const no = async () => {
    if (busy) return;
    setPhase('no');
    if (await keepAnswer(uid, { answer: false, place: 'library-card' })) setAsking(false); else setPhase('failed');
  };

  return (
    <section className="nc" aria-labelledby={done ? undefined : 'nc-title'} aria-label={done ? C.title : undefined} data-newsletter-card={phase}>
      <style>{`${PRESS_KEYFRAMES}
        .nc { box-sizing: border-box; margin: 24px 4%; padding: 24px; border: 1px solid rgba(201,168,76,0.28); border-radius: 12px; background: #0c0918; font-family: 'Cormorant Garamond', Georgia, serif; display: flex; flex-wrap: wrap; align-items: center; gap: 16px 24px; }
        .nc-text { flex: 1 1 260px; min-width: 0; }
        .nc h2 { margin: 0; font-size: 20px; font-weight: 600; line-height: 24px; color: #f5f0e8; text-wrap: balance; }
        .nc p { margin: 4px 0 0; font-size: 16px; font-weight: 500; line-height: 24px; color: #cfc6b6; text-wrap: pretty; }
        .nc p.nc-done { margin: 0; font-size: 18px; color: #f5f0e8; }
        .nc p.nc-err { flex: 1 0 100%; margin: 0; color: #e8a3a3; }
        .nc-btns { display: flex; gap: 12px; }
        .nc > [role='status']:empty { position: absolute; }  /* listening, and taking no room in the row */
        .nc button { min-height: 44px; padding: 0 20px; border-radius: 12px; border: 1px solid rgba(201,168,76,0.5); background: transparent; font: 600 18px/1 'Cormorant Garamond', Georgia, serif; color: #c9a84c; cursor: pointer; white-space: nowrap; }
        .nc button.nc-yes { background: #c9a84c; border-color: #c9a84c; color: #0c0918; }
        ${pressStates('.nc button.nc-yes', { bg: '#c9a84c', wash: '#0c0918' })}
        ${pressStates('.nc button.nc-no', {})}
      `}</style>
      {!done && (
        <>
          <div className="nc-text"><h2 id="nc-title">{C.title}</h2><p>{C.body}</p></div>
          <div className="nc-btns">
            <button type="button" className="nc-yes" onClick={yes} aria-busy={phase === 'yes' ? 'true' : undefined}>{C.yes}</button>
            <button type="button" className="nc-no" onClick={no} aria-busy={phase === 'no' ? 'true' : undefined}>{C.no}</button>
          </div>
          {phase === 'failed' && <p className="nc-err" role="alert">{N.failed}</p>}
        </>
      )}
      <div role="status">{done && <p className="nc-done">{N[phase]}</p>}</div>
    </section>
  );
}
