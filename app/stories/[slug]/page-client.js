'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import React from 'react';
import { stories } from '../../lib/stories';
import { resolveAuthorNames, currentAuthorName } from '../../lib/resolveAuthorNames';
import { use } from 'react';
import AuthModal from '../../components/AuthModal';
import { checkAndAwardBadges } from '../../lib/badgeEngine';
import MentionTextarea from '../../components/MentionTextarea';
import { notifyEvent } from '../../lib/notifyClient';
import { requestScreening } from '../../lib/requestScreening';
import {
  USER_COMMENTS_PATH, indexedCommentWrite, indexedCommentRemoval,
  commentCountOf, commentMilestoneFor,
} from '../../lib/userComments';
import QuizCard from '../../components/QuizCard';
import { quizAllowed, advertisesQuiz } from '../../lib/readerCollection';
import AboutTheAuthor from '../../components/AboutTheAuthor';
import NewsletterInvite from '../../components/NewsletterInvite';
import AppInvite from '../../components/AppInvite';
import ReadSeal from '../../components/ReadSeal';
import { sendReadHit } from '../../lib/readHit';
import { light } from '../../lib/island/lamps.mjs';
import { placeOf } from '../../lib/island/places.mjs';
import { noteReadingDay, creditFirstRead, READ_NODES } from '../../lib/readCredit';
import { attachDropcap } from '../../lib/dropcap';
import { responsesLineText } from '../../lib/responsesLine';
// Render-time subheading classifier. Applied HERE, in the render, rather than as a DOM pass
// like attachDropcap — this component is what the static export renders at build time, so
// tagging in the render is what keeps out/stories/<slug>.html identical to the hydrated
// page. See app/lib/subheadTag.js.
import { tagSubheads } from '../../lib/subheadTag';
import { tagParagraphs } from '../../lib/paragraphTag';
import { proseCSS } from '../../lib/proseCSS';
import GiftPill from '../../components/gifts/GiftPill';
import { STORY_PILLS_CSS } from '../../lib/storyPills';
import { OpenBookIcon } from '../../components/gifts/GiftIcons';
import SaveForOffline from '../../components/SaveForOffline';
import ShareStory from '../../components/ShareStory';
import { requestStory, bodyOf } from '../../lib/story';
import { useGatePreview, readGatePreview } from '../../lib/gatePreview';
import { lockedForFirstPaint, lockScript } from '../../lib/storyLock';
import { grantFor } from '../../lib/storyAccess';
import StoryGate from '../../components/StoryGate';
import StoryBar from '../../components/StoryBar';
import { Avatar, UserBadge, timeAgo, renderMentions, ReactionRow, COMMENT_REACTIONS } from '../../components/conversation/ConversationKit';
import { DELETED_RESPONSE, isTombstone } from '../../lib/deletedContent';
import useShownResponses from '../../lib/useShownResponses';
import { HIDDEN_RESPONSE } from '../../lib/storyResponses';
import GrowTextarea from '../../components/GrowTextarea';
// CR-2 — Continue Reading: the saved place, and the jump back to it from a card.
import { HourglassIcon } from '../../components/LineIcons';
import { useStoryPosition } from '../../lib/continueReading/useStoryPosition';
import { threadFraction } from '../../lib/continueReading/model';
import { STARTED_DWELL_MS, STARTED_SCROLL } from '../../lib/continueReading/schema';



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
async function getDB() { const { getDatabase } = await import('firebase/database'); return getDatabase(await getApp()); }
async function getFirebaseAuth() { const { getAuth } = await import('firebase/auth'); return getAuth(await getApp()); }

const FOUNDER_UID = 'XaG6bTGqdDXh7VkBTw4y1H2d2s82';

// Prose entrance. The body waits for the story data AND the webfonts before it moves:
// a Cormorant swap landing mid-entrance is what made the old reveal read as dumped.
const PROSE_ENTER_MS = 650;
// ...but a slow font CDN never holds the prose hostage. Measured from storyReady.
const PROSE_FONT_CAP_MS = 800;


function CommentUsername({ uid }) {
  const [username, setUsername] = useState(null);
  useEffect(() => {
    if (!uid) return;
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, `users/${uid}/username`));
        if (snap.exists()) setUsername(snap.val());
      } catch (e) {}
    })();
  }, [uid]);
  if (!username) return null;
  return <span style={{ fontSize: '0.72rem', fontWeight: 500, color: 'rgba(245,240,232,0.45)', fontFamily: 'Cormorant Garamond, Georgia, serif' }}>@{username}</span>;
}

function CommentName({ uid, fallback }) {
  const [name, setName] = useState(null);
  useEffect(() => {
    if (!uid) return;
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, `users/${uid}/displayName`));
        if (snap.exists()) setName(snap.val());
      } catch (e) {}
    })();
  }, [uid]);
  return <>{name || fallback}</>;
}

function AuthorHandleLink({ handle, style }) {
  const [uid, setUid] = useState(null);
  useEffect(() => {
    if (!handle) return;
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, `usernames/${handle}`));
        if (snap.exists()) setUid(snap.val());
      } catch (e) {}
    })();
  }, [handle]);
  if (!handle) return null;
  return (
    <a href={uid ? `/user?id=${uid}` : `/search?q=${handle}`} style={style}
      onMouseEnter={e => e.currentTarget.style.color = '#c9a84c'}
      onMouseLeave={e => e.currentTarget.style.color = style.color}>
      @{handle}
    </a>
  );
}

