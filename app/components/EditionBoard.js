'use client';

// QUIZ-2 — THE BOARD OF A QUIZ EDITION (Winter 2026 onward). SeasonBoard's look; a different source.
//
// READS. ONE bounded read for the board: editions/{id}/board, the projection the edition job writes
// (app/lib/editionBoard.js): eligible readers only, at most BOARD_MAX_ROWS rows, no uid. The scores
// node stays private. A signed-in reader also reads their OWN score (editions/{id}/scores/{uid}),
// which is how they find themselves: on the board their row is the one with their points at their
// reachedAt; if no row is, their score shows beneath the board instead.
//
// DARK. Until the edition is on (QUIZ-2.2: dated AND its terms approved, editionLive), a reader
// sees nothing about it here: a plain "nothing here yet" and the way to the programme. QUIZ-2.1: a
// founder with the edition preview on (app/lib/editionPreview.js) sees the page as readers will once
// it is on, open, at its real dates (as if opened today while it has none), marked as a preview,
// with whatever the board node holds. With the preview off a founder sees what readers see.
//
// No join button and no prices anywhere on this page: the app links to it.
import { ref, get } from 'firebase/database';
import { db } from '../lib/firebaseCore';
import { useAuth } from '../lib/AuthContext';
import { isFounder } from '../lib/founders';
import { useEditionPreviewBoard, useEditionPreviewState } from '../lib/editionPreview';
import { editionLive, prizePool, ordinal, programStatusLabel, PROGRAM_DETAILS_HREF } from '../lib/leaderboards';
import { BOARD_PATH } from '../lib/editionBoard';
import { useContestPhase } from '../lib/useContestPhase';
import { scoreLine, TAKE_A_QUIZ } from '../lib/editionWords';
import { useReliableLoad } from '../lib/useReliable';
import { clientEditionBoard } from '../lib/editionSeam';
import { NOT_SPONSORS } from '../lib/editionTerms';
import Unavailable from './Unavailable';
import Navbar from './Navbar';

const DISPLAY = "'Cormorant Garamond', Georgia, serif";
const LABEL = "'Cinzel', 'Cormorant Garamond', Georgia, serif";
const GOLD = '#c9a84c';
const SOFT = 'rgba(245,240,232,0.6)';
const RANK_COLOUR = { 1: '#c9a84c', 2: '#c0c0c8', 3: '#c97c2f' };


