'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import FaultBoundary from './FaultBoundary';
import { checkAndAwardBadges } from '../lib/badgeEngine';
import QuizGuidelinesModal from './QuizGuidelinesModal';
import QuizHardball from './QuizHardball';
import QuizMain from './QuizMain';
import QuizResultAnimation from './QuizResultAnimation';
import { useOpenQuizEdition } from '../lib/useContestPhase';
import { readCounts } from '../lib/quizAttempt';
import { light } from '../lib/island/lamps.mjs';
import { LABEL_INK, SENTENCE_INK, GOLD } from '../lib/quizInk';
import { LockIcon } from './seriesNotes/Parts';
import { seasonOf, editionHref, countsLine, scoreLineFor, LOCKED_QUIZ_LINE } from '../lib/editionWords';

const FB = {
  apiKey: 'AIzaSyATmmrzAg9b-Nd2I6rGxlE2pylsHeqN2qY',
  authDomain: 'calvary-scribblings.firebaseapp.com',
  databaseURL: 'https://calvary-scribblings-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'calvary-scribblings',
  storageBucket: 'calvary-scribblings.firebasestorage.app',
  messagingSenderId: '1052137412283',
  appId: '1:1052137412283:web:509400c5a2bcc1ca63fb9e',
};

async function getApp() {
  const { initializeApp, getApps } = await import('firebase/app');
  return getApps().length ? getApps()[0] : initializeApp(FB);
}
async function getDB() {
  const { getDatabase } = await import('firebase/database');
  return getDatabase(await getApp());
}

