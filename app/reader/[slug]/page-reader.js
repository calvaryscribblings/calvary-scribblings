'use client';
import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import React from 'react';
import { quizAllowed } from '../../lib/readerCollection';
import { grantFor } from '../../lib/storyAccess';
import { useMembership } from '../../lib/MembershipContext';
import { resolveAuthorNames, currentAuthorName } from '../../lib/resolveAuthorNames';
import MentionTextarea from '../../components/MentionTextarea';
import { notifyEvent } from '../../lib/notifyClient';
import { requestScreening } from '../../lib/requestScreening';
import {
  USER_COMMENTS_PATH, indexedCommentWrite, indexedCommentRemoval,
  commentCountOf, commentMilestoneFor,
} from '../../lib/userComments';
import QuizCard from '../../components/QuizCard';
import ReadingRoom from './ReadingRoom';
import AuthModal from '../../components/AuthModal';
import AboutTheAuthor from '../../components/AboutTheAuthor';
import ReadSeal from '../../components/ReadSeal';
import { use } from 'react';
import { sendReadHit } from '../../lib/readHit';
import { light } from '../../lib/island/lamps.mjs';
import { placeOf } from '../../lib/island/places.mjs';
import { noteReadingDay, creditFirstRead, READ_NODES } from '../../lib/readCredit';
import { Avatar, UserBadge, timeAgo, renderMentions, ReactionRow, COMMENT_REACTIONS } from '../../components/conversation/ConversationKit';
import { DELETED_RESPONSE, isTombstone } from '../../lib/deletedContent';
import useShownResponses from '../../lib/useShownResponses';
import { HIDDEN_RESPONSE } from '../../lib/storyResponses';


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
async function getFirebaseAuth() {
  const { getAuth } = await import('firebase/auth');
  return getAuth(await getApp());
}

const FONT_SIZES = [14, 16, 18, 20, 22];
const FOUNDER_UID = 'XaG6bTGqdDXh7VkBTw4y1H2d2s82';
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