const money = (amount, currency) => (currency === 'GBP' ? `£${amount}` : `${amount} ${currency}`);
const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export default function EditionBoard({ board: configBoard }) {
  // The config, or (emulator browser tests only, app/lib/editionSeam.js) the config with a test's dates.
  // QUIZ-2.1: or, for a founder with the edition preview on, the edition as if it opened today.
  const previewed = useEditionPreviewBoard(configBoard);
  const board = previewed ?? clientEditionBoard(configBoard);
  const { user, loading: authLoading } = useAuth() || {};
  const uid = user?.uid || null;
  const founder = isFounder(uid);
  const { known: previewKnown } = useEditionPreviewState(user);
  const { phase } = useContestPhase(board);
  const show = !!previewed || editionLive(board);

  const boardRead = useReliableLoad(async () => {
    if (!show) return null;
    const snap = await get(ref(db, BOARD_PATH(board.boardId)));
    return snap.exists() ? snap.val() : null;
  }, [show, board.boardId]);
  const mineRead = useReliableLoad(async () => {
    if (!show || !uid) return null;
    const snap = await get(ref(db, `editions/${board.boardId}/scores/${uid}`));
    return snap.exists() ? snap.val() : null;
  }, [show, uid, board.boardId]);

  if (authLoading || (founder && !previewKnown)) return <><Navbar /><div style={{ minHeight: '100vh', background: '#0a0a0a' }} /></>;
  if (!show) return <Dark />;

  const data = boardRead.data || null;
  const rows = Array.isArray(data?.rows) ? data.rows : Object.values(data?.rows || {});
  const mine = mineRead.data && Number(mineRead.data.points) > 0 ? mineRead.data : null;
  const myRow = mine ? rows.find((r) => r.points === mine.points && r.reachedAt === mine.reachedAt) : null;
  const status = programStatusLabel(phase);

  return (
    <>
      <Navbar />
      <div data-edition-board={board.boardId} style={{ minHeight: '100vh', background: '#0a0a0a', paddingTop: 68 }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '2.5rem 4% 6rem' }}>
          {previewed && (
            <div data-edition-preview style={{ margin: '0 0 1.5rem', padding: '0.7rem 1rem', borderRadius: 10, border: '1px dashed rgba(167,139,250,0.5)', fontFamily: DISPLAY, fontSize: '0.95rem', color: '#c4b5fd' }}>
              Founder preview. {board.edition} has no dates yet, so readers see nothing on this page.
            </div>
          )}
          <span style={{ fontFamily: LABEL, fontSize: '0.6rem', letterSpacing: '0.3em', textTransform: 'uppercase', color: GOLD, display: 'block', marginBottom: 8 }}>
            {board.kicker}
          </span>
          <h1 style={{ fontFamily: DISPLAY, fontSize: 'clamp(1.9rem, 6vw, 2.9rem)', fontWeight: 300, color: '#f5f0e8', lineHeight: 1.05, margin: '0 0 0.6rem' }}>
            {board.title}
          </h1>
          <p style={{ fontFamily: DISPLAY, fontSize: '1.02rem', color: 'rgba(245,240,232,0.55)', lineHeight: 1.6, margin: '0 0 1rem', maxWidth: 560 }}>
            {board.blurb}
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0.35rem 0.8rem', borderRadius: 999, border: '1px solid rgba(201,168,76,0.3)', background: 'rgba(201,168,76,0.06)', marginBottom: '1.75rem', flexWrap: 'wrap' }}>
            {status && <span data-edition-status style={{ fontFamily: LABEL, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: GOLD }}>{status}</span>}
            <span style={{ fontFamily: LABEL, fontSize: '0.66rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: GOLD }}>
              {board.windowLabel || 'Dates to be announced'}
            </span>
          </div>

          <section data-edition-prizes style={{ border: '1px solid rgba(201,168,76,0.2)', background: 'rgba(201,164,76,0.04)', borderRadius: 14, padding: '1.25rem 1.35rem', marginBottom: phase === 'open' ? '1rem' : '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: '1rem', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: LABEL, fontSize: '0.62rem', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(201,168,76,0.75)' }}>
                {board.prizes.length} prize places
              </span>
              <span style={{ fontFamily: DISPLAY, fontSize: '0.85rem', color: 'rgba(245,240,232,0.45)' }}>{money(prizePool(board), board.currency)} total</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${board.prizes.length}, minmax(0, 1fr))`, gap: '0.55rem' }}>
              {board.prizes.map((p) => (
                <div key={p.place} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '0.6rem 0.4rem', borderRadius: 10, border: '1px solid rgba(201,168,76,0.3)', background: 'rgba(201,168,76,0.07)' }}>
                  <span style={{ fontFamily: LABEL, fontSize: '0.56rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: RANK_COLOUR[p.place] || SOFT }}>{ordinal(p.place)}</span>
                  <span style={{ fontFamily: DISPLAY, fontSize: '1.2rem', color: GOLD, lineHeight: 1 }}>{money(p.amount, board.currency)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* WIN-3, ruling 91: the way in, for everyone, signed in or not, and only while it is open. */}
          {phase === 'open' && (
            <div data-edition-take style={{ marginBottom: '1.75rem' }}>
              <a href="/quizzes" className="eb-take">{TAKE_A_QUIZ}</a>
              <style>{`
                .eb-take { display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 1.75rem; border-radius: 10px; background: #6b2fad; color: #fff; text-decoration: none; font-family: ${DISPLAY}; font-size: 1.1rem; font-weight: 600; transition: background 0.2s, transform 0.2s; }
                .eb-take:active { transform: translateY(1px); }
                .eb-take:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 3px; }
                @media (hover: hover) and (pointer: fine) { .eb-take:hover { background: #7c3aed; } }
                @media (min-width: 600px) { .eb-take { display: inline-flex; } }
                @media (prefers-reduced-motion: reduce) { .eb-take { transition: none; } }
              `}</style>
            </div>
          )}

          <p style={{ fontFamily: DISPLAY, fontStyle: 'italic', fontSize: '0.92rem', color: 'rgba(245,240,232,0.42)', lineHeight: 1.6, margin: '0 0 2rem', paddingLeft: '0.85rem', borderLeft: '2px solid rgba(201,168,76,0.28)' }}>
            {data?.as === 'final'
              ? 'The edition has closed. These are the final standings of the members who could win.'
              : 'This board shows Gold and Platinum members on a monthly or annual plan, who can win. It refreshes every few minutes, and the close settles it.'}
          </p>

          {boardRead.phase === 'failed' ? (
            <Unavailable kind={boardRead.failure} onRetry={boardRead.retry} refreshing={boardRead.refreshing} subject="the board" />
          ) : boardRead.phase === 'loading' ? (
            <div data-edition-skeleton style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {Array.from({ length: 5 }).map((_, i) => <div key={i} style={{ height: 52, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }} />)}
            </div>
          ) : rows.length === 0 ? (
            <p data-edition-empty style={{ fontFamily: DISPLAY, fontSize: '1rem', color: SOFT, textAlign: 'center', padding: '2rem 0' }}>
              {phase !== 'pre' ? 'No scores yet.' : 'The board opens with the edition.'}
            </p>
          ) : (
            <ol data-edition-rows style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {rows.map((r) => {
                const me = myRow === r;
                const prize = board.prizes.find((p) => p.place === r.rank);
                return (
                  <li key={r.rank} data-edition-row={r.rank} data-me={me ? '' : undefined} style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', padding: '0.7rem 0.9rem', borderRadius: 10, border: `1px solid ${me ? 'rgba(167,139,250,0.55)' : prize ? 'rgba(201,168,76,0.25)' : 'rgba(255,255,255,0.07)'}`, background: me ? 'rgba(107,47,173,0.14)' : prize ? 'rgba(201,168,76,0.05)' : 'rgba(255,255,255,0.02)' }}>
                    <span style={{ fontFamily: LABEL, fontSize: '0.8rem', width: 34, flexShrink: 0, color: RANK_COLOUR[r.rank] || SOFT }}>{ordinal(r.rank)}</span>
                    <span style={{ fontFamily: DISPLAY, fontSize: '1.05rem', color: '#f5f0e8', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                      {r.name || 'A member'}{me && <span style={{ color: '#c4b5fd', fontSize: '0.85rem' }}> · you</span>}
                    </span>
                    <span style={{ fontFamily: DISPLAY, fontSize: '1.05rem', color: GOLD, flexShrink: 0 }}>{r.points}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {boardRead.phase === 'ready' && data?.updatedAt && (
            <p data-edition-updated style={{ fontFamily: DISPLAY, fontSize: '0.8rem', color: 'rgba(255,255,255,0.3)', margin: '1rem 0 0' }}>
              {data.as === 'final' ? 'Settled' : 'Updated'} {when(data.updatedAt)}, London.
            </p>
          )}

          {uid && mine && !myRow && (
            <div data-edition-mine style={{ marginTop: '1.5rem', padding: '0.9rem 1rem', borderRadius: 10, border: '1px solid rgba(167,139,250,0.35)', background: 'rgba(107,47,173,0.08)' }}>
              <p style={{ fontFamily: DISPLAY, fontSize: '1rem', color: '#f5f0e8', margin: 0 }}>
                {scoreLine(board.edition).before}<strong style={{ color: GOLD, fontWeight: 600 }}>{mine.points}</strong>{scoreLine(board.edition).after}
              </p>
              <p style={{ fontFamily: DISPLAY, fontSize: '0.9rem', color: SOFT, margin: '0.35rem 0 0', lineHeight: 1.55 }}>
                The board above shows the members who can win.
              </p>
            </div>
          )}

          <div style={{ marginTop: '2.5rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            {(board.termsApproved || previewed) && (
              <a href={board.termsHref} style={{ fontFamily: DISPLAY, fontSize: '0.95rem', color: '#a78bfa', textDecoration: 'underline' }}>
                The terms{board.termsApproved ? '' : ' (draft, founders only)'}
              </a>
            )}
            {NOT_SPONSORS.map((line) => (
              <p key={line} data-not-sponsor style={{ fontFamily: DISPLAY, fontSize: '0.85rem', color: 'rgba(245,240,232,0.42)', margin: '0.6rem 0 0', lineHeight: 1.55 }}>{line}</p>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** What a reader sees before the dates are set: nothing about the edition. */
function Dark() {
  return (
    <>
      <Navbar />
      <div data-edition-dark style={{ minHeight: '100vh', background: '#0a0a0a', paddingTop: 68 }}>
        <div style={{ maxWidth: 560, margin: '0 auto', padding: '5rem 6%', textAlign: 'center' }}>
          <p style={{ fontFamily: DISPLAY, fontSize: '1.2rem', color: '#f5f0e8', margin: '0 0 1rem' }}>Nothing here yet.</p>
          <a href={PROGRAM_DETAILS_HREF} style={{ fontFamily: DISPLAY, fontSize: '0.95rem', color: '#a78bfa', textDecoration: 'underline' }}>The Seasonal Reading Program</a>
        </div>
      </div>
    </>
  );
}
