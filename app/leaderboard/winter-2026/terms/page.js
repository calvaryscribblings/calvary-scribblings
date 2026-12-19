'use client';

// The Winter 2026 Edition — terms (QUIZ-2). Approved 19 Dec 2026 (WIN-1), so it renders at once and is in
// the static HTML (ruling 38). Before that it was a DRAFT: while
// WINTER_2026.termsApproved is false only founders see this page, and readers get the same plain
// "nothing here yet" as the board. QUIZ-2.1: a founder sees it with the edition preview on
// (app/lib/editionPreview.js), dated as if the edition had opened today; with it off, what readers see. Adapted from the Summer 2026 terms; the dates, the prizes and the
// eligibility rule are read from the config, never typed here.
//
// No join buttons and no prices on this page: the app links to it.

import Navbar from '../../../components/Navbar';
import { useAuth } from '../../../lib/AuthContext';
import { isFounder } from '../../../lib/founders';
import { useEditionPreviewBoard, useEditionPreviewState } from '../../../lib/editionPreview';
import { WINTER_2026, PROGRAM_DETAILS_HREF } from '../../../lib/leaderboards';
import { winterTerms, NOT_SPONSORS, CONTACT_EMAIL } from '../../../lib/editionTerms';

const DISPLAY = "'Cormorant Garamond', Georgia, serif";
const LABEL   = "'Cinzel', 'Cormorant Garamond', Georgia, serif";

const para = {
  fontFamily: DISPLAY,
  fontSize: '1.05rem',
  lineHeight: 1.75,
  color: 'rgba(245,240,232,0.72)',
  margin: '0 0 1.5rem',
};

export default function WinterEditionTermsPage() {
  const previewed = useEditionPreviewBoard(WINTER_2026);
  const board = previewed ?? WINTER_2026;
  const { user, loading } = useAuth() || {};
  const founder = isFounder(user?.uid);
  const { known: previewKnown } = useEditionPreviewState(user);

  // GIFT-5c (ruling 38, 19 Dec 2026): approved terms render at once, with no wait for sign-in, so they are
  // in the static HTML. The founder preview applies only while an edition is unapproved.
  const approved = WINTER_2026.termsApproved === true;
  if (!approved && (loading || (founder && !previewKnown))) return <><Navbar /><div style={{ minHeight: '100vh', background: '#0a0a0a' }} /></>;
  if (!board.termsApproved && !previewed) {
    return (
      <>
        <Navbar />
        <div data-terms-dark style={{ minHeight: '100vh', background: '#0a0a0a', paddingTop: 68 }}>
          <div style={{ maxWidth: 560, margin: '0 auto', padding: '5rem 6%', textAlign: 'center' }}>
            <p style={{ fontFamily: DISPLAY, fontSize: '1.2rem', color: '#f5f0e8', margin: '0 0 1rem' }}>Nothing here yet.</p>
            <a href={PROGRAM_DETAILS_HREF} style={{ fontFamily: DISPLAY, fontSize: '0.95rem', color: '#a78bfa', textDecoration: 'underline' }}>The Seasonal Reading Program</a>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div data-edition-terms={board.boardId} style={{ minHeight: '100vh', background: '#0a0a0a', paddingTop: 68 }}>
        <div style={{ maxWidth: 660, margin: '0 auto', padding: '2.5rem 6% 5rem' }}>
          {!board.termsApproved && (
            <div data-terms-draft style={{ margin: '0 0 1.5rem', padding: '0.7rem 1rem', borderRadius: 10, border: '1px dashed rgba(167,139,250,0.5)', fontFamily: DISPLAY, fontSize: '0.95rem', color: '#c4b5fd' }}>
              Draft, for founders only, until Ikenna has read it.
            </div>
          )}
          <a href={`/leaderboard/${board.boardId}`} style={{ fontFamily: LABEL, fontSize: '0.6rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(167,139,250,0.7)', textDecoration: 'none', display: 'inline-block', marginBottom: '1.5rem' }}>
            ← Back to the board
          </a>
          <h1 style={{ fontFamily: DISPLAY, fontSize: 'clamp(1.6rem, 5.5vw, 2.4rem)', fontWeight: 300, color: '#f5f0e8', lineHeight: 1.15, margin: '0 0 2rem', letterSpacing: '0.01em' }}>
            The Seasonal Reading Program — {board.edition} Terms
          </h1>
          {winterTerms(board).map((t) => <p key={t.slice(0, 24)} style={para}>{t}</p>)}
          <p style={para}>
            Questions to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: '#a78bfa', textDecoration: 'underline' }}>{CONTACT_EMAIL}</a>.
          </p>
          {NOT_SPONSORS.map((line) => <p key={line} data-not-sponsor style={{ ...para, fontSize: '0.95rem', margin: '0 0 0.6rem' }}>{line}</p>)}
          <p style={{ fontFamily: DISPLAY, fontSize: '0.95rem', color: 'rgba(245,240,232,0.4)', margin: '2rem 0 0', paddingTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            &mdash; Calvary Media UK Ltd.
          </p>
        </div>
      </div>
    </>
  );
}
