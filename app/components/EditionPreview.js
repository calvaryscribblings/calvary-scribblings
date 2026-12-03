'use client';
// QUIZ-2.1 — the founder preview of a quiz edition: the toggle (in /admin) and the pill that says it
// is on (on every page, for the founder who turned it on). Neither renders anything for any other
// account, or once the edition is on (QUIZ-2.2: dated AND its terms approved, editionLive). See
// app/lib/editionPreview.js.

import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { isFounder } from '../lib/founders';
import { WINTER_2026, editionLive } from '../lib/leaderboards';
import { useEditionPreviewState, setEditionPreview } from '../lib/editionPreview';

const LABEL = "'Cinzel', 'Cormorant Garamond', Georgia, serif";

export function EditionPreviewToggle() {
  const { user } = useAuth() || {};
  const { on, known } = useEditionPreviewState(user);
  // The switch waits for the ACCOUNT write, and says so when it fails, as the archive preview's did.
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!isFounder(user?.uid) || editionLive(WINTER_2026)) return null;
  const flip = async () => {
    setBusy(true); setFailed(false);
    try { await setEditionPreview(!on, user); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <div data-edition-preview-toggle="" style={{ margin: '0 0 1rem', padding: '0.9rem 1rem', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 10, background: 'rgba(107,47,173,0.1)' }}>
      <div style={{ fontFamily: LABEL, fontSize: 11, letterSpacing: '0.18em', color: '#c4b5fd' }}>{`FOUNDER PREVIEW — THE ${WINTER_2026.edition.toUpperCase()} EDITION`}</div>
      <p style={{ margin: '0.45rem 0 0.7rem', fontSize: 14, lineHeight: 1.55, color: '#e6ddce' }}>
        Shows you the {WINTER_2026.edition} Edition as readers will see it once its terms are
        approved, open{WINTER_2026.windowLabel ? `, at its dates (${WINTER_2026.windowLabel})` : ', as if it had opened today'}:
        the banners, the board, the terms, and the edition attempt on quizzes you have taken. Taking a
        quiz for the edition does nothing in the preview. It follows your account, on every device you
        are signed in on. Nobody else is affected.
      </p>
      <button type="button" onClick={flip} disabled={busy || !known} aria-pressed={known ? on : undefined}
        style={{ fontFamily: LABEL, fontSize: 11, letterSpacing: '0.16em', padding: '0.55rem 1rem', borderRadius: 8, border: '1px solid #a78bfa', background: on ? 'transparent' : '#a78bfa', color: on ? '#ddd6fe' : '#1a0b2e', cursor: 'pointer' }}>
        {!known ? 'CHECKING…' : on ? 'TURN THE PREVIEW OFF' : 'TURN THE PREVIEW ON'}
      </button>
      {failed && (
        <p role="alert" style={{ margin: '0.6rem 0 0', fontSize: 13, color: '#f2b8a8' }}>
          That didn&rsquo;t save. Check your connection and try again.
        </p>
      )}
    </div>
  );
}

export function EditionPreviewPill() {
  const { user } = useAuth() || {};
  const { on } = useEditionPreviewState(user);
  if (!on || editionLive(WINTER_2026)) return null;
  return (
    <div role="status" data-edition-preview-pill="" style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 900, display: 'flex', gap: 10, alignItems: 'center', padding: '0.5rem 0.8rem', borderRadius: 999, background: '#1a0b2e', border: '1px solid #a78bfa', color: '#ddd6fe', fontFamily: LABEL, fontSize: 10.5, letterSpacing: '0.14em' }}>
      {`FOUNDER PREVIEW · ${WINTER_2026.edition.toUpperCase()} EDITION`}
      <button type="button" onClick={() => { setEditionPreview(false, user).catch(() => {}); }}
        style={{ fontFamily: LABEL, fontSize: 10, letterSpacing: '0.14em', background: 'transparent', border: 'none', color: '#a78bfa', cursor: 'pointer', textDecoration: 'underline' }}>
        TURN OFF
      </button>
    </div>
  );
}