function timeAgo(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function slugToTitle(slug) {
  return slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function formatCount(n) {
  return n.toLocaleString('en-GB');
}

// WIN-4, ruling 93: every word on the card is at least 4.5:1 against it, in every state (the inks are
// app/lib/quizInk.js). The house star and the padlock stand where emoji stood (95).
const Star = ({ size }) => <span aria-hidden="true" style={{ fontSize: size, lineHeight: 1, color: GOLD }}>✦</span>;
/** "16 January" never splits across two lines: its space doesn't break. */
const wholeDate = (words) => words.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');

const TIER_CONFIG = {
  platinum: { label: 'Platinum', color: '#c8daea', bg: 'rgba(200,218,234,0.1)', border: 'rgba(200,218,234,0.3)' },
  gold:     { label: 'Gold',     color: '#c9a44c', bg: 'rgba(201,164,76,0.1)',  border: 'rgba(201,164,76,0.3)' },
  silver:   { label: 'Silver',   color: '#c0c0c8', bg: 'rgba(192,192,200,0.1)', border: 'rgba(192,192,200,0.3)' },
  bronze:   { label: 'Bronze',   color: '#c97c2f', bg: 'rgba(201,124,47,0.1)',  border: 'rgba(201,124,47,0.3)' },
};

// ── QUIZ-1: the quiz endpoint ─────────────────────────────────────────────────

/** POST /api/quiz as the signed-in reader. Resolves { ok, status, data }; throws on a network error. */
async function quizCall(user, body) {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** The questions with the review's answers put back in, for QuizReview. */
function withReview(quizData, review) {
  const q = { ...quizData };
  if (review.hardballPassed === false) q.hardball = { ...(quizData.hardball || {}), keywords: review.hardball?.keywords || [] };
  else q.mcqs = (quizData.mcqs || []).map((m, i) => ({ ...m, correctAnswer: review.mcqs?.[i]?.correct ?? null }));
  return q;
}

// ── Post-submission review ────────────────────────────────────────────────────

function QuizReview({ submission, quizData }) {
  if (!submission || !quizData) return null;

  if (submission.hardballPassed === false) {
    const { hardball } = quizData;
    if (!hardball) return null;
    return (
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '0 2rem 3rem' }}>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '2rem' }}>
          <div style={{
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '1.05rem',
            color: SENTENCE_INK,
            marginBottom: '1.25rem',
            letterSpacing: '0.01em',
          }}>
            What the story was looking for
          </div>
          <p style={{
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '0.95rem',
            fontStyle: 'italic',
            color: SENTENCE_INK,
            lineHeight: 1.7,
            margin: '0 0 1rem',
          }}>
            {hardball.question}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {(hardball.keywords || []).map((kw, i) => (
              <span key={i} style={{
                fontFamily: 'Cormorant Garamond, Georgia, serif',
                fontSize: '0.78rem',
                fontWeight: 500,
                color: '#9b6dff',
                border: '1px solid rgba(107,47,173,0.3)',
                borderRadius: 20,
                padding: '0.2em 0.75em',
              }}>
                {kw}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (submission.hardballPassed !== true || !submission.mcqAnswers) return null;

  const { mcqs = [], essays = [] } = quizData;
  const rawAnswers = submission.mcqAnswers;
  const wrongMCQs = mcqs.reduce((acc, q, i) => {
    const chosen = Array.isArray(rawAnswers) ? rawAnswers[i] : rawAnswers[String(i)];
    if (chosen !== q.correctAnswer) {
      acc.push({
        question: q.question,
        userAnswer: (q.options || [])[chosen] ?? '—',
        correctAnswer: (q.options || [])[q.correctAnswer] ?? '—',
      });
    }
    return acc;
  }, []);

  if (wrongMCQs.length === 0) return null;

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', padding: '0 2rem 3rem' }}>
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '2rem' }}>
        {wrongMCQs.length > 0 && (
          <>
            <div style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1.05rem',
              color: SENTENCE_INK,
              marginBottom: '1.5rem',
              letterSpacing: '0.01em',
            }}>
              Where you slipped
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {wrongMCQs.map((item, i) => (
                <div key={i}>
                  <p style={{
                    fontFamily: 'Cormorant Garamond, Georgia, serif',
                    fontSize: '0.95rem',
                    fontStyle: 'italic',
                    color: SENTENCE_INK,
                    lineHeight: 1.65,
                    margin: '0 0 0.5rem',
                  }}>
                    {item.question}
                  </p>
                  <div style={{
                    fontFamily: 'Cormorant Garamond, Georgia, serif',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    color: LABEL_INK,
                    lineHeight: 1.6,
                  }}>
                    You answered:{' '}
                    <span style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.9rem' }}>
                      {item.userAnswer}
                    </span>
                  </div>
                  <div style={{
                    fontFamily: 'Cormorant Garamond, Georgia, serif',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    color: '#9b6dff',
                    lineHeight: 1.6,
                    marginTop: '0.2rem',
                  }}>
                    The story said:{' '}
                    <span style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.9rem', color: '#9b6dff' }}>
                      {item.correctAnswer}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Card surface for each quiz state ─────────────────────────────────────────

function SocialProofLine({ text, margin = '0 0 1.25rem' }) {
  if (!text) return null;
  return (
    <p style={{
      fontFamily: 'Cormorant Garamond, Georgia, serif',
      fontSize: '0.8rem',
      fontWeight: 500,
      color: LABEL_INK,
      margin,
      lineHeight: 1.5,
    }}>
      {text}
    </p>
  );
}

// WIN-3, ruling 88: while an edition is open, a quiz this reader can still take says it counts, and one whose
// edition attempt is used says their score. Both link to the edition's board. Words: app/lib/editionWords.js.
const NOTE = { fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '1rem', color: SENTENCE_INK, lineHeight: 1.55 };
const NOTE_LINK = { color: '#c9a84c', textDecoration: 'underline', textDecorationThickness: 1, textUnderlineOffset: 3 };
function EditionNote({ counts, score, style }) {
  if (counts) {
    const w = countsLine(counts);
    return <p data-edition-counts style={{ ...NOTE, ...style }}>{w.before}<a href={editionHref(counts.id)} style={NOTE_LINK}>{w.link}</a>{wholeDate(w.after)}</p>;
  }
  if (score) {
    const w = scoreLineFor(score.id);
    return <p data-edition-score style={{ ...NOTE, ...style }}><a href={editionHref(score.id)} style={{ ...NOTE_LINK, color: 'inherit', textDecorationColor: 'rgba(201,168,76,0.7)' }}>{w.before}{score.points}{w.after}</a></p>;
  }
  return null;
}

function CardSurface({ quizState, submission, onSignIn, onBeginQuiz, socialProof, mode = 'story', readPercent = 0, counts = null, editionAttempt = null, onBeginEdition, editionCounts = null, editionScore = null }) {
  const note = (style) => <EditionNote counts={editionCounts} score={editionScore} style={style} />;
  const isReader = mode === 'reader';
  const topReward = isReader ? 100 : 50;
  // The app found it (QUIZ-2 item 9): the ready line said 10 questions + 2 essays for every quiz. It
  // counts the quiz's own questions now; the old numbers stand only until the quiz has loaded.
  const mcqCount = counts?.mcqs ?? (isReader ? 15 : 10);
  const essayCount = counts?.essays ?? (isReader ? 3 : 1);
  const headerLine = (
    <div className="qz-head" style={{
      display: 'flex',
      alignItems: 'center',
      gap: '0.6rem',
      marginBottom: '0.6rem',
    }}>
      {/* On a phone "Test your reading" has its own line; the title and its pill go under it. */}
      <style>{`@media (max-width: 599px) { .qz-head { flex-wrap: wrap; row-gap: 2px !important; } .qz-head::before { content: ''; flex: 0 0 100%; order: 1; } .qz-head > .qz-title, .qz-head > .qz-pill { order: 2; } }`}</style>
      <Star size="1.1rem" />
      <span style={{
        fontFamily: 'Cormorant Garamond, Georgia, serif',
        fontSize: '0.75rem',
        fontWeight: 600,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color: LABEL_INK,
      }}>
        Test your reading
      </span>
      <span className="qz-title" style={{
        fontFamily: 'Cormorant Garamond, Georgia, serif',
        fontSize: '1.05rem',
        color: '#f5f0e8',
        fontWeight: 400,
      }}>
        Take the Quiz
      </span>
      <span className="qz-pill" style={{
        fontFamily: 'Cormorant Garamond, Georgia, serif',
        fontSize: '0.65rem',
        fontWeight: 500,
        color: '#c9a44c',
        border: '1px solid rgba(201,164,76,0.35)',
        borderRadius: 20,
        padding: '0.15em 0.6em',
        whiteSpace: 'nowrap',
      }}>
        {/* Ikenna's ruling 17 (pending, built as written): on a quiz taken before the edition, the
            attempt scores edition points only. */}
        {editionAttempt ? 'Edition points only' : `Up to ${topReward} Scribbles`}
      </span>
    </div>
  );

  // State A — not signed in
  if (quizState === 'A') {
    return (
      <div style={{
        border: '1px solid rgba(107,47,173,0.3)',
        borderRadius: 14,
        padding: '1.5rem',
        background: 'rgba(107,47,173,0.06)',
      }}>
        {headerLine}
        <p style={{
          fontFamily: 'Cormorant Garamond, Georgia, serif',
          fontSize: '1rem',
          color: SENTENCE_INK,
          margin: '0 0 1.25rem',
          lineHeight: 1.65,
        }}>
          Sign in to take the quiz and start earning Scribbles.
        </p>
        {note({ margin: '0 0 1.25rem' })}
        <SocialProofLine text={socialProof} />
        <button
          onClick={onSignIn}
          style={{
            background: '#6b2fad',
            border: 'none',
            borderRadius: 8,
            padding: '0.65rem 1.5rem',
            color: '#fff',
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '0.8rem',
            fontWeight: 600,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            transition: 'background 0.2s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = '#7c3aed'}
          onMouseLeave={e => e.currentTarget.style.background = '#6b2fad'}
        >
          Sign in to take quiz
        </button>
      </div>
    );
  }

  // State B — signed in, hasn't read. State L (WIN-3, ruling 87) — the story is locked to this reader,
  // signed in or out: the same look, no button. The gate above it says how to open the story.
  if (quizState === 'B' || quizState === 'L') {
    return (
      <div data-quiz-state={quizState} style={{
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 14,
        padding: '1.5rem',
        background: 'rgba(255,255,255,0.02)',
      }}>
        {headerLine}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span data-quiz-lock style={{ display: 'flex', flexShrink: 0 }}><LockIcon size={16} color={GOLD} /></span>
          <p style={{
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '1rem',
            color: SENTENCE_INK,
            margin: 0,
            lineHeight: 1.65,
          }}>
            {quizState === 'L' ? LOCKED_QUIZ_LINE : isReader
              ? `Keep reading — ${Math.min(99, Math.floor(readPercent))}% complete. Reach the end to unlock the quiz.`
              : 'Read the story first to unlock the quiz.'}
          </p>
        </div>
        {quizState === 'B' && note({ margin: '0.75rem 0 0' })}
        <SocialProofLine text={socialProof} margin="0.75rem 0 0" />
      </div>
    );
  }

  // State C — ready to begin
  if (quizState === 'C') {
    return (
      <div style={{
        border: '1px solid rgba(107,47,173,0.35)',
        borderRadius: 14,
        padding: '1.5rem',
        background: 'rgba(107,47,173,0.07)',
      }}>
        {headerLine}
        <p style={{
          fontFamily: 'Cormorant Garamond, Georgia, serif',
          fontSize: '1rem',
          color: SENTENCE_INK,
          margin: '0 0 1.25rem',
          lineHeight: 1.65,
        }}>
          {mcqCount} {mcqCount === 1 ? 'question' : 'questions'} + {essayCount} {essayCount === 1 ? 'essay' : 'essays'}. One attempt. Test your close reading.
        </p>
        {note({ margin: '0 0 1.25rem' })}
        <SocialProofLine text={socialProof} />
        <button
          onClick={onBeginQuiz}
          style={{
            background: '#6b2fad',
            border: 'none',
            borderRadius: 8,
            padding: '0.65rem 1.5rem',
            color: '#fff',
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '0.8rem',
            fontWeight: 600,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            transition: 'background 0.2s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = '#7c3aed'}
          onMouseLeave={e => e.currentTarget.style.background = '#6b2fad'}
        >
          Begin Quiz
        </button>
      </div>
    );
  }

  // State D — already submitted
  if (quizState === 'D' && submission) {
    const tierCfg = submission.tier ? TIER_CONFIG[submission.tier] : null;
    const pct = typeof submission.totalPercent === 'number'
      ? submission.totalPercent.toFixed(1)
      : null;
    const passed = submission.hardballPassed;

    return (
      <div data-quiz-state="D" style={{
        border: `1px solid ${tierCfg ? tierCfg.border : 'rgba(255,255,255,0.08)'}`,
        borderRadius: 14,
        padding: '1.5rem',
        background: tierCfg ? tierCfg.bg : 'rgba(255,255,255,0.02)',
      }}>
        {editionAttempt && headerLine}
        {tierCfg ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{
                fontFamily: 'Cinzel, Georgia, serif',
                fontSize: '1.1rem',
                color: tierCfg.color,
                letterSpacing: '0.06em',
              }}>
                {tierCfg.label}
              </span>
              <span style={{
                fontFamily: 'Cormorant Garamond, Georgia, serif',
                fontSize: '0.65rem',
                fontWeight: 500,
                color: LABEL_INK,
                border: `1px solid ${tierCfg.border}`,
                borderRadius: 20,
                padding: '0.15em 0.65em',
              }}>
                Tier
              </span>
            </div>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1rem',
              color: SENTENCE_INK,
              margin: '0 0 0.4rem',
              lineHeight: 1.55,
            }}>
              {pct !== null && `You scored ${pct}% — `}
              <strong style={{ color: tierCfg.color }}>{tierCfg.label} tier</strong>
              {submission.pointsAwarded > 0 && ` — earned ${submission.pointsAwarded} Scribbles`}
            </p>
          </>
        ) : passed === false ? (
          <>
            <div style={{ marginBottom: '0.6rem' }}>
              <span style={{
                fontFamily: 'Cinzel, Georgia, serif',
                fontSize: '1rem',
                fontWeight: 400,
                letterSpacing: '0.06em',
                color: SENTENCE_INK,
              }}>
                Quiz Closed
              </span>
            </div>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1rem',
              color: SENTENCE_INK,
              margin: '0 0 0.85rem',
              lineHeight: 1.65,
            }}>
              The close-reading gate at the start of this quiz wasn’t quite right — twice. The quiz closes after that, by design.
            </p>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1rem',
              color: SENTENCE_INK,
              margin: '0 0 0.85rem',
              lineHeight: 1.65,
            }}>
              No Scribbles awarded this round, but your read still counts. Responses below are open.
            </p>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1rem',
              color: SENTENCE_INK,
              margin: 0,
              lineHeight: 1.65,
            }}>
              Want another shot? Re-read carefully. If you spot something that should have been accepted, message the editors and they can reset it.
            </p>
          </>
        ) : (
          <>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1rem',
              color: SENTENCE_INK,
              margin: '0 0 0.4rem',
              lineHeight: 1.65,
            }}>
              {pct !== null && `You scored ${pct}% — `}
              no tier earned.
            </p>
            <p style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '0.9rem',
              fontStyle: 'italic',
              color: SENTENCE_INK,
              margin: 0,
              lineHeight: 1.55,
            }}>
              Quizzes have a single attempt. Your reading still earns you the comments below.
            </p>
          </>
        )}
        {submission.submittedAt && (
          <div style={{
            fontFamily: 'Cormorant Garamond, Georgia, serif',
            fontSize: '0.65rem',
            fontWeight: 500,
            color: LABEL_INK,
            marginTop: '0.6rem',
          }}>
            Submitted {timeAgo(submission.submittedAt)}
          </div>
        )}
        {!editionAttempt && editionScore && note({ margin: '1.1rem 0 0', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.08)' })}
        {/* Ikenna's ruling 16 (pending, built as written): the old result stays; under it, the
            edition attempt and the way in. */}
        {editionAttempt && (
          <div data-edition-attempt style={{ marginTop: '1.1rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <p style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '1rem', color: SENTENCE_INK, margin: '0 0 0.35rem', lineHeight: 1.55 }}>
              Your {seasonOf(editionAttempt)} edition attempt is open.
            </p>
            {note({ margin: '0 0 0.85rem' })}
            <button
              onClick={onBeginEdition}
              style={{
                background: '#6b2fad', border: 'none', borderRadius: 8, padding: '0.65rem 1.5rem', color: '#fff',
                fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.8rem', fontWeight: 600,
                letterSpacing: '0.12em', textTransform: 'uppercase', cursor: 'pointer', transition: 'background 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#7c3aed'}
              onMouseLeave={e => e.currentTarget.style.background = '#6b2fad'}
            >
              Take it for the edition
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}

// ── The card's fixed overlays live in <body> ──────────────────────────────────
// QUIZ-1 GO (29 Nov 2026): the story page's content wrapper (.story-fade-in) runs a fill-forwards
// opacity animation, and an animation in effect on opacity makes its element a stacking context. Every
// fixed overlay rendered inside it competed at that wrapper's level (0), so the story bar (z 999, a
// child of <body>) painted over the guidelines (9000), the result animation (9500) and the badge
// toast (9999): the bar covered the result's Skip at 390, 430 and 1024, on dafb47f1 and since.
// Rendered into <body>, they compete in the root stacking context at their own z, as the sign-in box
// does against the site bar (docs/BAR-1-BAR-ON-THE-GLASS.md §3a). Overlays only open on a tap, so
// <body> always exists by then.
const toBody = (node) => (typeof document !== 'undefined' ? createPortal(node, document.body) : node);

// ── Badge toast ───────────────────────────────────────────────────────────────

function BadgeToast({ badge, onDismiss }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 5000);
    return () => clearTimeout(t);
  }, [badge.id]);
  return (
    <div data-quiz-overlay="badge" style={{
      position: 'fixed', bottom: '1.5rem', left: '50%', transform: 'translateX(-50%)',
      background: '#111', border: '1px solid rgba(167,139,250,0.35)', borderRadius: 12,
      padding: '0.75rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem',
      zIndex: 9999, boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
      animation: 'badge-slide-up 0.3s cubic-bezier(0.34,1.56,0.64,1)', minWidth: 260, maxWidth: 320,
    }}>
      <span style={{ fontSize: '1.4rem', flexShrink: 0 }}>{badge.icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '0.58rem', fontFamily: 'Cormorant Garamond, Georgia, serif', fontWeight: 600,
          letterSpacing: '0.12em', textTransform: 'uppercase', color: '#a78bfa', marginBottom: '0.2rem' }}>
          Badge Earned
        </div>
        <div style={{ fontSize: '0.88rem', fontFamily: 'Cormorant Garamond, Georgia, serif', color: '#f5f0e8' }}>{badge.name}</div>
        <div style={{ fontSize: '0.75rem', fontFamily: 'Cormorant Garamond, Georgia, serif', fontWeight: 500, color: LABEL_INK, marginTop: '0.15rem' }}>{badge.description}</div>
      </div>
      <button onClick={onDismiss} style={{ background: 'none', border: 'none', cursor: 'pointer',
        color: LABEL_INK, fontSize: '1.1rem', padding: 0, lineHeight: 1, flexShrink: 0 }}>×</button>
    </div>
  );
}

// How long the card waits for the reader's standing before it draws without it.
const STANDING_WAIT_MS = 6000;

// ── Main QuizCard component ───────────────────────────────────────────────────

// (A signed-in reader never sees the signed-out card first: the database SDK reads nothing, the quiz
// included, until the sign-in has settled. tests/quiz/no-quiz.spec.mjs, "slow to answer, the sign-in".)
// WIN-3: `story` is the story's record, and `access` what this reader may open of it now ('full', 'preview' or
// 'reader'), or null while the page's gate has yet to answer FOR THIS READER: until it has, there is no card,
// so Begin Quiz never shows and then goes.
function Card({ slug, user, story, access, onSignIn, mode: expectedMode = null, readPercent = 0 }) {
  const [quizData, setQuizData] = useState(null);
  const [quizLoaded, setQuizLoaded] = useState(false);
  const [submission, setSubmission] = useState(null);
  const [readAt, setReadAt] = useState(null);                 // the ledger's entry: when they read it, or null
  const [readOnArrival, setReadOnArrival] = useState(false);   // was it there when the page opened?
  // QUIZ-3: WHOSE read and submission have answered (a uid), not just that some have: the signed-out
  // answer must not stand for a reader who has just signed in, even for one frame.
  const [readLoadedFor, setReadLoadedFor] = useState(null);
  const [submissionLoadedFor, setSubmissionLoadedFor] = useState(null);
  const hasReadLoaded = !!user && readLoadedFor === user.uid;
  const submissionLoaded = !!user && submissionLoadedFor === user.uid;
  const [view, setView] = useState('card'); // 'card'|'guidelines'|'hardball'|'main'|'animation'
  const [animResult, setAnimResult] = useState(null);
  const [attemptCount, setAttemptCount] = useState(null);
  const [hardballAttemptIndex, setHardballAttemptIndex] = useState(null);
  const hardballEvalRef = useRef(null);
  const badgeCheckRef = useRef(null);
  const [pendingResult, setPendingResult] = useState(null);
  const [badgeToastQueue, setBadgeToastQueue] = useState([]);
  const [saveError, setSaveError] = useState(null);

  // Load quiz data once
  useEffect(() => {
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, `cms_quizzes/${slug}`));
        if (snap.exists()) {
          const data = snap.val();
          const quizMode = data.mode || 'story';
          // If a mode is expected (host page is reader/story specific), only render matching quizzes.
          if (expectedMode && quizMode !== expectedMode) {
            // intentionally don't set quizData — this card is silent on mismatch
          } else if (data.approvedAt) {
            setQuizData(data);
          }
        }
      } catch (e) {}
      setQuizLoaded(true);
    })();
  }, [slug, expectedMode]);

  // Read attempt count once on mount
  useEffect(() => {
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, `cms_stories/${slug}/quizMeta/attemptCount`));
        if (snap.exists()) setAttemptCount(snap.val());
      } catch (e) {
        console.warn('QuizCard: failed to load attempt count', e);
      }
    })();
  }, [slug]);

  const quizMode = quizData?.mode || 'story';
  const isReaderMode = quizMode === 'reader';

  // Subscribe to user-specific Firebase paths reactively.
  // QUIZ-1: THE GATE IS THE READ LEDGER, storyReads/{slug}/{uid}, for every quiz: the entry /api/hit
  // claims once the reader has really started the story (12 s or 25% on the story page, the first
  // page turn in the reader). /api/quiz refuses anyone without it, so the card asks the same question.
  // (The reading room's old users/{uid}/readerProgress check is gone.)
  useEffect(() => {
    if (!user) {
      setReadAt(null);
      setReadOnArrival(false);
      setSubmission(null);
      setReadLoadedFor(null);
      setSubmissionLoadedFor(null);
      return;
    }
    setReadLoadedFor(null);
    setSubmissionLoadedFor(null);
    let unsubRead, unsubSub, first = true;
    (async () => {
      try {
        const db = await getDB();
        const { ref, onValue } = await import('firebase/database');
        unsubRead = onValue(ref(db, `storyReads/${slug}/${user.uid}`), snap => {
          setReadAt(snap.exists() ? snap.val() : null);
          if (first) { first = false; setReadOnArrival(snap.exists()); }
          setReadLoadedFor(user.uid);
        }, () => setReadLoadedFor(user.uid));
        unsubSub = onValue(ref(db, `quiz_submissions/${user.uid}/${slug}`), snap => {
          setSubmission(snap.exists() ? snap.val() : null);
          setSubmissionLoadedFor(user.uid);
        });
      } catch (e) {}
    })();
    return () => {
      if (unsubRead) unsubRead();
      if (unsubSub) unsubSub();
    };
  }, [user?.uid, slug]);

  // QUIZ-1: the review's correct answers come from /api/quiz, for the reader's own finished attempt.
  const [review, setReview] = useState(null);
  // QUIZ-2: while the reader still holds an edition attempt at this quiz the endpoint withholds the
  // answers (409 edition_pending), and the card says why instead of showing nothing.
  const [reviewPending, setReviewPending] = useState(false);
  // Bumped when an attempt finishes, so the review and the edition status are asked again (an
  // edition-only attempt leaves the all-time submission, and so submittedAt, unchanged).
  const [attemptsDone, setAttemptsDone] = useState(0);
  const submittedAt = submission?.submittedAt ?? null;
  useEffect(() => {
    let live = true;
    if (user && submittedAt) {
      quizCall(user, { action: 'review', slug }).then(({ ok, data }) => {
        if (!live) return;
        setReview(ok ? data : null);
        setReviewPending(!ok && data?.code === 'edition_pending');
      }).catch(() => {});
    }
    return () => { live = false; };
  }, [user, slug, submittedAt, attemptsDone]);

  // QUIZ-2: an edition attempt at a quiz this reader took before. Asked only while an edition is open.
  const openEditionNow = useOpenQuizEdition();
  const openId = openEditionNow?.id ?? null;
  // QUIZ-2.1: a founder's preview of an edition with no dates (app/lib/editionPreview.js). The server
  // knows nothing of it, so nothing is asked: the card draws the edition attempt as a reader holding
  // one will see it, and TAKE IT FOR THE EDITION sends nothing (no edition attempt is possible
  // before the real opening).
  const previewing = !!openEditionNow?.preview;

  // WIN-3, ruling 87: locked to this reader, and no read of theirs that counts.
  const counted = readCounts({ story, readAt, access });
  const locked = access === 'preview' && !counted;
  // WHERE THE READER STANDS, from the endpoint (`status`), asked only when the answer can change the card:
  // while an edition is open; or on a locked quiz they had read before, which they may have begun (an attempt
  // under way can always be finished). Between editions, on an open story, nothing is asked.
  const askEdition = !!openId && !previewing && (!locked || !!submission || readOnArrival);
  const asks = !!user && !!quizData && hasReadLoaded && submissionLoaded && !!access && (askEdition || (locked && readOnArrival && !submission));
  const standingKey = asks ? [user.uid, slug, submittedAt, attemptsDone, openId, locked].join('|') : null;
  const [standing, setStanding] = useState(null);   // { key, data }; data null: no answer, so no line
  useEffect(() => {
    if (!standingKey) return undefined;
    let live = true;
    const settle = (data) => { if (live) { live = false; setStanding({ key: standingKey, data }); } };
    const t = setTimeout(() => settle(null), STANDING_WAIT_MS);
    quizCall(user, { action: 'status', slug }).then(({ ok, data }) => settle(ok ? data : null), () => settle(null));
    return () => { live = false; clearTimeout(t); };
  }, [user, slug, standingKey]);
  const stands = standing && standing.key === standingKey ? standing.data : null;
  const canTake = !locked || stands?.read === true;
  // A quiz first taken after the preview's opening (today) would have scored for the edition already,
  // so, as for a reader, it holds no second attempt.
  const freshAttempt = previewing
    ? (submittedAt && submittedAt >= openEditionNow.opensAt ? null : openId)
    : (stands?.scores?.edition || null);
  const editionAttempt = user && submittedAt && canTake ? freshAttempt : null;
  const editionCounts = openId && (user ? canTake && freshAttempt : !locked) ? { id: openId, closesAt: openEditionNow.closesAt } : null;
  // The board shows a score once there is one, and so does the card.
  const editionScore = !editionCounts && stands?.edition?.attempted && stands.edition.points > 0 ? { id: stands.edition.id, points: stands.edition.points } : null;
  const reviewQuiz = review && quizData ? withReview(quizData, review) : null;

  // QUIZ-1: marking and saving are the server's (/api/quiz). The card sends the reader's answers and
  // nothing else: no question, no keyword, no try count.
  const [hardballTries, setHardballTries] = useState(0);

  // QUIZ-3: NO APPROVED QUIZ, NO CARD; and nothing until this reader's read and submission have both
  // answered. Below the last hook, so the hook order never changes. QUIZ-1 lost these two lines, and
  // every story without a quiz offered one whose Begin took the page down.
  if (!quizLoaded || !quizData) return null;
  if (user && (!hasReadLoaded || !submissionLoaded)) return null;
  // WIN-3: nor until the gate has answered, and, the first time, where the reader stands.
  if (!access) return null;
  if (standingKey && !standing && view === 'card') return null;

  // Derive quiz state
  let quizState;
  if (!user) quizState = locked ? 'L' : 'A';
  else if (!canTake) quizState = submission ? 'D' : 'L';     // a quiz already taken keeps its result
  else if (readAt === null) quizState = 'B';
  else if (!submission) quizState = 'C';
  else quizState = 'D';

  async function checkHardball(answer) {
    try {
      const { ok, data } = await quizCall(user, { action: 'hardball', slug, answer });
      if (!ok || typeof data.passed !== 'boolean') return null;   // not marked: the try wasn't used
      return { passed: data.passed, triesUsed: data.triesUsed };
    } catch {
      return null;
    }
  }

  async function submitMain(mcqAnswers, essayAnswers) {
    const { ok, status, data } = await quizCall(user, { action: 'submit', slug, mcqAnswers, essayAnswers });
    if (!ok || !data.result) {
      const e = new Error(data?.error || `quiz ${status}`);
      e.status = status;
      throw e;
    }
    light('quizzes');   // ISLAND-1: a marked quiz, whatever it scored
    // QUIZ-2: an edition-only attempt pays edition points, not Scribbles; the animation says which.
    const editionOnly = !!data.scored && !data.scored.allTime && !!data.scored.edition;
    // WIN-3: one that scored for both says so, under the wallet.
    const alsoEdition = data.scored?.allTime && data.scored.edition ? { id: data.scored.edition, points: data.scored.editionPoints } : null;
    return { ...data.result, mcqAnswers, essayAnswers, alsoEdition, editionOnly, edition: editionOnly ? data.scored.edition : null };
  }

  // Flow handlers
  function handleBeginQuiz() { setView('guidelines'); }
  function handleGuidelinesCancel() { setView('card'); }
  function handleGuidelinesBegin() {
    setView('hardball');
    // Picks up a try already used (a reload mid-check): the server counts them. WIN-3: and a check already
    // passed, which goes straight to the questions (the check would refuse a second pass).
    quizCall(user, { action: 'status', slug }).then(({ ok, data }) => {
      if (ok && data.attempt?.stage === 'hardball') setHardballTries(data.attempt.triesUsed || 0);
      if (ok && data.attempt?.stage === 'main') setView((v) => (v === 'hardball' ? 'main' : v));
    }).catch(() => {});
  }
  function handleHardballPass(attemptIndex) {
    setHardballAttemptIndex(attemptIndex);
    setView('main');
  }

  // The server saved the result with the second failed try; the card only goes back.
  function handleHardballFail() {
    setPendingResult(null);
    setView('card');
    setAttemptsDone((n) => n + 1);
  }

  async function handleMainSubmit(mcqAnswers, essayAnswers) {
    // Prime audio elements while we still have the user-gesture context from
    // the submit click. Mobile browsers (Safari especially) block audio.play()
    // calls that aren't traceable to a gesture; once an element has played
    // once under a gesture, subsequent programmatic plays from setTimeout in
    // QuizResultAnimation are permitted.
    try {
      const muted = typeof window !== 'undefined' &&
        localStorage.getItem('calvary_quiz_sound_muted') === 'true';
      if (!muted) {
        const primeAudio = (src) => {
          try {
            const audio = new Audio(src);
            audio.volume = 0;
            // Diagnostic logging — remove or downgrade once iOS Safari issue is resolved.
            audio.addEventListener('error', () => {
              console.warn('[quiz-audio] load failed', {
                src,
                error: audio.error,
              });
            });
            audio.play().then(() => {
              audio.pause();
              audio.currentTime = 0;
            }).catch(err => {
              // Diagnostic logging — remove or downgrade once iOS Safari issue is resolved.
              console.warn('[quiz-audio] prime play failed', {
                name: err?.name,
                message: err?.message,
                src,
                muted: false,
                hasFocus: typeof document !== 'undefined' ? document.hasFocus() : null,
                visibility: typeof document !== 'undefined' ? document.visibilityState : null,
              });
            });
          } catch (e) {
            // Diagnostic logging — remove or downgrade once iOS Safari issue is resolved.
            console.warn('[quiz-audio] prime threw', {
              name: e?.name,
              message: e?.message,
              src,
            });
          }
        };
        primeAudio('/sounds/dial-tick.mp3');
        primeAudio('/sounds/tier-bronze.mp3');
        primeAudio('/sounds/tier-silver.mp3');
        primeAudio('/sounds/tier-gold.mp3');
        primeAudio('/sounds/tier-platinum.mp3');
      }
    } catch (e) {
      // Diagnostic logging — remove or downgrade once iOS Safari issue is resolved.
      console.warn('[quiz-audio] prime block threw', {
        name: e?.name,
        message: e?.message,
      });
    }

    setView('scoring');
    setPendingResult({ type: 'main', mcqAnswers, essayAnswers });
    await saveMain(mcqAnswers, essayAnswers);
  }

  async function saveMain(mcqAnswers, essayAnswers) {
    let result;
    try {
      result = await submitMain(mcqAnswers, essayAnswers);
    } catch (e) {
      console.error('[QuizCard] submit failed:', e.message);
      setSaveError(e.status === 503 || e.status >= 500 || !e.status
        ? 'Saving your result failed. Tap retry to save it before leaving this page — your score isn\'t stored yet.'
        : (e.message || 'Something went wrong scoring your quiz. Please try again.'));
      setView('error');
      return;
    }
    setPendingResult(null);
    const dbPromise = getDB();
    badgeCheckRef.current = dbPromise.then(db => checkAndAwardBadges(user.uid, db).catch(() => []));
    setSaveError(null);
    setAnimResult(result);
    setView('animation');
  }

  async function handleRetryWrite() {
    if (!pendingResult) return;
    setSaveError(null);
    setView('scoring');
    await saveMain(pendingResult.mcqAnswers, pendingResult.essayAnswers);
  }

  async function handleAnimationDone() {
    setAnimResult(null);
    setView('card');
    setAttemptsDone((n) => n + 1);
    if (badgeCheckRef.current) {
      const earned = await badgeCheckRef.current;
      badgeCheckRef.current = null;
      if (earned.length) setBadgeToastQueue(earned);
    }
  }

  const socialProof = typeof attemptCount === 'number' && attemptCount >= 5
    ? `${formatCount(attemptCount)} readers have taken this quiz.`
    : null;

  const inProgress = view !== 'card' && view !== 'animation';

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500&family=Cormorant+Garamond:ital,wght@0,300;0,400;1,300;1,400&family=Inter:wght@400;500;600&display=swap');
        @keyframes qc-pulse { 0%,100%{box-shadow:0 0 0 0 rgba(107,47,173,0)} 50%{box-shadow:0 0 0 8px rgba(107,47,173,0.2)} }
        @keyframes badge-slide-up { from{opacity:0;transform:translateX(-50%) translateY(1rem)} to{opacity:1;transform:translateX(-50%) translateY(0)} }
      `}</style>

      <div style={{ background: '#0a0a0a' }}>
        <div style={{ maxWidth: 680, margin: '0 auto', padding: '0 2rem', paddingTop: '2rem', paddingBottom: inProgress ? '1rem' : '2rem' }}>
          {inProgress ? (
            <div className="qz-strip" style={{
              border: '1px solid rgba(107,47,173,0.3)',
              borderRadius: 10,
              padding: '0.85rem 1.25rem',
              background: 'rgba(107,47,173,0.06)',
            }}>
              {/* Under 600 the two halves have a line each, from one left edge (ruling 101). */}
              <style>{`.qz-strip { display: flex; align-items: center; gap: 0.6rem; } .qz-strip > :last-child { margin-left: auto; }
                @media (max-width: 599px) { .qz-strip { display: grid; grid-template-columns: auto 1fr; gap: 2px 0.6rem; } .qz-strip > :last-child { grid-column: 2; margin-left: 0; } }`}</style>
              <Star size="0.9rem" />
              <span style={{
                fontFamily: 'Cormorant Garamond, Georgia, serif',
                fontSize: '0.78rem',
                fontWeight: 600,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#9b6dff',
              }}>
                Quiz in progress
              </span>
              <span style={{
                fontFamily: 'Cormorant Garamond, Georgia, serif',
                fontSize: '0.88rem',
                color: SENTENCE_INK,
              }}>
                {view === 'hardball' ? 'Comprehension check' : view === 'scoring' ? 'Scoring…' : `${quizData.mcqs?.length ?? 0} questions + ${quizData.essays?.length ?? 0} ${quizData.essays?.length === 1 ? 'essay' : 'essays'}`}
              </span>
            </div>
          ) : (
            <CardSurface
              quizState={quizState}
              submission={submission}
              onSignIn={onSignIn}
              onBeginQuiz={handleBeginQuiz}
              socialProof={socialProof}
              mode={quizMode}
              readPercent={readPercent}
              counts={quizData ? { mcqs: quizData.mcqs?.length ?? 0, essays: quizData.essays?.length ?? 0 } : null}
              editionAttempt={quizState === 'D' && openId ? editionAttempt : null}
              // The edition attempt is the same quiz, through the same guidelines → check → questions:
              // the server decides it scores for the edition only (functions/api/quiz.js availability).
              editionCounts={editionCounts}
              editionScore={editionScore}
              onBeginEdition={previewing ? () => {} : handleBeginQuiz}
            />
          )}
        </div>

        {/* Failed-question review (state D only) */}
        {/* WIN-3: a locked story's card says nothing of the edition, so the withheld answers go unexplained there. */}
        {quizState === 'D' && !inProgress && !(reviewPending && !canTake) && (reviewPending || (previewing && editionAttempt) ? (
          <p data-review-pending style={{ maxWidth: 680, margin: '0 auto', padding: '0 2rem 1.5rem', fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.98rem', fontStyle: 'italic', color: SENTENCE_INK, lineHeight: 1.6 }}>
            The answers show once you&rsquo;ve taken this quiz for the edition.
          </p>
        ) : (
          <QuizReview submission={submission} quizData={reviewQuiz} />
        ))}

        {/* Guidelines modal (fixed overlay) */}
        {view === 'guidelines' && toBody(
          <QuizGuidelinesModal
            onBegin={handleGuidelinesBegin}
            onCancel={handleGuidelinesCancel}
            mode={quizMode}
          />
        )}

        {/* Scoring in progress (evaluator running) */}
        {view === 'scoring' && (
          <div style={{ maxWidth: 680, margin: '0 auto', padding: '2rem 2rem 3rem', textAlign: 'center' }}>
            <div style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1.1rem',
              color: SENTENCE_INK,
              fontStyle: 'italic',
            }}>
              Scoring your answers…
            </div>
          </div>
        )}

        {/* Write failure — keep user on page so pendingResult survives */}
        {view === 'error' && (
          <div style={{ maxWidth: 680, margin: '0 auto', padding: '2rem 2rem 3rem', textAlign: 'center' }}>
            <div style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontSize: '1.1rem',
              color: SENTENCE_INK,
              fontStyle: 'italic',
              marginBottom: '1.5rem',
              lineHeight: 1.65,
            }}>
              {saveError || 'Saving your result failed. Tap retry to save it before leaving this page — your score isn\'t stored yet.'}
            </div>
            <button
              onClick={handleRetryWrite}
              style={{
                background: '#6b2fad',
                border: 'none',
                borderRadius: 8,
                padding: '0.65rem 1.5rem',
                color: '#fff',
                fontFamily: 'Cormorant Garamond, Georgia, serif',
                fontSize: '0.8rem',
                fontWeight: 600,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                transition: 'background 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#7c3aed'}
              onMouseLeave={e => e.currentTarget.style.background = '#6b2fad'}
            >
              Retry
            </button>
          </div>
        )}

        {/* Hardball section (inline) */}
        {(view === 'hardball' || view === 'main') && (
          <QuizHardball
            hardball={quizData.hardball}
            onPass={handleHardballPass}
            onFail={handleHardballFail}
            onCheck={checkHardball}
            initialTries={hardballTries}
            passed={view === 'main'}
          />
        )}

        {/* MCQ + essay form (inline) */}
        {view === 'main' && (
          <QuizMain
            quizData={quizData}
            onSubmit={handleMainSubmit}
          />
        )}
      </div>

      {/* Result animation (fixed overlay) */}
      {view === 'animation' && animResult && toBody(
        <QuizResultAnimation
          result={animResult}
          onDone={handleAnimationDone}
        />
      )}

      {badgeToastQueue.length > 0 && toBody(
        <BadgeToast badge={badgeToastQueue[0]} onDismiss={() => setBadgeToastQueue(q => q.slice(1))} />
      )}

    </>
  );
}

// QUIZ-3: a fault in the card stays in the card. The story, About the author and the responses are
// untouched, and Try again mounts the card afresh.
export default function QuizCard(props) {
  return <FaultBoundary ground="#0a0a0a"><Card {...props} /></FaultBoundary>;
}