// ── Exercise Section ──────────────────────────────────────────────────────────
const WAITING = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem' };
/** The icon is taller than the words: the box is held at 32, and both sit in its middle. */
const WAITING_BOX = { display: 'flex', alignItems: 'center', height: 32, boxSizing: 'border-box', lineHeight: 1, whiteSpace: 'nowrap', flexShrink: 0 };
function ExerciseSection({ slug }) {
  const [user, setUser] = useState(null);
  const [exercise, setExercise] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      const auth = await getFirebaseAuth();
      const { onAuthStateChanged } = await import('firebase/auth');
      onAuthStateChanged(auth, u => setUser(u));
    })();
  }, []);

  // Signed in only: the rules allow story_exercises to signed-in readers, so for anyone else this
  // read is refused (and was thrown, uncaught, on every story page until W37). A signed-out reader
  // sees no exercise either way.
  const uid = user?.uid;
  useEffect(() => {
    if (!slug || !uid) return;
    (async () => {
      const db = await getDB();
      const { ref, get } = await import('firebase/database');
      const snap = await get(ref(db, `story_exercises/${slug}`));
      if (snap.exists() && snap.val().questions) {
        const qs = snap.val().questions;
        setExercise(qs);
        setAnswers(qs.map(q => q.type === 'mcq' ? null : ''));
      }
    })();
  }, [slug, uid]);

  useEffect(() => {
    if (!slug || !user) return;
    (async () => {
      const db = await getDB();
      const { ref, get } = await import('firebase/database');
      const snap = await get(ref(db, `exercise_submissions/${user.uid}/${slug}`));
      if (snap.exists()) {
        setSubmission(snap.val());
        setSubmitted(true);
      }
    })();
  }, [slug, user]);

  const submit = async () => {
    if (!user || !exercise) return;
    const allAnswered = answers.every((a, i) => exercise[i].type === 'essay' ? a.trim().length > 0 : a !== null);
    if (!allAnswered) { setMsg('Please answer all questions before submitting.'); return; }
    setSubmitting(true);

    const db = await getDB();
    const { ref, set, push, update, get } = await import('firebase/database');
    const now = Date.now();

    let autoPoints = 0;
    let hasEssay = false;
    const processedAnswers = exercise.map((q, i) => {
      if (q.type === 'mcq') {
        const correct = answers[i] === q.correctAnswer;
        if (correct) autoPoints += q.points;
        return { type: 'mcq', questionIndex: i, question: q.question, selected: answers[i], correct, awardedPoints: correct ? q.points : 0, maxPoints: q.points, marked: true };
      } else {
        hasEssay = true;
        return { type: 'essay', questionIndex: i, question: q.question, response: answers[i], maxPoints: q.points, marked: false, awardedPoints: 0 };
      }
    });

    const status = hasEssay ? 'pending_review' : 'auto_marked';
    await set(ref(db, `exercise_submissions/${user.uid}/${slug}`), {
      answers: processedAnswers, status, submittedAt: now, totalScore: autoPoints,
    });

    if (autoPoints > 0) {
      await push(ref(db, `points/${user.uid}/history`), {
        type: 'exercise', amount: autoPoints,
        description: `Exercise completed — ${slug.replace(/-/g, ' ')}`,
        createdAt: now,
      });
      const pointsSnap = await get(ref(db, `points/${user.uid}/total`));
      const current = pointsSnap.exists() ? pointsSnap.val() : 0;
      await update(ref(db, `points/${user.uid}`), { total: current + autoPoints });
    }

    setSubmission({ answers: processedAnswers, status, totalScore: autoPoints });
    setSubmitted(true);
    setSubmitting(false);
  };

  if (!exercise || exercise.length === 0) return null;

  return (
    <div style={{ background: '#f0ead8', maxWidth: 680, margin: '0 auto', padding: '0 2rem 3rem' }}>
      <div style={{ borderTop: '1px solid #e0dbd2', paddingTop: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <div>
            <div style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '1.1rem', fontWeight: 700, color: '#1a1a1a', marginBottom: 4 }}>Story Exercise</div>
            <div style={{ fontSize: '0.8rem', fontWeight: 500, color: '#888', fontFamily: 'Cormorant Garamond, Georgia, serif' }}>{exercise.length} question{exercise.length !== 1 ? 's' : ''} · Up to {exercise.reduce((s, q) => s + q.points, 0)} Scribbles</div>
          </div>
          {submitted && (
            <div style={{ background: 'rgba(107,47,173,0.1)', border: '1px solid rgba(107,47,173,0.25)', borderRadius: 8, padding: '0.4rem 0.9rem', fontSize: '0.8rem', color: '#6b2fad', fontFamily: 'Cormorant Garamond, Georgia, serif', fontWeight: 600, ...(submission.status === 'pending_review' ? WAITING_BOX : null) }}>
              {submission.status === 'pending_review' ? <span style={WAITING}><HourglassIcon /> Essay pending review</span> : `✓ ${submission.totalScore} Scribbles earned`}
            </div>
          )}
        </div>

        {submitted ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {submission.answers.map((a, i) => (
              <div key={i} style={{ background: '#f5f0e8', border: `1px solid ${a.type === 'mcq' ? (a.correct ? 'rgba(29,158,117,0.3)' : 'rgba(220,38,38,0.3)') : 'rgba(107,47,173,0.2)'}`, borderRadius: 10, padding: '1rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 500, color: '#888', fontFamily: 'Cormorant Garamond, Georgia, serif', marginBottom: '0.4rem' }}>Q{i + 1} · {a.type === 'mcq' ? 'Multiple Choice' : 'Essay'}</div>
                <div style={{ fontSize: '0.92rem', color: '#1a1a1a', fontFamily: 'Cormorant Garamond, Georgia, serif', marginBottom: '0.5rem' }}>{a.question}</div>
                {a.type === 'mcq' ? (
                  <div style={{ fontSize: '0.9rem', fontFamily: 'Cormorant Garamond, Georgia, serif', color: a.correct ? '#1d9e75' : '#dc2626', fontWeight: 600 }}>
                    {a.correct ? `✓ Correct — +${a.awardedPoints} Scribbles` : '✗ Incorrect — 0 Scribbles'}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.9rem', fontWeight: 500, fontFamily: 'Cormorant Garamond, Georgia, serif', color: a.marked ? '#1d9e75' : '#d97706' }}>
                    {a.marked ? `✓ Marked — ${a.awardedPoints} Scribbles` : <span style={WAITING}><HourglassIcon /> Awaiting review</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : user ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {exercise.map((q, i) => (
              <div key={i} style={{ background: '#f5f0e8', border: '1px solid #e0dbd2', borderRadius: 10, padding: '1.25rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 500, color: '#888', fontFamily: 'Cormorant Garamond, Georgia, serif', marginBottom: '0.4rem' }}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple Choice' : 'Essay'} · {q.points} Scribbles</div>
                <div style={{ fontSize: '1rem', color: '#1a1a1a', fontFamily: 'Cormorant Garamond, Georgia, serif', marginBottom: '1rem', lineHeight: 1.6 }}>{q.question}</div>
                {q.type === 'mcq' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {q.options.filter(o => o.trim()).map((opt, oi) => (
                      <label key={oi} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', padding: '0.6rem 0.75rem', borderRadius: 8, border: `1px solid ${answers[i] === oi ? 'rgba(107,47,173,0.4)' : '#e0dbd2'}`, background: answers[i] === oi ? 'rgba(107,47,173,0.06)' : 'transparent', transition: 'all 0.15s' }}>
                        <input type="radio" name={`q${i}`} checked={answers[i] === oi} onChange={() => setAnswers(a => a.map((v, idx) => idx === i ? oi : v))} style={{ accentColor: '#6b2fad' }} />
                        <span style={{ fontSize: '0.9rem', color: '#1a1a1a', fontFamily: 'Cormorant Garamond, Georgia, serif' }}>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <GrowTextarea
                    value={answers[i] || ''}
                    onChange={e => setAnswers(a => a.map((v, idx) => idx === i ? e.target.value : v))}
                    placeholder="Write your response here…"
                    rows={5}
                    style={{ width: '100%', border: '1px solid #e0dbd2', borderRadius: 8, padding: '0.75rem', fontSize: '0.92rem', fontFamily: 'Cormorant Garamond, Georgia, serif', color: '#1a1a1a', outline: 'none', resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.7 }}
                  />
                )}
              </div>
            ))}
            {msg && <div style={{ fontSize: '0.9rem', fontWeight: 500, color: '#dc2626', fontFamily: 'Cormorant Garamond, Georgia, serif' }}>{msg}</div>}
            <button onClick={submit} disabled={submitting}
              style={{ background: '#6b2fad', border: 'none', borderRadius: 8, padding: '0.85rem 2rem', color: '#f5f0e8', fontSize: '0.85rem', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', cursor: 'pointer', fontFamily: 'Cormorant Garamond, Georgia, serif', opacity: submitting ? 0.6 : 1 }}>
              {submitting ? 'Submitting…' : 'Submit Exercise'}
            </button>
          </div>
        ) : (
          <div style={{ background: 'rgba(107,47,173,0.06)', border: '1px solid rgba(107,47,173,0.15)', borderRadius: 10, padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', color: '#555', marginBottom: '0.5rem' }}>Sign in to attempt this exercise and earn Scribbles.</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Comments Section ──────────────────────────────────────────────────────────

function CommentSkeleton() {
  return (
    <div style={{ display: 'flex', gap: 12, marginBottom: '1.25rem' }}>
      <div style={{
        width: 36, height: 36, borderRadius: '50%',
        background: 'rgba(255,255,255,0.04)', flexShrink: 0,
      }} />
      <div style={{ flex: 1, paddingBottom: '0.5rem' }}>
        <div style={{
          height: 10, width: '35%',
          background: 'rgba(255,255,255,0.05)',
          borderRadius: 4, marginBottom: 10,
        }} />
        <div style={{
          height: 9, width: '90%',
          background: 'rgba(255,255,255,0.04)',
          borderRadius: 3, marginBottom: 6,
        }} />
        <div style={{
          height: 9, width: '65%',
          background: 'rgba(255,255,255,0.04)',
          borderRadius: 3,
        }} />
      </div>
    </div>
  );
}

const CommentNode = React.memo(function CommentNode({
  comment, depth, parentAuthorName,
  user, comments, commentReactions,
  replyTo, replyText, editingId, editText, menuId, posting,
  setReplyTo, setReplyText, setEditingId, setEditText, setMenuId,
  toggleCommentReaction, postComment, editComment, deleteComment,
  setExpandedComment, onSignIn,
}) {
  const isOwn = user?.uid === comment.authorUid;
  const children = comments.filter(c => c.parentId === comment.id).sort((a, b) => a.createdAt - b.createdAt);
  const visualDepth = Math.min(depth, 3);
  const isFlattened = depth > 3;
  const indentPx = (visualDepth - 1) * 28;
  const replies = children.length > 0 && (
      <div className="cs-replies">
        {children.map(child => (
          <CommentNode
            key={child.id} comment={child} depth={depth + 1} parentAuthorName={comment.authorName}
            user={user} comments={comments /* already pre-filtered upstream */} commentReactions={commentReactions}
            replyTo={replyTo} replyText={replyText} editingId={editingId} editText={editText} menuId={menuId} posting={posting}
            setReplyTo={setReplyTo} setReplyText={setReplyText} setEditingId={setEditingId} setEditText={setEditText} setMenuId={setMenuId}
            toggleCommentReaction={toggleCommentReaction} postComment={postComment} editComment={editComment} deleteComment={deleteComment}
            setExpandedComment={setExpandedComment} onSignIn={onSignIn}
          />
        ))}
      </div>
  );

  // STORY-W1 / ruling 328 — a reply by a reader you've muted or blocked, still drawn only because a
  // reply you can see hangs beneath it (app/lib/storyResponses.js). No name, words or reactions.
  if (comment.hiddenByYou) {
    return (
      <div style={{ marginLeft: indentPx }} data-hidden-by-you="">
        <div className={depth === 1 ? "cs-comment" : "cs-reply"}>
          <div className="cs-comment-body">
            <div className={depth === 1 ? "cs-comment-text" : "cs-comment-text cs-comment-text-sm"} style={{ fontStyle: 'italic', opacity: 0.55 }}>{HIDDEN_RESPONSE}</div>
          </div>
        </div>
        {replies}
      </div>
    );
  }

  // W17 / ruling 30 — a deleted reader's comment that still has someone else's reply beneath it.
  // No name, no avatar, no reactions, no Reply: the ruled words, and the thread beneath.
  if (isTombstone(comment)) {
    return (
      <div style={{ marginLeft: indentPx }} data-tombstone="">
        <div className={depth === 1 ? "cs-comment" : "cs-reply"}>
          <div className="cs-comment-body">
            <div className={depth === 1 ? "cs-comment-text" : "cs-comment-text cs-comment-text-sm"} style={{ fontStyle: 'italic', opacity: 0.55 }}>{DELETED_RESPONSE}</div>
          </div>
        </div>
        {replies}
      </div>
    );
  }

  return (
    <div style={{ marginLeft: indentPx }}>
      <div className={depth === 1 ? "cs-comment" : "cs-reply"}>
        <Avatar variant="comment" uid={comment.authorUid} initials={comment.authorInitials} size={depth === 1 ? "sm" : "xs"} isOwn={isOwn} />
        <div className="cs-comment-body">
          <div className="cs-comment-header" style={{ position: 'relative' }}>
            <a href={isOwn ? '/profile' : `/user?id=${comment.authorUid}`} className="cs-name cs-name-link"><CommentName uid={comment.authorUid} fallback={comment.authorName} /></a>
            <CommentUsername uid={comment.authorUid} />
            <UserBadge self uid={comment.authorUid} size={depth === 1 ? 13 : 12} labelSize="0.68rem" gap="4px" />
            <span className="cs-time" style={{ marginLeft: -2 }}>· {timeAgo(comment.createdAt)}</span>
            {comment.editedAt && <span className="cs-time"> · edited</span>}
            {isOwn && (
              <div style={{ marginLeft: 'auto', position: 'relative' }}>
                <button onClick={() => setMenuId(menuId === comment.id ? null : comment.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.3)', padding: '0 4px', fontSize: '1rem', lineHeight: 1 }}>···</button>
                {menuId === comment.id && (
                  <>
                    <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setMenuId(null)} />
                    <div style={{ position: 'absolute', right: 0, top: '100%', background: '#1a1a1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, zIndex: 100, minWidth: 110, overflow: 'hidden', boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}>
                      <button onClick={() => { setEditingId(comment.id); setEditText(comment.text); setMenuId(null); }} style={{ display: 'block', width: '100%', padding: '0.6rem 1rem', background: 'none', border: 'none', color: 'rgba(255,255,255,0.75)', fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.85rem', fontWeight: 500, textAlign: 'left', cursor: 'pointer' }}>Edit</button>
                      <button onClick={() => { setMenuId(null); if (window.confirm(depth === 1 ? 'Delete this comment?' : 'Delete this reply?')) deleteComment(comment.id); }} style={{ display: 'block', width: '100%', padding: '0.6rem 1rem', background: 'none', border: 'none', color: 'rgba(248,113,113,0.7)', fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: '0.85rem', fontWeight: 500, textAlign: 'left', cursor: 'pointer' }}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <div className={depth === 1 ? "cs-comment-text" : "cs-comment-text cs-comment-text-sm"}>
            {editingId === comment.id ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <MentionTextarea value={editText} onChange={setEditText} className="cs-textarea cs-textarea-sm" rows={2} autoFocus />
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="cs-save-btn" onClick={() => editComment(comment.id)}>Save</button>
                  <button className="cs-cancel-btn" onClick={() => { setEditingId(null); setEditText(''); }}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                {isFlattened && parentAuthorName && (
                  <span style={{ color: '#c9a84c', fontWeight: 500, marginRight: 4 }}>@{parentAuthorName}</span>
                )}
                {comment.text && comment.text.length > 100 ? (
                  <>
                    {renderMentions(comment.text.slice(0, 100))}…
                    <button
                      onClick={() => setExpandedComment({ text: comment.text, authorName: comment.authorName })}
                      style={{ color: 'rgba(107,47,173,0.8)', fontSize: '0.82rem', fontWeight: 500, fontFamily: 'Cormorant Garamond, Georgia, serif', cursor: 'pointer', marginLeft: 4, background: 'none', border: 'none', padding: 0 }}
                    >more</button>
                  </>
                ) : (
                  renderMentions(comment.text)
                )}
              </>
            )}
          </div>
          <ReactionRow
            reactions={COMMENT_REACTIONS}
            item={comment}
            activeMap={commentReactions[comment.id]}
            onToggle={(key) => toggleCommentReaction(comment.id, key, comment.authorUid)}
            canReact={!!user}
            // Ikenna's 27 Sep parity ruling: a signed-out reader sees Reply too, as the app shows
            // it, and the tap opens the sign-in prompt in place rather than doing nothing.
            trailing={user
              ? <button className="cs-reply-btn" onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)}>{replyTo === comment.id ? 'Cancel' : 'Reply'}</button>
              : <button className="cs-reply-btn" onClick={() => onSignIn?.()}>Reply</button>}
          />
          {replyTo === comment.id && (
            <div className="cs-reply-compose">
              <div className="cs-input-wrap">
                <MentionTextarea value={replyText} onChange={setReplyText} placeholder={`Reply to ${comment.authorName}…`} className="cs-textarea cs-textarea-sm" rows={2} autoFocus />
                <button className={`cs-kite-btn${replyText.trim() ? ' active' : ''}`} onClick={() => postComment(replyText, comment.id)} disabled={posting || !replyText.trim()}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M21 3L3 10.5l7.5 3L18 6l-7.5 7.5 3 7.5L21 3z" fill="#c9a84c"/></svg>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {replies}
    </div>
  );
});

function CommentsSection({ slug, onSignIn, onCount, openRef }) {
  // Stable across renders, so the memoised CommentNode and the reaction callback do not churn when
  // the page hands down a fresh arrow.
  const signInRef = useRef(onSignIn);
  useEffect(() => { signInRef.current = onSignIn; }, [onSignIn]);
  const requireSignIn = useCallback(() => { signInRef.current?.(); }, []);
  const [user, setUser] = useState(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState(null);
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [menuId, setMenuId] = useState(null);
  const [posting, setPosting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [commentReactions, setCommentReactions] = useState({});
  const [expandedComment, setExpandedComment] = useState(null);
  const reactingRef = useRef(new Set());
  // STORY-W1 (rulings 315/316): the responses line under the byline reads this section's count
  // and asks it to open. The section owns both: it already holds the live list and the box.
  const sectionRef = useRef(null);
  const userRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);
  const onCountRef = useRef(onCount);
  useEffect(() => { onCountRef.current = onCount; }, [onCount]);

  useEffect(() => {
    if (!expandedComment) return;
    const onKey = (e) => { if (e.key === 'Escape') setExpandedComment(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedComment]);

  useEffect(() => {
    let unsubAuth;
    (async () => {
      const auth = await getFirebaseAuth();
      const { onAuthStateChanged } = await import('firebase/auth');
      unsubAuth = onAuthStateChanged(auth, async (u) => {
        setUser(u);
        if (u) {
          try {
            const db = await getDB();
            const { ref, get } = await import('firebase/database');
            const avSnap = await get(ref(db, `users/${u.uid}/avatarUrl`));
            if (avSnap.exists()) setUserAvatarUrl(avSnap.val());
          } catch (e) {}
        }
      });
    })();
    return () => { if (unsubAuth) unsubAuth(); };
  }, []);

  useEffect(() => {
    if (!slug) return;
    let unsubDB, unsubReactions;
    (async () => {
      setLoading(true);
      try {
        const db = await getDB();
        const { ref, onValue } = await import('firebase/database');
        if (user) {
          unsubReactions = onValue(ref(db, `comment_reactions/${slug}/${user.uid}`), (snap) => {
            if (snap.exists()) setCommentReactions(snap.val());
            else setCommentReactions({});
          });
        }
        unsubDB = onValue(ref(db, `comments/${slug}`), (snap) => {
          if (snap.exists()) {
            // LIVE-PATHS-1: the KEY is the id; a stored `id` field never overrides it.
            const list = Object.entries(snap.val()).map(([id, c]) => ({ ...c, id })).sort((a, b) => b.createdAt - a.createdAt);
            setComments(list);
          } else { setComments([]); }
          setLoading(false);
        });
      } catch (e) { setLoading(false); }
    })();
    return () => { if (unsubDB) unsubDB(); if (unsubReactions) unsubReactions(); };
  }, [slug, user]);

  const toggleCommentReaction = useCallback(async (commentId, type, commentAuthorUid) => {
    // Signed out, a heart or a fire opens the sign-in prompt (27 Sep parity ruling). Nothing is written.
    if (!user) { requireSignIn(); return; }
    const key = `${commentId}:${type}`;
    if (reactingRef.current.has(key)) return;
    reactingRef.current.add(key);
    const hasReacted = commentReactions[commentId]?.[type];
    const comment = comments.find(c => c.id === commentId) || {};
    const currentCount = comment[type + 'Count'] || 0;
    const newCount = hasReacted ? Math.max(0, currentCount - 1) : currentCount + 1;
    setCommentReactions(prev => {
      const updated = { ...prev };
      if (!updated[commentId]) updated[commentId] = {};
      updated[commentId] = { ...updated[commentId], [type]: !hasReacted };
      return updated;
    });
    setComments(prev => prev.map(c =>
      c.id === commentId
        ? { ...c, [type + 'Count']: newCount }
        : c
    ));
    try {
      const db = await getDB();
      const { ref, set, remove, runTransaction } = await import('firebase/database');
      const reactionRef = ref(db, `comment_reactions/${slug}/${user.uid}/${commentId}/${type}`);
      const countRef = ref(db, `comments/${slug}/${commentId}/${type}Count`);
      if (hasReacted) {
        await remove(reactionRef);
        await runTransaction(countRef, c => Math.max(0, (c || 0) - 1));
      } else {
        await set(reactionRef, true);
        await runTransaction(countRef, c => (c || 0) + 1);
      }
      reactingRef.current.delete(key);
    } catch (e) {
      console.error('Reaction error:', e);
      setComments(prev => prev.map(c =>
        c.id === commentId
          ? { ...c, [type + 'Count']: currentCount }
          : c
      ));
      setCommentReactions(prev => {
        const updated = { ...prev };
        if (updated[commentId]) {
          updated[commentId] = { ...updated[commentId], [type]: hasReacted };
        }
        return updated;
      });
      reactingRef.current.delete(key);
      // W13 — the button needs to know: it shakes and says so. See components/conversation/Reaction.js.
      throw e;
    }
    // The reaction is saved. Telling the comment's author is a courtesy after it, and its
    // failure is not the reader's failure to react, so it never turns the reaction back off.
    // NOTIF-B2: the server tells them (app/lib/notifyClient.js), fire and forget.
    if (!hasReacted && commentAuthorUid && commentAuthorUid !== user.uid) {
      notifyEvent(user, 'comment_reaction', `${slug}/${commentId}/${type}`);
    }
  }, [user, slug, commentReactions, comments, requireSignIn]);

  const postComment = useCallback(async (commentText, parentId = null) => {
    if (!commentText.trim() || !user) return;
    setPosting(true);
    const trimmed = commentText.trim();
    const tempId = 'temp_' + Date.now();
    const optimisticComment = {
      id: tempId,
      text: trimmed,
      authorName: user.displayName || 'You',
      authorUid: user.uid,
      createdAt: Date.now(),
      heartCount: 0,
      clapCount: 0,
      fireCount: 0,
      parentId: parentId || null,
      _optimistic: true,
    };
    setComments(prev => [optimisticComment, ...prev]);
    if (parentId) { setReplyText(''); setReplyTo(null); }
    else setText('');
    try {
      const db = await getDB();
      const { ref, push, get, update } = await import('firebase/database');
      let commentId;
      try {
        // ONE atomic multi-path update carries the comment AND its index entry, so the two
        // cannot land separately. A comment written without its entry would be invisible to
        // every counter on the site. See app/lib/userComments.js.
        commentId = push(ref(db, `comments/${slug}`)).key;
        await update(ref(db, '/'), indexedCommentWrite({
          uid: user.uid,
          slug,
          commentId,
          comment: {
            text: trimmed,
            authorName: user.displayName || 'Reader',
            authorInitials: (user.displayName || 'R').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase(),
            authorUid: user.uid,
            parentId: parentId || null,
            createdAt: Date.now(),
          },
        }));
        // R32 — ask for this comment to be screened for carousel promotion. Fire and
        // forget: the comment is already saved, and a screening failure must never
        // block or delay somebody commenting. See app/lib/requestScreening.js.
        requestScreening({ getIdToken: () => user.getIdToken(), slug, commentId }).catch(() => {});
      } catch (e) {
        setComments(prev => prev.filter(c => c.id !== tempId));
        if (parentId) setReplyText(trimmed);
        else setText(trimmed);
        console.error('Comment post error:', e);
        setPosting(false);
        return;
      }
      // Comment landed — recompute reader score (distinct commented slugs feed
      // the leaderboard formula). Fire-and-forget; never block the comment UI.
      checkAndAwardBadges(user.uid, db).catch(() => {});
      // NOTIF-B2: the reply, the mentions and the story's writer are told by the server, which
      // reads the saved comment itself (app/lib/notifyClient.js). Fire and forget.
      notifyEvent(user, 'comment', `${slug}/${commentId}`);
      // THE MILESTONE. This used to download the ENTIRE comments node — every comment on
      // every story by every reader, 494 KB and growing with the readership — to count one
      // reader's own comments. It now reads that reader's own index node: a few hundred
      // bytes, and flat with respect to how many other readers exist.
      try {
        const idxSnap = await get(ref(db, `${USER_COMMENTS_PATH}/${user.uid}`));
        const milestone = commentMilestoneFor(commentCountOf(idxSnap.val()));
        if (milestone) {
          const pointsSnap = await get(ref(db, `points/${user.uid}/total`));
          const current = pointsSnap.exists() ? pointsSnap.val() : 0;
          await update(ref(db, `points/${user.uid}`), { total: current + milestone.amount });
          await push(ref(db, `points/${user.uid}/history`), {
            type: 'comment', amount: milestone.amount,
            description: milestone.description,
            createdAt: Date.now(),
          });
          await push(ref(db, `library_notifications/${user.uid}`), {
            type: 'reward', fromName: 'Calvary Scribblings',
            message: `You earned ${milestone.amount} Scribbles — ${milestone.description}!`,
            read: false, createdAt: Date.now(),
          });
        }
      } catch (e) {}
    } catch (e) {
      setComments(prev => prev.filter(c => c.id !== tempId));
      if (parentId) setReplyText(trimmed);
      else setText(trimmed);
      console.error('Comment post error:', e);
    }
    setPosting(false);
  }, [user, slug, comments]);

  const editComment = useCallback(async (commentId) => {
    if (!user || !editText.trim()) return;
    try {
      const db = await getDB();
      const { ref, update } = await import('firebase/database');
      await update(ref(db, `comments/${slug}/${commentId}`), { text: editText.trim(), editedAt: Date.now() });
      setEditingId(null); setEditText('');
    } catch (e) {}
  }, [user, slug, editText]);

  const deleteComment = useCallback(async (commentId) => {
    if (!user) return;
    try {
      const db = await getDB();
      const { ref, update } = await import('firebase/database');
      // The comment and its index entry go in one operation — see indexedCommentRemoval.
      // The AUTHOR's entry is cleared, not the actor's: a founder deleting somebody else's
      // comment must clear that author's index, not their own.
      const author = comments.find(c => c.id === commentId)?.authorUid || user.uid;
      await update(ref(db, '/'), indexedCommentRemoval({ uid: author, slug, commentId }));
    } catch (e) {}
  }, [user, slug, comments]);

  const userInitials = user ? (user.displayName || 'R').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : '';
  // No deleted-author filter: deletion is immediate and removes the comments themselves.
  // STORY-W1 / ruling 328 — less what this reader has muted or blocked (app/lib/storyResponses.js).
  const { shown: visibleComments, count: shownCount } = useShownResponses(comments, user?.uid);
  const topLevel = visibleComments.filter(c => !c.parentId);
  const liveResponses = shownCount;
  useEffect(() => { if (!loading) onCountRef.current?.(liveResponses); }, [loading, liveResponses]);
  // Go to the responses; with `compose`, open the box — the textarea for a signed-in reader,
  // the sign-in modal for a signed-out one (the box they would see is "Sign in to add a response").
  useEffect(() => {
    if (!openRef) return undefined;
    openRef.current = (compose) => {
      const el = sectionRef.current;
      if (!el) return;
      const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      if (!compose) return;
      if (userRef.current) el.querySelector('.cs-compose textarea')?.focus({ preventScroll: true });
      else requireSignIn();
    };
    return () => { openRef.current = null; };
  }, [openRef, requireSignIn]);

  return (
    <div className="cs-section" id="responses" ref={sectionRef} data-reveal="up">
      <div className="cs-header">
        <div className="cs-title">Responses</div>
        {/* W17: a deleted reader's tombstone is not a response. */}
        {liveResponses > 0 && <div className="cs-count">{liveResponses} {liveResponses === 1 ? 'response' : 'responses'}</div>}
      </div>
      {user ? (
        <div className="cs-compose">
          <div className="cs-compose-row">
            <a href="/profile" className="cs-avatar-compose">
              {userAvatarUrl ? <img src={userAvatarUrl} alt={userInitials} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : userInitials}
            </a>
            <div className="cs-input-wrap">
              <MentionTextarea value={text} onChange={setText} placeholder="Add a response…" rows={3} />
              <button className={`cs-kite-btn${text.trim() ? ' active' : ''}`} onClick={() => postComment(text)} disabled={posting || !text.trim()} title="Post comment">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M21 3L3 10.5l7.5 3L18 6l-7.5 7.5 3 7.5L21 3z" fill="#c9a84c"/></svg>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="cs-signin-prompt">
          <p>Sign in to add a response.</p>
          <button className="cs-signin-btn" onClick={onSignIn}>Sign in to comment</button>
        </div>
      )}
      {loading ? (
        <div style={{ padding: '0.5rem 0' }}>
          <CommentSkeleton />
          <CommentSkeleton />
          <CommentSkeleton />
        </div>
      ) : topLevel.length === 0 ? (
        <div className="cs-empty">No comments yet. Be the first to share your thoughts.</div>
      ) : (
        <div className="cs-comments-list">
          {topLevel.map((comment, i) => (
            <React.Fragment key={comment.id}>
              {i > 0 && <div className="cs-divider" aria-hidden="true" />}
              <CommentNode
                comment={comment} depth={1} parentAuthorName={null}
                user={user} comments={visibleComments} commentReactions={commentReactions}
                replyTo={replyTo} replyText={replyText} editingId={editingId} editText={editText} menuId={menuId} posting={posting}
                setReplyTo={setReplyTo} setReplyText={setReplyText} setEditingId={setEditingId} setEditText={setEditText} setMenuId={setMenuId}
                toggleCommentReaction={toggleCommentReaction} postComment={postComment} editComment={editComment} deleteComment={deleteComment}
                setExpandedComment={setExpandedComment} onSignIn={requireSignIn}
              />
            </React.Fragment>
          ))}
        </div>
      )}
      {expandedComment !== null && (
        <div onClick={() => setExpandedComment(null)} style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#0f0f0f', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: '1.5rem', maxWidth: 480, width: '100%', maxHeight: '80vh', overflowY: 'auto', position: 'relative' }}>
            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#f5f0e8', fontFamily: 'Cormorant Garamond, Georgia, serif', marginBottom: '0.75rem' }}>{expandedComment.authorName}</div>
            <div style={{ fontSize: '0.9rem', color: '#e8e0d4', fontFamily: 'Cormorant Garamond, Georgia, serif', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{expandedComment.text}</div>
            <button onClick={() => setExpandedComment(null)} style={{ position: 'absolute', top: 12, right: 12, width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', color: '#f5f0e8', border: 'none', cursor: 'pointer', fontSize: 16 }}>×</button>
          </div>
        </div>
      )}
    </div>
  );
}

// PROOFS (rulings 249–258): `proof` is set ONLY by /proofs, which draws a writer's scheduled story
// with this same component so the proof and the published page cannot drift apart. In a proof
// nothing is counted (no hit, no read credit), nothing is fetched for the reader (no /api/story,
// no record re-read: the proof came from /api/proofs), and nothing social is drawn (no comments,
// reactions, quiz, shelf, invitations). Every proof branch is guarded on `proof`; the live page never
// passes it, and its built HTML is compared by hash before and after (tests/proofs).
export default function StoryPageClient({ params, initialStory = null, proof = null }) {
  const { slug } = use(params);
  // First paint from the build-inlined record (prose ships in the static HTML),
  // falling back to the legacy hardcoded story, then to the live fetch below.
  // W4: a page built before its story's lock instant (the end of its London week, or the
  // 30 Sept switch) carries the full body; past that instant the first render is the preview —
  // the same thing the inline StoryLock script has already put in the DOM before paint.
  // W4b: and under the founder preview (this browser's copy of the flag), from the end of the
  // story's week — the same test the inline script has just run.
  const [story, setStory] = useState(() => lockedForFirstPaint(initialStory, Date.now(), { preview: readGatePreview() }) || stories.find(s => s.id === slug) || null);
  const [storyReady, setStoryReady] = useState(!!initialStory || !!stories.find(s => s.id === slug));

  useEffect(() => {
    if (proof) {
      // The byline as it will publish: the author's CURRENT display name, as below.
      (async () => {
        try {
          const nameMap = await resolveAuthorNames([story]);
          const author = currentAuthorName(story, nameMap);
          if (author) setStory(prev => (prev ? { ...prev, author } : prev));
        } catch (e) {}
      })();
      return;
    }
    // Reader-mode stories live at /reader — redirect immediately off the build-time
    // record so there's no flash of the wrong shell while the refresh confirms it.
    if (story && ((story.category === 'poetry' && story.epubUrl) || story.category === 'novel' || story.readerMode)) {
      window.location.replace(`/reader/${slug}`);
      return;
    }
    // Always refresh from the live single record. First paint already carries the
    // build-inlined prose (initialStory); this hydrate step keeps the author's
    // current display name, reads, and reactions fresh — exactly as before.
    //
    // ── WHAT CHANGED, AND WHY THE BODY IS NOW STRIPPED HERE ────────────────────
    // cms_stories still carries `content` during phase T1 (STORY-SERVING-CONTRACT.md
    // §7) so that already-deployed app versions do not lose their story text. This
    // page must NOT take it from there: doing so would overwrite the build-inlined
    // preview with the full body and hand every free reader the whole archive, on
    // the one surface we control most directly. The record is read for METADATA;
    // the body comes from /api/story below, which is the only thing that applies
    // the gate.
    async function fetchFromCMS() {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, 'cms_stories/' + slug));
        if (snap.exists()) {
          // `content` is dropped on the way in, deliberately and by destructuring
          // rather than by a later delete, so no code path between here and setStory
          // can see it. extractedText goes with it for the same reason.
          const { content: _publicBody, extractedText: _extracted, ...meta } = snap.val();
          const data = { id: slug, ...meta };
          if ((data.category === 'poetry' && data.epubUrl) || data.category === 'novel' || data.readerMode) {
            window.location.replace(`/reader/${slug}`);
            return;
          }
          // Show the author's CURRENT display name (live), not the frozen copy.
          const nameMap = await resolveAuthorNames([data]);
          data.author = currentAuthorName(data, nameMap);
          // Keep whatever body we already have — the build-inlined preview — until
          // the endpoint answers. Replacing it with '' here would blank the prose
          // for the length of a round-trip on every story open.
          setStory(prev => ({ ...data, content: prev?.content || '', contentIsPreview: prev?.contentIsPreview !== false }));
          setStoryReady(true);
        }
      } catch (e) { console.error('CMS fetch error:', e); }
    }
    fetchFromCMS();
  }, [slug, proof]);


  // 'hidden' → 'entering' → 'settled'. Fires exactly once per mount: the ref guard means
  // no later state change can replay it, and the class lands on the wrapper element, never
  // on anything keyed to data — a skeleton→content swap inside cannot retrigger it.
  const [proseEntrance, setProseEntrance] = useState('hidden');
  const proseStarted = useRef(false);
  const proseTimers = useRef([]);
  useEffect(() => () => proseTimers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!story || !storyReady || proseStarted.current) return;
    proseStarted.current = true;

    let reduced = false;
    try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch {}
    if (reduced) { setProseEntrance('settled'); return; }

    let fired = false;
    const enter = () => {
      if (fired) return;
      fired = true;
      setProseEntrance('entering');
      proseTimers.current.push(setTimeout(() => setProseEntrance('settled'), PROSE_ENTER_MS));
    };
    // Whichever comes first: the fonts landing, or the cap giving up on them.
    proseTimers.current.push(setTimeout(enter, PROSE_FONT_CAP_MS));
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(enter).catch(enter);
    } else {
      enter();
    }
    // Deliberately not cleaning up here: the timers are cleared on unmount above. A cleanup
    // keyed to these deps would cancel the settle timer the moment the entrance began.
  }, [story, storyReady]);

  const [readingTime, setReadingTime] = useState(0);
  const [hitCount, setHitCount] = useState(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  // STORY-W1 (315/316): the responses line. null until the section has its first count, and the
  // line keeps its height meanwhile, so nothing below it moves when the number lands.
  const [responseCount, setResponseCount] = useState(null);
  const responsesOpenRef = useRef(null);
  const [storyUser, setStoryUser] = useState(null);
  const articleRef = useRef(null);
  const threadRef = useRef(null);
  const articleMetrics = useRef({ top: 0, height: 0 });
  const endSentinelRef = useRef(null);
  const [endReached, setEndReached] = useState(false);

  useEffect(() => {
    let unsub;
    (async () => {
      const auth = await getFirebaseAuth();
      const { onAuthStateChanged } = await import('firebase/auth');
      unsub = onAuthStateChanged(auth, u => setStoryUser(u));
    })();
    return () => { if (unsub) unsub(); };
  }, []);

  // ── THE BODY, FROM THE ONE PLACE THAT APPLIES THE GATE ───────────────────────
  // Runs on mount and again whenever the reader's identity changes, which is the
  // whole of "how the remainder arrives" (contract §4.3): there is no unlock call
  // and no delta — signing in or buying a pass re-asks the same question and gets
  // the whole body back.
  //
  // `access` is deliberately not cached anywhere. It is a property of this response,
  // not of the story.
  const [gate, setGate] = useState(null);
  // CR-2 — true once the body request has answered or failed: the layout Continue Reading's jump
  // waits for (the full body can replace the preview, and the page grows).
  const [gateSettled, setGateSettled] = useState(false);
  const gatePreview = useGatePreview(storyUser);
  // WIN-3: what the gate said, and to WHOM: the quiz card waits for the answer that is this reader's.
  const [quizGate, setQuizGate] = useState(null);
  useEffect(() => {
    if (!slug || proof) return undefined;
    let cancelled = false;
    let access = null;
    (async () => {
      try {
        const data = await requestStory(storyUser, slug, { previewGate: gatePreview });
        if (cancelled) return;
        if (data.access === 'reader') { window.location.replace(data.readerHref || `/reader/${slug}`); return; }
        setGate(data);
        access = data.access;
        const body = bodyOf(data);
        if (body) {
          setStory(prev => (prev ? { ...prev, content: body, contentIsPreview: data.access === 'preview' } : prev));
          setStoryReady(true);
        }
      } catch (e) {
        // NOT fatal, and this is the important half: first paint already carries the
        // preview from the static HTML, so a failed fetch leaves the reader with the
        // opening of the story rather than an error page. Logged, not surfaced.
        if (!cancelled) console.error('[story] body fetch failed:', e.code || '', e.message);
      } finally {
        if (!cancelled) {
          setGateSettled(true);
          setQuizGate({ uid: storyUser?.uid || null, preview: gatePreview, access });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [slug, storyUser, gatePreview, proof]);


  // W9: the bar's show/hide lives in <StoryBar> (app/lib/storyBar.js). This listener used to
  // set React state on EVERY scroll event — re-rendering this whole page and re-binding itself —
  // which is part of why the bar drifted on an iPad. Now it sets state only when 600px is crossed.
  useEffect(() => {
    let shown = null;
    const handleScroll = () => {
      const next = window.scrollY > 600;
      if (next !== shown) { shown = next; setShowBackToTop(next); }
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Reading thread — tracks scroll through the ARTICLE's bounds: 0 when the
  // article top meets the viewport top, 100 when its bottom meets the viewport
  // bottom. Driven imperatively on the compositor — scaleX + opacity written to
  // the node inside rAF, no per-frame React render and no width transition, so
  // the fill tracks the scroll directly with zero lag. Article measurements are
  // cached and refreshed only on resize / reflow (e.g. images loading in), not
  // read every frame.
  useEffect(() => {
    if (!story) return undefined;
    let raf = 0;
    const measure = () => {
      const a = articleRef.current;
      if (!a) return;
      const rect = a.getBoundingClientRect();
      articleMetrics.current = { top: rect.top + window.scrollY, height: rect.height };
    };
    const update = () => {
      raf = 0;
      const el = threadRef.current;
      if (!el) return;
      const { top, height } = articleMetrics.current;
      const scrollY = window.scrollY;
      // CR-2: the measure is threadFraction, shared with Continue Reading, so the saved place IS
      // the thread's fill. Same arithmetic as before, moved, not changed.
      const p = threadFraction(articleMetrics.current, scrollY, window.innerHeight);
      // Fully passed = the article has scrolled entirely above the viewport top;
      // the thread belongs to the story, so it fades once the story is behind us.
      const passed = top + height <= scrollY;
      el.style.transform = `scaleX(${p})`;
      el.style.opacity = p > 0 && !passed ? '1' : '0';
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    const onResize = () => { measure(); update(); };
    measure();
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    let ro;
    if (typeof ResizeObserver !== 'undefined' && articleRef.current) {
      ro = new ResizeObserver(() => { measure(); update(); });
      ro.observe(articleRef.current);
    }
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [story, storyReady]);

  // The last page — fire once, the first time the end of the story scrolls into
  // view. endReached drives the staged closing (rule → ornament → footer) purely
  // through CSS transition delays. If IntersectionObserver is unavailable, close
  // immediately so the footer still reveals.
  useEffect(() => {
    if (!story || endReached) return undefined;
    const el = endSentinelRef.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setEndReached(true); return undefined; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setEndReached(true);
        io.disconnect();
      }
    }, { rootMargin: '0px 0px -10% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [story, storyReady, endReached]);

  useEffect(() => {
    if (articleRef.current && story) {
      setTimeout(() => {
        const text = articleRef.current?.innerText || '';
        setReadingTime(Math.ceil(text.trim().split(/\s+/).length / 220));
      }, 100);
    }
  }, [story]);

  // Drop cap targeting. The implementation moved VERBATIM to app/lib/dropcap.js so the
  // offline shelf reader — which renders the same prose HTML into the same
  // .prose.has-dropcap container — runs the identical tagger instead of a copy that can
  // drift. Behaviour here is unchanged: same effect, same deps, same cleanup contract;
  // attachDropcap does the first pass and returns the MutationObserver disconnect.
  useEffect(() => {
    if (!story) return undefined;
    const article = articleRef.current;
    if (!article) return undefined;
    return attachDropcap(article);
  }, [story, storyReady]);

  // Read counter — engagement-gated. Fire the hit once per page load on the
  // first of: 12s of *foreground* dwell, or scrolling ≥25% through the article.
  // The scroll gate reuses the reading-thread measurement (articleMetrics). The
  // dwell timer only advances while the tab is visible, so a backgrounded tab
  // never counts. readerId lets the server de-dupe to one read per reader.
  useEffect(() => {
    if (!slug || !story || proof) return undefined;
    let fired = false;
    let dwellMs = 0;
    let lastTick = document.visibilityState === 'visible' ? Date.now() : null;

    const fire = () => {
      if (fired) return;
      fired = true;
      cleanup();
      // W49 — after sign-in settles: the ID token when signed in, the device id when not
      // (app/lib/readHit.js). The server counts one read per reader.
      getFirebaseAuth()
        .then((auth) => sendReadHit(slug, auth))
        .then((data) => { if (typeof data?.count === 'number') setHitCount(data.count); })
        .catch(() => {});
    };

    const checkScroll = () => {
      if (fired) return;
      const { top, height } = articleMetrics.current;
      const range = height - window.innerHeight;
      if (range <= 0) return; // article fits the viewport — the dwell gate handles it
      if ((window.scrollY - top) / range >= STARTED_SCROLL) fire();
    };

    const tick = () => {
      if (fired) return;
      if (document.visibilityState !== 'visible') { lastTick = null; return; }
      const now = Date.now();
      if (lastTick != null) dwellMs += now - lastTick;
      lastTick = now;
      if (dwellMs >= STARTED_DWELL_MS) fire();
    };

    const onVis = () => {
      lastTick = document.visibilityState === 'visible' ? Date.now() : null;
    };

    const interval = setInterval(tick, 1000);
    window.addEventListener('scroll', checkScroll, { passive: true });
    document.addEventListener('visibilitychange', onVis);

    function cleanup() {
      clearInterval(interval);
      window.removeEventListener('scroll', checkScroll);
      document.removeEventListener('visibilitychange', onVis);
    }
    return cleanup;
  }, [slug, story, proof]);

  // ISLAND-1 — this story's place on the island lights once the whole story is open to this reader: the
  // gate has answered (or the page was built whole), and it isn't the preview. Kept in this browser only.
  const wholeStory = !proof && gateSettled && !!story?.content && gate?.access !== 'preview' && !story.contentIsPreview;
  const islandPlace = wholeStory ? placeOf(story) : null;
  useEffect(() => { if (islandPlace) light(islandPlace); }, [islandPlace]);

  // CR-2 — Continue Reading. Saves a signed-in reader's place once the visit passes the read
  // counter's thresholds (above), removes it at the end-of-story marker, and jumps back to it when
  // the reader arrives from a card. Nothing on a proof, nothing signed out, nothing on the preview;
  // every write fails quietly. app/lib/continueReading/useStoryPosition.js.
  useStoryPosition({
    slug, uid: storyUser?.uid || null, getDB, proof: !!proof, hasStory: !!story,
    preview: !!story?.contentIsPreview, articleRef, articleMetrics, endSentinelRef, endReached,
    settled: gateSettled,
  });

  useEffect(() => {
    if (!slug || proof) return;

    let unsubRead;
    (async () => {
      try {
        const auth = await getFirebaseAuth();
        const { onAuthStateChanged } = await import('firebase/auth');
        unsubRead = onAuthStateChanged(auth, async (user) => {
          if (!user) return;
          unsubRead();
          try {
            const db = await getDB();
            // W49 — the shared credit (app/lib/readCredit.js), so an instalment credits the same way.
            noteReadingDay(user.uid, db);
            await creditFirstRead(user.uid, db, { node: READ_NODES.story, key: slug });
          } catch (e) {}
        });
      } catch (e) {}
    })();
    return () => { if (unsubRead) unsubRead(); };
  }, [slug, proof]);
useEffect(() => {
    const images = document.querySelectorAll('.prose img');
    images.forEach(img => {
      img.loading = 'lazy';
      if (img.complete) img.classList.add('loaded');
      else img.addEventListener('load', () => img.classList.add('loaded'));
    });
  }, [storyReady]);
  const categoryColors = { news: '#dc2626', flash: '#6b46c1', short: '#6b46c1', poetry: '#6b46c1', inspiring: '#d97706', serial: '#6b46c1' };
  if (!story) return (
    <div style={{ minHeight: '100vh', background: '#0a0a0a' }}>
      {/* Nav skeleton */}
      <div style={{ height: 60, borderBottom: '1px solid rgba(255,255,255,0.06)' }} />
      {/* Hero skeleton */}
      <div style={{ position: 'relative', width: '100%', height: '70vh', background: '#0f0a1a', overflow: 'hidden' }}>
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to bottom, transparent 40%, #0a0a0a)',
        }} />
        <div style={{ position: 'absolute', bottom: 40, left: '4%', right: '4%' }}>
          {/* Category badge skeleton */}
          <div style={{ width: 120, height: 22, borderRadius: 4, background: 'rgba(107,47,173,0.3)', marginBottom: 16 }} />
          {/* Title skeleton — 2 lines */}
          <div style={{ width: '75%', height: 36, borderRadius: 6, background: 'rgba(245,240,232,0.08)', marginBottom: 10 }} />
          <div style={{ width: '50%', height: 36, borderRadius: 6, background: 'rgba(245,240,232,0.06)', marginBottom: 20 }} />
          {/* Author + date skeleton */}
          <div style={{ width: 200, height: 16, borderRadius: 4, background: 'rgba(245,240,232,0.05)' }} />
        </div>
      </div>
      {/* Body skeleton */}
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '3rem 4%' }}>
        {[100, 90, 95, 80, 100, 85].map((w, i) => (
          <div key={i} style={{ width: `${w}%`, height: 18, borderRadius: 4, background: 'rgba(245,240,232,0.05)', marginBottom: 14 }} />
        ))}
      </div>
    </div>
  );
  const accentColor = categoryColors[story.category] || '#6b46c1';

  // ── Derived display values — works for both hardcoded and CMS stories ──
  const displayCategory = story.categoryName || story.category || 'News & Updates';
  const displaySubcategory = story.subcategory || null;

  const isPoetry = story.category === 'poetry';
  const isVerse = isPoetry && !story.prosePoetry;

  // R7.3 §A — NO QUIZ IN THE BOOK-READER COLLECTION, on this surface as well as in the
  // reader. The redirect above normally takes a collection story to /reader/{slug} before
  // this ever renders, so treat this as the belt to that braces: the redirect is a
  // post-paint effect, it can be beaten by a slow-resolving record, and it does not run at
  // all if navigation is blocked. Rendering a quiz for one beat is still rendering it.
  // The reader's end card is gated by the same predicate (app/lib/readerCollection.js).
  // The DB records are untouched; only rendering and gating go.
  const showQuiz = quizAllowed(story);
  // WIN-3: null until the gate has answered for THIS reader. A gate that couldn't be reached is judged as
  // the page itself is then: what anyone may open.
  const quizGateMine = quizGate && quizGate.uid === (storyUser?.uid || null) && quizGate.preview === gatePreview;
  const quizAccess = quizGateMine ? (quizGate.access || grantFor(story, { tier: 'free' }).access) : null;

  return (

    <>
      <style>{`
        @keyframes storyFadeIn { from { opacity: 0; } to { opacity: 1; } }
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html { background: #0a0a0a; }
        body { background: #0a0a0a; color: #e8e0d4; font-family: Cormorant Garamond, Georgia, serif; overflow-x: hidden; }
        .story-fade-in { animation: storyFadeIn 0.7s ease forwards; }
        /* W9: position, the hide and the progress line are <StoryBar>'s (app/components/StoryBar.js). */
        .story-nav { display: flex; align-items: center; justify-content: space-between; background: rgba(10,10,10,0.88); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); box-shadow: inset 0 -1px 0 rgba(255,255,255,0.06); }
        /* The hairline is an inset shadow, not a border: the progress line is positioned against the
           padding box, and with a border it sat 1px up, over the hairline, instead of on the edge. */
        .story-nav-row { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 1rem 2rem; }
        .nav-logo { font-family: Cormorant Garamond, Georgia, serif; font-size: 1.05rem; font-weight: 600; color: #f0ead8; text-decoration: none; letter-spacing: 0.02em; }
        .nav-logo span { color: ${accentColor}; }
        .nav-meta { font-size: 0.72rem; letter-spacing: 0.12em; text-transform: uppercase; color: #f5f0e8; }
        .story-hero { position: relative; height: 88vh; min-height: 520px; display: flex; align-items: flex-end; overflow: hidden; background: #0a0a0a; }
        .hero-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center top; animation: heroZoom 12s ease-out forwards; filter: brightness(0.55); }
        @keyframes heroZoom { from { transform: scale(1.06); } to { transform: scale(1.0); } }
        .hero-overlay { position: absolute; inset: 0; background: linear-gradient(to top, rgba(10,10,10,1) 0%, rgba(10,10,10,0.72) 45%, rgba(10,10,10,0.15) 100%); }
        .hero-cover-panel { display: block; position: absolute; bottom: 0; right: 4%; width: 180px; height: 260px; object-fit: cover; border-radius: 4px 8px 0 0; box-shadow: -8px 0 30px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.06); z-index: 3; transform: perspective(600px) rotateY(-4deg); transform-origin: bottom right; }
        .hero-mobile-cover { display: none; position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center top; }
        .hero-mobile-overlay { display: none; position: absolute; inset: 0; background: linear-gradient(to top, rgba(10,10,10,1) 0%, rgba(10,10,10,0.5) 50%, transparent 100%); }
        .hero-content { position: relative; z-index: 2; padding: 3rem 2rem 3.5rem; max-width: 680px; animation: heroUp 1s cubic-bezier(0.22,1,0.36,1) 0.3s both; }
        /* STORY-W1, RULING 324 — nothing of the cover shows through the text or touches it. The
           cover behind the header is full-bleed, and its frame runs the whole height, so a
           gradient alone always left the frame, the author line and the footer faintly under the
           title and byline. The text now stands on solid ground: opaque from 16px above the text
           block to the foot of the header, across its whole width, after a 56px fade above that,
           so the cover's furniture has faded out completely 16px BEFORE it reaches a letter. The
           top of the header gets the same under the story bar. */
        .hero-content::before { content: ''; position: absolute; z-index: -1; pointer-events: none; left: -100vw; right: -100vw; top: -72px; bottom: 0; background: linear-gradient(to bottom, rgba(10,10,10,0) 0, #0a0a0a 56px); }
        .story-hero::before { content: ''; position: absolute; z-index: 1; pointer-events: none; left: 0; right: 0; top: 0; height: 120px; background: linear-gradient(to bottom, #0a0a0a 0, #0a0a0a 64px, rgba(10,10,10,0) 120px); }
        /* …and the small cover panel never sits over or against the text: the text block stops
           24px short of the panel's left edge (96% − 180px) at every width above the phone. */
        @media (min-width: 641px) { .hero-content { max-width: min(680px, calc(96% - 180px - 24px)); } }
        @keyframes heroUp { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: translateY(0); } }
        .story-badge-hero { display: inline-block; font-size: 0.64rem; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; padding: 0.3em 0.9em; border: 1px solid ${accentColor}; color: ${accentColor}; border-radius: 2px; margin-bottom: 1.1rem; font-family: Cormorant Garamond, Georgia, serif; }
        .story-title { font-size: clamp(2.2rem, 5.5vw, 3.8rem); font-weight: 400; line-height: 1.1; color: #f0ead8; margin-bottom: 1.1rem; font-family: Cormorant Garamond, Georgia, serif; }
        /* W11 — THE BYLINE DOT (the app's A13 fix). Every item carries a LEADING separator of one
           fixed width (gap + 3px dot + gap), and the row is pulled left by exactly that width
           inside a clipping box. Whichever item starts a line has its separator in the clipped
           strip, so no line ever begins with a dot, and every item after the first on a line
           shows one, with the same gap either side. The old dots were flex items of their own
           and could wrap to the head of a line: "• 2 MIN. READ" at 390 and 402. */
        .story-byline-clip { overflow: hidden; }
        .story-byline { --byline-gap: 1.4rem; display: flex; align-items: center; flex-wrap: wrap; row-gap: var(--byline-gap); column-gap: 0; margin-left: calc(-2 * var(--byline-gap) - 3px); font-size: 0.82rem; letter-spacing: 0.06em; color: #f5f0e8; }
        .byline-item { display: inline-flex; align-items: center; }
        .byline-dot { flex: none; width: 3px; height: 3px; margin: 0 var(--byline-gap); border-radius: 50%; background: ${accentColor}; opacity: 0.7; }
        .byline-by { font-style: italic; font-family: Cormorant Garamond, Georgia, serif; margin-right: 0.6rem; }
        /* STORY-W1, rulings 315/316 — the responses line. The byline's own type and colour, and
           the byline's row gap above it, so it reads as the next line of the byline, not a new
           element. Both values follow the byline at the phone breakpoint below. */
        .story-responses-line { --byline-gap: 1.4rem; margin-top: var(--byline-gap); font-size: 0.82rem; letter-spacing: 0.06em; color: #f5f0e8; }
        .story-responses-link { color: inherit; text-decoration: none; cursor: pointer; }
        .story-responses-link:hover, .story-responses-link:focus-visible { text-decoration: underline; text-underline-offset: 0.2em; }
        .cs-section { scroll-margin-top: 72px; }
        .story-body-wrap { background: #f0ead8; opacity: 0; }
        /* Prose entrance. Deliberately NOT part of the [data-reveal] scroll system: this is
           keyed to readiness, not scroll position, so the body is already in place by the
           time the reader reaches it. Only opacity/transform, and only on this wrapper —
           the drop-cap observer works on <p> elements inside .prose and never sees this.
           'settled' drops the transform once the move is over: leaving one on a container
           this tall would keep it composited for the whole read. */
        .story-body-wrap.prose-entering { animation: proseEnter ${PROSE_ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .story-body-wrap.prose-settled { opacity: 1; }
        @keyframes proseEnter { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @media (prefers-reduced-motion: reduce) {
          .story-body-wrap { opacity: 1; }
          .story-body-wrap.prose-entering { animation: none; }
        }
        .story-body { max-width: 680px; margin: 0 auto; padding: 3rem 2rem 5rem; }
        .back-link-row { margin-bottom: 2.2rem; padding-bottom: 1.2rem; border-bottom: 1px solid #e0dbd2; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; }
        .back-link { display: inline-flex; align-items: center; gap: 0.4em; font-size: 0.78rem; letter-spacing: 0.1em; text-transform: uppercase; color: ${accentColor}; text-decoration: none; font-family: Cormorant Garamond, Georgia, serif; }
        .back-link:hover { text-decoration: underline; }
        ${STORY_PILLS_CSS}
        /* The prose typography lives in app/lib/proseCSS.js so the offline shelf reader
           renders the identical stylesheet instead of a copy that can drift. Extracted
           verbatim; it lands in the same position in this block, so the cascade is
           unchanged. Page furniture (.story-body-wrap, .story-body, .back-link-row, the
           hero and nav rules) deliberately stays here — only the words are shared. */
        ${proseCSS(accentColor)}
        .hit-counter-row { text-align: center; padding: 1.8rem 2rem 1.5rem; color: #888; font-size: 0.9rem; font-family: Cormorant Garamond, Georgia, serif; border-top: 1px solid #e0dbd2; max-width: 680px; margin: 0 auto; background: #f0ead8; }
        .story-footer { background: #f0ead8; max-width: 680px; margin: 0 auto; padding: 1rem 2rem 2rem; display: flex; align-items: center; justify-content: space-between; font-size: 0.78rem; letter-spacing: 0.08em; text-transform: uppercase; color: #888; gap: 1rem; flex-wrap: wrap; font-family: Cormorant Garamond, Georgia, serif; border-top: 1px solid #e0dbd2; }
        /* The last page — a quiet closing mark that draws itself once, the first
           time the end of the story scrolls into view (main.story-closed, set by
           the endReached observer). Staged purely through transition delays:
           400ms beat → the rule draws (700ms) → the ✦ fades in above it → the
           reads + footer rise into place. No text, no CTA — the story just closes. */
        .last-page { display: flex; flex-direction: column; align-items: center; gap: 14px; background: #f0ead8; padding: 2.75rem 2rem 1rem; }
        .lp-orn { color: #c9a84c; font-size: 0.9rem; line-height: 1; opacity: 0; transition: opacity 600ms ease 1400ms; }
        .lp-rule { display: block; width: 88px; height: 1px; background: #c9a84c; transform: scaleX(0); transform-origin: center; transition: transform 700ms ease 400ms; }
        main.story-closed .lp-rule { transform: scaleX(1); }
        main.story-closed .lp-orn { opacity: 1; }
        /* The seal (.hit-counter-row's contents) drives its own reveal ceremony,
           so the row stays put; only the footer rises with the story-closed beat. */
        .story-footer { opacity: 0; transform: translateY(12px); transition: opacity 700ms ease 1500ms, transform 700ms ease 1500ms; }
        main.story-closed .story-footer { opacity: 1; transform: translateY(0); }
        /* MKT-1: it arrives with the footer's beat, and is there at once for a keyboard. */
        .story-share-end { background: #f0ead8; max-width: 680px; margin: 0 auto; padding: 0 2rem 3rem; box-sizing: border-box; display: flex; justify-content: center; opacity: 0; transition: opacity 700ms ease 1500ms; }
        main.story-closed .story-share-end { opacity: 1; }
        .story-share-end:focus-within { opacity: 1; transition: none; }
        @media (prefers-reduced-motion: reduce) {
          .lp-rule { transform: scaleX(1); transition: none; }
          .lp-orn { opacity: 1; transition: none; }
          .story-footer, .story-share-end { opacity: 1; transform: none; transition: none; }
        }
        .story-badge-footer { display: inline-block; font-size: 0.62rem; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; padding: 0.25em 0.8em; border: 1px solid ${accentColor}; color: ${accentColor}; border-radius: 2px; }
        .back-to-top { position: fixed; bottom: 2rem; right: 2rem; width: 44px; height: 44px; border-radius: 50%; background: rgba(124,58,237,0.85); border: 1px solid rgba(168,85,247,0.4); color: #f5f0e8; font-size: 1.1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(8px); transition: opacity 0.3s ease, transform 0.3s ease; z-index: 998; box-shadow: 0 4px 20px rgba(124,58,237,0.4); }
        .back-to-top:hover { background: rgba(124,58,237,1); transform: translateY(-2px); }
        .back-to-top.hidden { opacity: 0; pointer-events: none; transform: translateY(8px); }
        .cs-section { background: #0a0a0a; max-width: 680px; margin: 0 auto; padding: 2.5rem 2rem 6rem; }
        .cs-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2rem; padding-bottom: 1rem; border-bottom: 1px solid rgba(255,255,255,0.07); }
        .cs-title { font-family: Cormorant Garamond, Georgia, serif; font-size: 1.3rem; font-weight: 400; color: #f5f0e8; letter-spacing: 0.02em; }
        .cs-count { font-size: 0.75rem; font-weight: 500; color: rgba(255,255,255,0.92); letter-spacing: 0.12em; text-transform: uppercase; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-compose { margin-bottom: 2rem; }
        .cs-compose-row { display: flex; gap: 12px; align-items: flex-start; }
        .cs-avatar-compose { width: 36px; height: 36px; border-radius: 50%; background: rgba(107,47,173,0.25); border: 1px solid rgba(107,47,173,0.3); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 500; color: #c9a84c; flex-shrink: 0; font-family: Cormorant Garamond, Georgia, serif; overflow: hidden; text-decoration: none; }
        .cs-input-wrap { flex: 1; position: relative; }
        .cs-textarea { width: 100%; background: rgba(107,47,173,0.05); border: 1px solid rgba(107,47,173,0.2); border-radius: 12px; padding: 0.85rem 3rem 0.85rem 1rem; font-size: 0.9rem; color: #e8e0d4; font-family: Cormorant Garamond, Georgia, serif; resize: none; outline: none; box-sizing: border-box; line-height: 1.6; transition: border-color 0.2s ease, box-shadow 0.2s ease; }
        .cs-textarea-sm { min-height: 56px; font-size: 0.85rem; border-radius: 10px; }
        .cs-textarea::placeholder { color: rgba(255,255,255,0.32); font-style: italic; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-textarea:focus { border-color: rgba(201,168,76,0.5); box-shadow: 0 0 0 2px rgba(201,168,76,0.12); }
        .cs-kite-btn { position: absolute; bottom: 8px; right: 8px; background: none; border: none; cursor: pointer; padding: 4px; opacity: 0.2; transition: opacity 0.2s; }
        .cs-kite-btn.active { opacity: 1; }
        .cs-kite-btn:disabled { cursor: not-allowed; }
        .cs-signin-prompt { background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.07); border-radius: 12px; padding: 1.5rem; text-align: center; margin-bottom: 2rem; }
        .cs-signin-prompt p { font-size: 0.9rem; font-weight: 500; color: rgba(255,255,255,0.95); margin-bottom: 0.75rem; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-signin-btn { background: none; border: 1px solid rgba(107,47,173,0.4); border-radius: 8px; padding: 0.55rem 1.4rem; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: #c9a84c; cursor: pointer; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-loading { font-size: 0.88rem; font-weight: 500; color: #f5f0e8; font-family: Cormorant Garamond, Georgia, serif; padding: 1rem 0; }
        .cs-empty { font-size: 0.88rem; color: #f5f0e8; font-family: Cormorant Garamond, Georgia, serif; font-style: italic; padding: 1rem 0; }
        .cs-comments-list { display: flex; flex-direction: column; }
        .cs-divider { height: 1px; background: rgba(245,240,232,0.06); margin: 1.1rem 0; }
        .cs-comment { display: flex; gap: 10px; align-items: flex-start; }
        .cs-comment > a:first-child, .cs-reply > a:first-child { margin-top: 2px; }
        .cs-comment-body { flex: 1; min-width: 0; }
        .cs-comment-header { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; flex-wrap: wrap; }
        .cs-name { font-size: 0.92rem; font-weight: 600; color: #f5f0e8; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-name-link { text-decoration: none; transition: color 0.2s; }
        .cs-name-link:hover { color: #c9a84c; }
        .cs-time { font-size: 0.74rem; font-weight: 500; color: rgba(245,240,232,0.42); font-family: Cormorant Garamond, Georgia, serif; }
        .cs-comment-text { font-family: Cormorant Garamond, Georgia, serif; font-size: 0.98rem; color: #f5f0e8; line-height: 1.68; margin-top: 0; }
        .cs-comment-text-sm { font-size: 0.92rem; }
        .cs-comment-footer { margin-top: 0.5rem; }
        .cs-save-btn { background: #6b2fad; border: none; color: #f0ead8; font-family: Cormorant Garamond, Georgia, serif; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; padding: 0.45rem 1rem; border-radius: 6px; cursor: pointer; transition: background 0.2s; }
        .cs-save-btn:hover { background: #7c3aed; }
        .cs-cancel-btn { background: transparent; border: 1px solid rgba(166,61,76,0.5); color: #a63d4c; font-family: Cormorant Garamond, Georgia, serif; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; padding: 0.45rem 1rem; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
        .cs-cancel-btn:hover { background: rgba(166,61,76,0.12); border-color: #a63d4c; }
        /* W13 — a word, not grey capitals (ruling, 26 Sept). It reads Cancel while its box is open. */
        .cs-reply-btn { background: none; border: none; font-size: 15px; font-weight: 500; line-height: 44px; color: #9062DA; cursor: pointer; padding: 0 4px; letter-spacing: 0; text-transform: none; font-family: Cormorant Garamond, Georgia, serif; }
        .cs-reply-btn:hover { text-decoration: underline; text-underline-offset: 3px; }
        .cs-reply-compose { background: rgba(107,47,173,0.06); border: 1px solid rgba(107,47,173,0.18); border-radius: 10px; padding: 0.75rem; margin-top: 0.75rem; margin-bottom: 0.5rem; }
        .cs-replies { margin-top: 0.75rem; padding-left: 1rem; border-left: 1px solid rgba(107,47,173,0.25); display: flex; flex-direction: column; gap: 0.75rem; }
        .cs-reply { display: flex; gap: 10px; }
        @media (max-width: 640px) {
          .hero-cover-panel { width: 100px; height: 145px; bottom: 0; right: 4%; z-index: 3; }
          .story-body { padding: 2.5rem 1.2rem 4rem; }
          .story-footer { padding-left: 1.2rem; padding-right: 1.2rem; }
          .hero-content { padding: 2rem 1.2rem 2.5rem 1.2rem; padding-right: calc(4% + 100px + 20px); }
          .story-hero::before { height: 96px; background: linear-gradient(to bottom, #0a0a0a 0, #0a0a0a 48px, rgba(10,10,10,0) 96px); }
          .prose { font-size: 1.05rem; }
          .story-nav-row { padding: 0.5rem 1.2rem; }
          .hit-counter-row { padding: 1.5rem 1.2rem; }
          .cs-section { padding: 2rem 1.2rem 5rem; }
          .story-badge-hero { font-size: 0.72rem; letter-spacing: 0.14em; padding: 0.22em 0.7em; margin-bottom: 0.7rem; }
          .story-title { font-size: clamp(1.75rem, 6vw, 2.5rem); line-height: 1.15; margin-bottom: 0.7rem; }
          .story-byline { --byline-gap: 0.6rem; font-size: 0.78rem; }
          .story-responses-line { --byline-gap: 0.6rem; font-size: 0.78rem; }
        }
      .prose figure { margin: 2em 0; }
.prose figure img { margin: 0; } @media (max-width: 600px) { .cs-textarea, .cs-textarea-sm { font-size: 16px !important; } }`}</style>

      {/* W16: the bar is a child of <body> and nothing else — OUTSIDE the fade-in wrapper, which
          animates. Nothing that ever wraps it can become its containing block. It fades with the
          story on its own element instead. */}
      <StoryBar hideOnScroll progressRef={threadRef} className={storyReady ? 'story-nav story-fade-in' : 'story-nav'} style={storyReady ? undefined : { opacity: 0 }}>
        <div className="story-nav-row">
          {/* The library, not the gateway: a reader mid-story is returning to the shelves. */}
          <a href="/public-library" className="nav-logo">Calvary <span>Scribblings</span></a>
          <span className="nav-meta">{displayCategory}</span>
        </div>
      </StoryBar>
      <div className={storyReady ? 'story-fade-in' : ''} style={{ opacity: storyReady ? undefined : 0 }}>
        <header className="story-hero">
          <img className="hero-bg" src={story.coverSizes?.w720 || story.cover} alt="" aria-hidden="true" loading="eager" fetchPriority="high" />
          <div className="hero-overlay" />
          <img className="hero-mobile-cover" src={story.cover} alt={story.title}
            srcSet={story.coverSizes?.w720 ? `${story.coverSizes.w720} 720w, ${story.cover} 1600w` : undefined}
            sizes={story.coverSizes?.w720 ? '100vw' : undefined} />
          <div className="hero-mobile-overlay" />
          <img className="hero-cover-panel" src={story.cover} alt={story.title}
            srcSet={story.coverSizes?.w720 ? `${story.coverSizes.w720} 720w, ${story.cover} 1600w` : undefined}
            sizes={story.coverSizes?.w720 ? '(min-width: 900px) 42vw, 100vw' : undefined} />
          <div className="hero-content" data-reveal="up">
            <div className="story-badge-hero">
              {displaySubcategory || displayCategory}
            </div>
            <h1 className="story-title">{story.title}</h1>
            <div className="story-byline-clip">
              <div className="story-byline">
                <span className="byline-item">
                  <span className="byline-dot" aria-hidden="true" />
                  <span className="byline-by">by</span>
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.45em', flexWrap: 'wrap' }}>
                    <span>{story.author}</span>
                    {story.authorHandle && story.authorHandle !== story.authorUid && (
                      <AuthorHandleLink handle={story.authorHandle}
                        style={{ fontSize: '0.8rem', fontWeight: 500, color: 'rgba(167,139,250,0.65)', textDecoration: 'none', letterSpacing: '0.04em', fontStyle: 'normal', fontFamily: 'Cormorant Garamond, Georgia, serif' }} />
                    )}
                  </span>
                </span>
                <span className="byline-item">
                  <span className="byline-dot" aria-hidden="true" />
                  <span>{story.date}</span>
                </span>
                {readingTime > 0 && (
                  <span className="byline-item">
                    <span className="byline-dot" aria-hidden="true" />
                    <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{display:'inline-block',verticalAlign:'middle',marginRight:3}}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>{readingTime} MIN. READ</span>
                  </span>
                )}
              </div>
            </div>
            {!proof && (
              <div className="story-responses-line">
                {responseCount === null ? (
                  <span aria-hidden="true" style={{ visibility: 'hidden' }}>{responsesLineText(0)}</span>
                ) : (
                  <a href="#responses" className="story-responses-link" data-count={responseCount}
                    onClick={(e) => { e.preventDefault(); responsesOpenRef.current?.(responseCount === 0); }}>
                    {responsesLineText(responseCount)}
                  </a>
                )}
              </div>
            )}
            {!proof && advertisesQuiz(story) && (
              <a
                onClick={() => document.getElementById('quiz-card')?.scrollIntoView({ behavior: 'smooth' })}
                style={{
                  cursor: 'pointer', fontFamily: 'Cormorant Garamond, Georgia, serif',
                  fontStyle: 'italic', fontSize: '0.85rem', color: '#c9a84c',
                  textDecoration: 'none', marginTop: '0.4rem', display: 'block',
                }}
              >
                ✦ This story has a quiz
              </a>
            )}
          </div>
        </header>
        {/* No data-reveal: the body is governed by readiness, not scroll position. Every
            other [data-reveal] on the page keeps its scroll behaviour. */}
        <div className={`story-body-wrap${proseEntrance === 'entering' ? ' prose-entering' : proseEntrance === 'settled' ? ' prose-settled' : ''}`}>
          <main className={endReached ? 'story-closed' : ''}>
            <article className="story-body" ref={articleRef}>
              <div className="back-link-row">
  <a href={`/${story.category}`} className="back-link">
    ← {displayCategory}{displaySubcategory ? ` · ${displaySubcategory}` : ''}
  </a>
  {/* GIFT-3: the pills in ONE group, so on a phone they wrap together onto the line under the back
      link; all three in ink gold (ruling 13). */}
  <span className="story-pills" data-story-pills>
  {story.readerMode && (
    <a href={`/reader/${slug}`} className="sp-pill" data-reader-pill>
      <OpenBookIcon size={16} />Read in Book Reader
    </a>
  )}
  {/* The shelf gesture — a sibling of the Book Reader pill, in the row the page already
      uses for affordances. Outside .prose, so the drop-cap tagger cannot see it. */}
  {!proof && <SaveForOffline
    slug={slug}
    story={story}
    user={storyUser}
    readingTime={readingTime}
    onSignIn={() => setShowAuthModal(true)}
  />}
  {/* GIFT-3: Gift this story, after Save for offline; only on a giftable story; founders only until
      GIFTS_LAUNCHED (components/gifts/GiftPill.js). */}
  {!proof && <GiftPill
    story={story}
    user={storyUser}
    onSignIn={() => setShowAuthModal(true)}
    sheetStory={{ slug, title: story.title, author: story.author, cover: story.coverSmall || story.cover || story.coverImage || null, kind: `${displayCategory}${displaySubcategory ? ` · ${displaySubcategory}` : ''}` }}
  />}
  {/* MKT-1: Share ends the group; on a phone it sits on the back link's line (lib/storyPills.js) */}
  {!proof && <ShareStory slug={slug} title={story.title} variant="icon" />}
  </span>
</div>
              <div className={`prose${isPoetry ? '' : ' has-dropcap'}${isVerse ? ' is-verse' : ''}`} id="story-content" dangerouslySetInnerHTML={{ __html: tagParagraphs(tagSubheads(story.content || '<p>Content coming soon.</p>')) }} />
              {/* W4 — THE PAGE'S OWN REFUSAL, before paint. Emitted only on a page whose build
                  inlined a full body that will lock (lockAtMs); it swaps #story-content for the
                  preview the moment the clock is past that instant, before the reader sees a
                  word. Runs from the static HTML at parse time; React never re-runs it. */}
              {initialStory?.lockAtMs && initialStory?.previewHtml != null && (
                <script dangerouslySetInnerHTML={{ __html: lockScript(initialStory.lockAtMs, tagParagraphs(tagSubheads(initialStory.previewHtml)), initialStory.previewLockAtMs ?? null) }} />
              )}
              {/* Inside the article so the fade sits over the prose it is fading,
                  and outside .prose so the drop-cap tagger — which scopes its query
                  to `.prose.has-dropcap` — cannot see it. */}
              <StoryGate gate={gate} signedIn={!!storyUser} onSignIn={() => setShowAuthModal(true)} />
            </article>
            <div ref={endSentinelRef} className="last-page" aria-hidden="true">
              <span className="lp-orn">✦</span>
              <span className="lp-rule" />
            </div>
            {!proof && (
            <div className="hit-counter-row">
              <ReadSeal count={hitCount} active={endReached} />
            </div>
            )}
            <div className="story-footer">
              <span>
                By {story.author}
                {story.authorHandle && story.authorHandle !== story.authorUid && (
                  <AuthorHandleLink handle={story.authorHandle}
                    style={{ color: 'rgba(167,139,250,0.55)', textDecoration: 'none', marginLeft: 4, fontSize: '0.8rem', fontWeight: 500, fontFamily: 'Cormorant Garamond, Georgia, serif' }} />
                )} · {story.date}
              </span>
              <span className="story-badge-footer">
                {displaySubcategory || displayCategory}
              </span>
            </div>
            {/* MKT-1: after the closing, which finishes untouched above it. Not while the story is
                locked: only its opening is on the page. */}
            {!proof && gateSettled && gate?.access !== 'preview' && !story.contentIsPreview && (
              <div className="story-share-end"><ShareStory slug={slug} title={story.title} variant="end" /></div>
            )}
          </main>
        </div>
        {!proof && <ExerciseSection slug={slug} />}
        {!proof && showQuiz && (
          <div id="quiz-card">
            <QuizCard slug={slug} user={storyUser} story={story} access={quizAccess} onSignIn={() => setShowAuthModal(true)} />
          </div>
        )}
        <AboutTheAuthor story={story} />
        {/* The invitation sits here and nowhere earlier: the closing ceremony
            (.last-page → ReadSeal → .story-footer) finishes untouched inside
            <main> on cream, three sections above. Story pages only — the
            immersive reader at /reader/[slug] renders ReaderGate, not this
            tree, so it cannot appear there. */}
        {/* W26: the one paywalled story (Dead End) is deleted from the platform, and with it the
            only page that ever sold on the story shelf — so the invitation shows on every story. */}
        {!proof && <AppInvite variant="panel" />}
        {!proof && <NewsletterInvite user={storyUser} />}
        {!proof && <CommentsSection slug={slug} onSignIn={() => setShowAuthModal(true)} onCount={setResponseCount} openRef={responsesOpenRef} />}
        {showAuthModal && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }} onClick={e => { if (e.target === e.currentTarget) setShowAuthModal(false); }}>
            <AuthModal onClose={() => setShowAuthModal(false)} />
          </div>
        )}
      </div>
      <button className={showBackToTop ? 'back-to-top' : 'back-to-top hidden'} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top">↑</button>
    </>
    
  );
}