const CommentNode = React.memo(function CommentNode({
  comment, depth, parentAuthorName,
  user, comments, commentReactions,
  replyTo, replyText, editingId, editText, menuId, posting,
  setReplyTo, setReplyText, setEditingId, setEditText, setMenuId,
  toggleCommentReaction, postComment, editComment, deleteComment,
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
            user={user} comments={comments} commentReactions={commentReactions}
            replyTo={replyTo} replyText={replyText} editingId={editingId} editText={editText} menuId={menuId} posting={posting}
            setReplyTo={setReplyTo} setReplyText={setReplyText} setEditingId={setEditingId} setEditText={setEditText} setMenuId={setMenuId}
            toggleCommentReaction={toggleCommentReaction} postComment={postComment} editComment={editComment} deleteComment={deleteComment}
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
                {renderMentions(comment.text)}
              </>
            )}
          </div>
          <ReactionRow
            reactions={COMMENT_REACTIONS}
            item={comment}
            activeMap={commentReactions[comment.id]}
            onToggle={(key) => toggleCommentReaction(comment.id, key, comment.authorUid)}
            canReact={!!user}
            trailing={user && <button className="cs-reply-btn" onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)}>{replyTo === comment.id ? 'Cancel' : 'Reply'}</button>}
          />
          {replyTo === comment.id && (
            <div className="cs-reply-compose">
              <div className="cs-input-wrap">
                <MentionTextarea value={replyText} onChange={setReplyText} placeholder={`Reply to ${comment.authorName}...`} className="cs-textarea cs-textarea-sm" rows={2} autoFocus />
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

function CommentsSection({ slug, onSignIn }) {
  const [user, setUser] = useState(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState(null);
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [posting, setPosting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [commentReactions, setCommentReactions] = useState({});
  const [menuId, setMenuId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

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

  // W13 — optimistic, as on the story page: the state flips on the tap, and a failed save
  // restores it and rejects, so the button can shake and say so (components/conversation/Reaction.js).
  const toggleCommentReaction = useCallback(async (commentId, type, commentAuthorUid) => {
    if (!user) return;
    const hasReacted = !!commentReactions[commentId]?.[type];
    const currentCount = comments.find(c => c.id === commentId)?.[type + 'Count'] || 0;
    const apply = (reacted, count) => {
      setCommentReactions(prev => ({ ...prev, [commentId]: { ...prev[commentId], [type]: reacted } }));
      setComments(prev => prev.map(c => (c.id === commentId ? { ...c, [type + 'Count']: count } : c)));
    };
    apply(!hasReacted, hasReacted ? Math.max(0, currentCount - 1) : currentCount + 1);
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
    } catch (e) {
      apply(hasReacted, currentCount);
      throw e;
    }
    // Saved. The author's notification is a courtesy after it and never undoes the reaction.
    // NOTIF-B2: the server tells them (app/lib/notifyClient.js), fire and forget.
    if (!hasReacted && commentAuthorUid && commentAuthorUid !== user.uid) {
      notifyEvent(user, 'comment_reaction', `${slug}/${commentId}/${type}`);
    }
  }, [user, slug, commentReactions, comments]);

  const postComment = useCallback(async (commentText, parentId = null) => {
    if (!commentText.trim() || !user) return;
    setPosting(true);
    try {
      const db = await getDB();
      const { ref, push, get, update } = await import('firebase/database');
      // ONE atomic multi-path update carries the comment AND its index entry, so the two
      // cannot land separately. See app/lib/userComments.js.
      const commentId = push(ref(db, `comments/${slug}`)).key;
      await update(ref(db, '/'), indexedCommentWrite({
        uid: user.uid,
        slug,
        commentId,
        comment: {
          text: commentText.trim(),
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
      // NOTIF-B2: the reply, the mentions and the story's writer are told by the server, which
      // reads the saved comment itself (app/lib/notifyClient.js). Fire and forget, never awaited,
      // so nothing it does can keep the box below from clearing (the W53 trap).
      notifyEvent(user, 'comment', `${slug}/${commentId}`);
      if (parentId) { setReplyText(''); setReplyTo(null); }
      else setText('');
      // THE MILESTONE — was a full download of the comments node to count one reader's own
      // comments; now one read of that reader's own index. See app/lib/userComments.js.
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
        }
      } catch (e) {}
    } catch (e) {}
    setPosting(false);
  }, [user, slug, comments]);

  const editComment = useCallback(async (commentId) => {
    if (!editText.trim() || !user) return;
    try {
      const db = await getDB();
      const { ref, update } = await import('firebase/database');
      await update(ref(db, `comments/${slug}/${commentId}`), {
        text: editText.trim(),
        editedAt: Date.now(),
      });
      setEditingId(null);
      setEditText('');
    } catch (e) {}
  }, [user, slug, editText]);

  const deleteComment = useCallback(async (commentId) => {
    if (!user) return;
    try {
      const db = await getDB();
      const { ref, update } = await import('firebase/database');
      // The AUTHOR's index entry is cleared, not the actor's — a founder deleting somebody
      // else's comment must clear that author's index.
      const author = comments.find(c => c.id === commentId)?.authorUid || user.uid;
      await update(ref(db, '/'), indexedCommentRemoval({ uid: author, slug, commentId }));
    } catch (e) {}
  }, [user, slug, comments]);

  const userInitials = user ? (user.displayName || 'R').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : '';
  // No deleted-author filter: deletion is immediate (POST /api/account/delete), so a deleted
  // reader's comments are gone from the database, not hidden behind a flag.
  // STORY-W1 / ruling 328 — less what this reader has muted or blocked (app/lib/storyResponses.js).
  const { shown: visibleComments, count: shownCount } = useShownResponses(comments, user?.uid);
  const topLevel = visibleComments.filter(c => !c.parentId);
  const liveResponses = shownCount;

  return (
    <div className="cs-section">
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
        <div className="cs-loading">Loading comments...</div>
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
              />
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// THE STORY REGISTER (R7.1) — an adapter, not a reader.
//
// The reading surface moved wholesale to ./ReadingRoom.js. What stays here is the part
// that is TRUE OF STORIES AND NOTHING ELSE: the cms_stories resolution, the read counter,
// streaks and badges, readStories/readCount, the quiz, the comment thread and the story's
// own cover splash and end card.
//
// Behaviour is preserved exactly — every effect below is the one that was here before,
// with its original PRESERVED marker intact. The Reading Room now owns chrome, panels,
// typesetting, ribbons, readerProgress and the postMessage bridge, and hands this file
// what it needs through onRelocate.
// ─────────────────────────────────────────────────────────────────────────────

export default function StoryReaderClient({ params, initialStory = null }) {
  const { slug } = use(params);
  // R7.3 §C: the gate resolves cms_stories in parallel with the bookstore lookup and hands
  // the record down, so the story is already here on first render and the effect below never
  // runs. It stays as the fallback for a direct mount (and for anything that renders this
  // component without a gate).
  const [story, setStory] = useState(initialStory);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [hitCount, setHitCount] = useState(null);
  const [readerUser, setReaderUser] = useState(null);
  const membership = useMembership();
  const [progress, setProgress] = useState(0);

  const hitFired = useRef(false);

  // Read counter — engagement-gated, fired once per load (PRESERVED from the previous reader).
  const fireReadHit = useCallback(() => {
    if (hitFired.current) return;
    hitFired.current = true;
    // W49 — after sign-in settles; the token when signed in, the device id when not.
    getFirebaseAuth()
      .then((auth) => sendReadHit(slug, auth))
      .then((d) => { if (typeof d?.count === 'number') setHitCount(d.count); })
      .catch(() => {});
  }, [slug]);

  // Auth observer for QuizCard / progress / ribbons (PRESERVED).
  useEffect(() => {
    let unsub;
    (async () => {
      try {
        const auth = await getFirebaseAuth();
        const { onAuthStateChanged } = await import('firebase/auth');
        unsub = onAuthStateChanged(auth, u => setReaderUser(u));
      } catch {}
    })();
    return () => { if (unsub) unsub(); };
  }, []);

  // cms_stories load. Skipped entirely when the gate has already resolved the record —
  // which is the normal path since R7.3 §C.
  useEffect(() => {
    if (story) return;
    (async () => {
      try {
        const db = await getDB();
        const { ref, get } = await import('firebase/database');
        const snap = await get(ref(db, 'cms_stories/' + slug));
        if (snap.exists()) {
          const data = { id: slug, ...snap.val() };
          const nameMap = await resolveAuthorNames([data]);
          data.author = currentAuthorName(data, nameMap);
          setStory(data);
        }
      } catch (e) {}
    })();
  }, [slug]);

  // No EPUB → send to the story page (PRESERVED).
  useEffect(() => {
    if (story && !story.epubUrl) window.location.replace(`/stories/${slug}`);
  }, [story, slug]);

  // Read counter — 12s foreground-dwell fallback (PRESERVED).
  useEffect(() => {
    if (!slug) return undefined;
    let dwellMs = 0;
    let lastTick = document.visibilityState === 'visible' ? Date.now() : null;
    const tick = () => {
      if (hitFired.current) return;
      if (document.visibilityState !== 'visible') { lastTick = null; return; }
      const now = Date.now();
      if (lastTick != null) dwellMs += now - lastTick;
      lastTick = now;
      if (dwellMs >= 12000) fireReadHit();
    };
    const onVis = () => { lastTick = document.visibilityState === 'visible' ? Date.now() : null; };
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', onVis); };
  }, [slug, fireReadHit]);

  // Streak / badges / read tracking (PRESERVED).
  useEffect(() => {
    if (!slug) return;
    (async () => {
      try {
        const auth = await getFirebaseAuth();
        const { onAuthStateChanged } = await import('firebase/auth');
        const u = onAuthStateChanged(auth, async (user) => {
          if (!user) return; u();
          const db = await getDB();
          // W49 — the story page's credit, shared (app/lib/readCredit.js). This register used to
          // copy only half of it and never paid the tenth-read points; it now pays them.
          noteReadingDay(user.uid, db);
          await creditFirstRead(user.uid, db, { node: READ_NODES.story, key: slug });
        });
      } catch (e) {}
    })();
  }, [slug]);

  // The engagement gate the read counter has always used: the first relocate means the
  // book has actually painted. fireReadHit is self-latching, so calling it on every
  // relocate is the behaviour that shipped.
  // The story register stays on users/{uid}/readerProgress/{slug} this round — the private
  // bookstore node is the book register's, and moving a live story surface onto it would be
  // a migration, not a unification.
  const storyProgress = useMemo(
    () => ({ path: (uid) => `users/${uid}/readerProgress/${slug}` }),
    [slug],
  );

  const litRef = useRef(false);
  const onRelocate = useCallback((info) => {
    if (!litRef.current) { litRef.current = true; light(placeOf(story)); }   // ISLAND-1: its first page is up
    fireReadHit();
    setProgress((info.fraction || 0) * 100);
  }, [fireReadHit, story]);

  if (!story) return (
    <div style={{ minHeight: '100dvh', background: '#1a0f0a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
      <div style={{ width: 36, height: 36, border: '2px solid rgba(201,164,76,0.2)', borderTopColor: '#c9a44c', borderRadius: '50%', animation: 'spin 0.9s linear infinite' }} />
    </div>
  );

  // R4a.4: one door, one destination. The top-bar control routes home to the Library,
  // matching the Story Island app's LIBRARY control. Plain navigation — no history.back(),
  // no referrer sniffing.
  const coverSplash = (
    <>
      <div className="rr-corn">✦ ✦ ✦</div>
      <div className="rr-cbind"><img src={story.cover} alt={story.title} className="rr-cimg" /></div>
      <div className="rr-ctitle">{story.title}</div>
      <div className="rr-cauthor">by {story.author}</div>
      <div className="rr-cabout" onClick={e => e.stopPropagation()}>
        <AboutTheAuthor story={story} variant="condensed" />
      </div>
      <div className="rr-ccta">Open to begin reading</div>
    </>
  );

  // R7.3 §A — NO QUIZ IN THE BOOK-READER COLLECTION. The collection reads as a bound book
  // and a bound book does not stop to be marked out of ten. The gate is the collection flag
  // (app/lib/readerCollection.js), not "has an EPUB" and not "arrived at /reader": a story
  // outside the collection that reaches this register keeps its quiz exactly as before, and
  // its story page keeps it too. Quiz RECORDS are untouched in the database — this removes
  // the rendering and the gating, nothing else. The same predicate governs the story page
  // (app/stories/[slug]/page-client.js), so the two surfaces cannot drift apart.
  const showQuiz = quizAllowed(story);
  // WIN-3: this page asks no gate, so the card's access is the site's rule at the reader's tier, once known.
  const quizAccess = membership.loading || membership.signedIn !== !!readerUser ? null : grantFor(story, { tier: membership.tier }).access;

  const renderEnding = ({ close }) => (
    <>
      <div className="rr-end">
        <div className="rr-eorn">✦</div>
        <div className="rr-erule" />
        <div className="rr-etitle">{story.title}</div>
        <div className="rr-eauth">by {story.author}</div>
        <div style={{ margin: '4px 0 24px' }}>
          <ReadSeal count={hitCount} active ink="#f5efe0" />
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="rr-ebtn" onClick={close}>← Back to book</button>
          <a href={'/' + (story.category || '')} className="rr-ebtn">More stories</a>
        </div>
      </div>
      {showQuiz && (
        <div className="rr-quiz">
          <QuizCard slug={slug} user={readerUser} story={story} access={quizAccess} mode="reader" readPercent={progress} onSignIn={() => setShowAuthModal(true)} />
        </div>
      )}
      <CommentsSection slug={slug} onSignIn={() => setShowAuthModal(true)} />
    </>
  );

  // R7.3 §B — the failure state. Until now the host's error report reached this register
  // and stopped: onError was never passed, so a book that would not arrive left the room
  // dressed for reading with nothing in it. The route out is the story's own page, which is
  // where the prose lives when the EPUB does not.
  const renderFailure = () => (
    <div className="rr-fail">
      <div className="rr-fail-orn">✦</div>
      <div className="rr-fail-kicker">The Reading Room</div>
      <div className="rr-fail-title">{story.title}</div>
      <p className="rr-fail-note">
        This copy wouldn’t open. The story itself is still here — it’s waiting on its own page.
      </p>
      <div className="rr-fail-actions">
        <a href={`/stories/${slug}`} className="rr-ebtn">Read it on the story page →</a>
        <a href="/public-library" className="rr-ebtn">← Library</a>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        /* Comments / end-card styles (PRESERVED from the previous reader). The rr-* room
           styles live in ./ReadingRoom.js — these are the story register's own. */
        .cs-section{background:#0a0a0a;max-width:680px;margin:0 auto;padding:2.5rem 1.5rem 6rem}
        .cs-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:2rem;padding-bottom:1rem;border-bottom:1px solid rgba(255,255,255,0.07)}
        .cs-title{font-family:'Cormorant Garamond',Georgia,serif;font-size:1.3rem;font-weight:300;color:#f5f0e8;letter-spacing:.02em}
        .cs-count{font-size:.75rem;font-weight:500;color:rgba(255,255,255,.25);letter-spacing:.12em;text-transform:uppercase;font-family:Cormorant Garamond,Georgia,serif}
        .cs-compose{margin-bottom:2rem}
        .cs-compose-row{display:flex;gap:12px;align-items:flex-start}
        .cs-avatar-compose{width:36px;height:36px;border-radius:50%;background:rgba(107,47,173,0.25);border:1px solid rgba(107,47,173,0.3);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:500;color:#c9a84c;flex-shrink:0;font-family:Cormorant Garamond,Georgia,serif;overflow:hidden;text-decoration:none}
        .cs-input-wrap{flex:1;position:relative}
        .cs-textarea{width:100%;background:rgba(107,47,173,0.05);border:1px solid rgba(107,47,173,0.2);border-radius:12px;padding:.85rem 3rem .85rem 1rem;font-size:.9rem;color:#e8e0d4;font-family:'Cormorant Garamond',Georgia,serif;resize:none;outline:none;box-sizing:border-box;line-height:1.6}
        .cs-textarea-sm{min-height:56px;font-size:.85rem;border-radius:10px}
        .cs-textarea::placeholder{color:rgba(245,240,232,.32);font-style:italic}
        .cs-textarea:focus{border-color:rgba(201,168,76,.5);box-shadow:0 0 0 2px rgba(201,168,76,.12)}
        .cs-kite-btn{position:absolute;bottom:8px;right:8px;background:none;border:none;cursor:pointer;padding:4px;opacity:.2;transition:opacity .2s}
        .cs-kite-btn.active{opacity:1}
        .cs-kite-btn:disabled{cursor:not-allowed}
        .cs-signin-prompt{background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:1.5rem;text-align:center;margin-bottom:2rem}
        .cs-signin-prompt p{font-size:.9rem;font-weight:500;color:rgba(255,255,255,.3);margin-bottom:.75rem;font-family:Cormorant Garamond,Georgia,serif}
        .cs-signin-btn{background:none;border:1px solid rgba(107,47,173,.4);border-radius:8px;padding:.55rem 1.4rem;font-size:.75rem;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#c9a84c;cursor:pointer;font-family:Cormorant Garamond,Georgia,serif}
        .cs-loading{font-size:.88rem;font-weight:500;color:rgba(255,255,255,.2);font-family:Cormorant Garamond,Georgia,serif;padding:1rem 0}
        .cs-empty{font-size:.88rem;color:rgba(255,255,255,.2);font-family:Cormorant Garamond,Georgia,serif;font-style:italic;padding:1rem 0}
        .cs-comments-list{display:flex;flex-direction:column}
        .cs-divider{height:1px;background:rgba(245,240,232,0.06);margin:1.1rem 0}
        .cs-comment{display:flex;gap:10px;align-items:flex-start}
        .cs-comment>a:first-child,.cs-reply>a:first-child{margin-top:2px}
        .cs-comment-body{flex:1;min-width:0}
        .cs-comment-header{display:flex;align-items:center;gap:6px;margin-bottom:2px;flex-wrap:wrap}
        .cs-name{font-size:.92rem;font-weight:600;color:#f5f0e8;font-family:Cormorant Garamond,Georgia,serif}
        .cs-name-link{text-decoration:none;transition:color .2s}
        .cs-name-link:hover{color:#c9a84c}
        .cs-time{font-size:.74rem;font-weight:500;color:rgba(245,240,232,.42);font-family:Cormorant Garamond,Georgia,serif}
        .cs-comment-text{font-family:'Cormorant Garamond',Georgia,serif;font-size:.98rem;color:#f5f0e8;line-height:1.68;margin-top:0}
        .cs-comment-text-sm{font-size:.92rem}
        .cs-comment-footer{margin-top:.5rem}
        /* W13 — a word, not grey capitals (ruling, 26 Sept). It reads Cancel while its box is open. */
        .cs-reply-btn{background:none;border:none;font-size:15px;font-weight:500;line-height:44px;color:#9062DA;cursor:pointer;font-family:Cormorant Garamond,Georgia,serif;letter-spacing:0;text-transform:none;padding:0 4px}
        .cs-reply-btn:hover{text-decoration:underline;text-underline-offset:3px}
        .cs-reply-compose{margin-top:.75rem}
        .cs-replies{margin-top:.75rem;padding-left:1rem;border-left:1px solid rgba(107,47,173,.25);display:flex;flex-direction:column;gap:.75rem}
        .cs-reply{display:flex;gap:10px}
        /* QUIZ-3: a book with no quiz keeps no gap for one */
        .rr-quiz{max-width:680px;margin:2rem auto 0;padding:0 1.5rem}
        .rr-quiz:empty{display:none}
        .cs-save-btn,.cs-cancel-btn{font-family:Cormorant Garamond,Georgia,serif;font-size:.78rem;font-weight:600;padding:.35rem .9rem;border-radius:6px;cursor:pointer}
        .cs-save-btn{background:#6b2fad;color:#fff;border:none}
        .cs-cancel-btn{background:none;color:rgba(255,255,255,.5);border:1px solid rgba(255,255,255,.15)}
        @media(max-width:600px){.cs-section{padding:2rem 1rem 5rem}.cs-textarea,.cs-textarea-sm{font-size:16px !important}}
      `}</style>

      <ReadingRoom
        register="story"
        epubSource={story.epubUrl || null}
        meta={{ slug, title: story.title, author: story.author }}
        escape={{ href: '/public-library', label: '← Library' }}
        user={readerUser}
        ribbons
        progress={storyProgress}
        coverSplash={coverSplash}
        earlyEnding={<>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="#f5f0e8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Discuss
        </>}
        renderEnding={renderEnding}
        renderFailure={renderFailure}
        onRelocate={onRelocate}
        onRequireAuth={() => setShowAuthModal(true)}
      />

      {showAuthModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000 }} onClick={e => { if (e.target === e.currentTarget) setShowAuthModal(false); }}>
          <AuthModal onClose={() => setShowAuthModal(false)} />
        </div>
      )}
    </>
  );
}
