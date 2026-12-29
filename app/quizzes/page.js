'use client';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { useReliableLoad } from '../lib/useReliable';
import Unavailable from '../components/Unavailable';
import { ref, get } from 'firebase/database';
import { db } from '../lib/firebaseCore';
import { resolveAuthorNames, withCurrentAuthorNames } from '../lib/resolveAuthorNames';
import { useAuth } from '../lib/AuthContext';
import Navbar from '../components/Navbar';
import AuthModal from '../components/AuthModal';
import QuizPill from '../components/QuizPill';
import CoverImage from '../components/CoverImage';
import { advertisesQuiz } from '../lib/readerCollection';
import ProgramBanner from '../components/ProgramBanner';
import { LABEL } from '../components/libraryShelf';
import { useMembership } from '../lib/MembershipContext';
import { tierAtLeast } from '../lib/membership';
import { grantFor, ARCHIVE_MIN_TIER } from '../lib/storyAccess';
import { ARCHIVE_QUIZZES } from '../lib/editionWords';

const CATEGORY_NAMES = {
  flash: 'Flash Fiction', short: 'Short Story', serial: 'Serial',
  poetry: 'Poetry', news: 'News', inspiring: 'Inspiring',
};

const FILTER_LABELS = { all: 'All', unattempted: 'Unattempted', completed: 'Completed' };

// The banner needs the reader's clock, so the static page can't draw it; the title waits with it, and nothing
// is pushed down when it comes.
// WIN-4, ruling 94: the row. From 600 up it is the row it was. Under 600 the title takes the width up to the
// pill (4.25rem inside the row's own padding clears the widest, Platinum), on up to two lines; under it the writer; under that one line with the
// category, the attempts and the Scribbles, wrapping if it must. A row with a one-line title stays 98 high.
const ROW_CSS = `
  .qzr { display:flex; align-items:center; gap:1rem; position:relative; padding:0.75rem 5.5rem 0.75rem 0.75rem; }
  .qzr-body { display:contents; }
  .qzr-words { flex:1; min-width:0; }
  .qzr-title { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-bottom:0.3rem; }
  .qzr-by { display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; }
  .qzr-side { flex-shrink:0; text-align:right; }
  .qzr-tries { margin-bottom:0.25rem; }
  @media (max-width:599px) {
    .qzr { padding-right:0.75rem; }
    .qzr-body { display:block; flex:1; min-width:0; line-height:0; }
    .qzr-words, .qzr-by { display:contents; }
    .qzr-title { white-space:normal; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow-wrap:anywhere;
      line-height:1.25; padding-right:4.25rem; margin-bottom:0.1rem; }
    .qzr-writer { display:block; line-height:1.4; margin-bottom:0.15rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .qzr-side { display:inline; }
    .qzr-cat, .qzr-tries, .qzr-earn { display:inline-block; white-space:nowrap; line-height:1.4; margin:0 0.5rem 0 0; }
  }
`;
const noSubscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/**
 * WIN-3, ruling 89 — for a reader who isn't a member: `first`, the quizzes they can take (open to everyone
 * now, or already taken by them), newest first; and `archive`, the rest, in the list's own order. A member
 * sees one list, as it was.
 */
function inGroups(list, { member, subs, now }) {
  if (member) return { first: list, archive: [] };
  const mine = (s) => !!subs?.[s.slug] || grantFor(s, { tier: 'free', now }).access !== 'preview';
  return { first: list.filter(mine).sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0)), archive: list.filter((s) => !mine(s)) };
}

export default function QuizzesPage() {
  const { user, loading: authLoading } = useAuth();
  const membership = useMembership();
  const hydrated = useHydrated();

  const [subsRead, setSubsRead] = useState(null);   // { uid, subs }: whose submissions
  const userSubs = user && subsRead?.uid === user.uid ? subsRead.subs : null;
  const [filter, setFilter] = useState('all');
  const [showAuth, setShowAuth] = useState(false);

  // QUIZ-2 item 9 (the app found it): a failed read used to land as an empty list, "No quizzes
  // available", which is a claim about the catalogue, not about the read. It is a read now: the
  // skeleton while it loads, <Unavailable> with Retry when it fails (W2), the list when it lands.
  const storiesRead = useReliableLoad(async () => {
    // QUIZ-3: the index, never cms_stories whole (every story's full text, to draw a list of titles).
    // The index carries no attempt count, so each listed story's own is read, all together, and the rows
    // draw once they're in: nothing moves afterwards. A count that can't be read is 0.
    const snap = await get(ref(db, 'cms_stories_index'));
    if (!snap.exists()) return { list: [], at: Date.now() };
    const listed = Object.entries(snap.val())
      // R7.3 §A: the collection's quizzes are not takeable anywhere, so listing them
      // here would send a reader to a story page whose quiz card no longer renders.
      // The records stay in the database; this index just stops pointing at them.
      .filter(([, s]) => advertisesQuiz(s))
      .map(([slug, s]) => ({ ...s, slug }));
    const [counts, nameMap] = await Promise.all([
      Promise.all(listed.map(({ slug }) => get(ref(db, `cms_stories/${slug}/quizMeta/attemptCount`)).then((c) => Number(c.val()) || 0, () => 0))),
      resolveAuthorNames(listed),
    ]);
    const list = listed.map((s, i) => ({ ...s, attempts: counts[i] })).sort((a, b) => b.attempts - a.attempts);
    return { list: withCurrentAuthorNames(list, nameMap), at: Date.now() };
  }, []);
  // The rows wait for the reader: who they are, their tier and what they have taken. Nothing moves afterwards.
  const known = !authLoading && (!user || (!membership.loading && membership.signedIn && userSubs !== null));
  const stories = known && storiesRead.data ? storiesRead.data.list : null;

  useEffect(() => {
    if (!user) return;
    let live = true;
    const settle = (subs) => { if (live) setSubsRead({ uid: user.uid, subs }); };
    (async () => {
      try {
        const snap = await get(ref(db, `quiz_submissions/${user.uid}`));
        settle(snap.exists() ? snap.val() : {});
      } catch (e) {
        settle({});
      }
    })();
    return () => { live = false; };
  }, [user?.uid]);

  const visible = (stories ?? []).filter(s => {
    if (!user || filter === 'all') return true;
    const sub = userSubs?.[s.slug];
    if (filter === 'unattempted') return !sub;
    if (filter === 'completed') return sub?.hardballPassed === true;
    return true;
  });

  const groups = inGroups(visible, { member: tierAtLeast(membership.tier, ARCHIVE_MIN_TIER), subs: userSubs, now: storiesRead.data?.at });

  const renderRow = (s) => {
    const sub = userSubs?.[s.slug];
    const locked = sub?.hardballPassed === false;
    const completed = sub?.hardballPassed === true;
    const userTier = completed ? (sub?.tier ?? null) : null;
    const scorePct = completed ? (sub?.totalPercent ?? null) : null;
    const reward = s.quiz?.scribblesReward ?? 50;
    const attempts = s.attempts;
    const catName = s.categoryName ?? CATEGORY_NAMES[s.category] ?? '';

    return (
      <a key={s.slug} href={`/stories/${s.slug}`}
        className="qzr"
        style={{
          // STORY-W1, ruling 324: the pill sits on the row, never on the cover.
          textDecoration: 'none',
          borderRadius: 10, background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.07)',
          transition: 'background 0.2s, border-color 0.2s',
        }}
        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(139,92,246,0.08)'; e.currentTarget.style.borderColor = 'rgba(139,92,246,0.25)'; }}
        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.07)'; }}
      >
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <CoverImage cover={s.cover} coverSizes={s.coverSizes} coverHash={s.coverHash} alt={s.title}
            width={56} height={72} sizes="56px" radius={6} style={{ display: 'block' }} />
        </div>
        <QuizPill hasQuiz={true} userTier={userTier} scorePct={scorePct}
          scribblesReward={reward} locked={locked} />

        <div className="qzr-body">
        <div className="qzr-words">
          <div className="qzr-title" style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff' }}>
            {s.title}
          </div>
          <div className="qzr-by">
            <span className="qzr-writer" style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>{s.author}</span>
            {catName && (
              <span className="qzr-cat" style={{
                fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.07em',
                textTransform: 'uppercase', padding: '0.1rem 0.4rem', borderRadius: 3,
                background: 'rgba(124,58,237,0.2)', color: '#c4b5fd',
              }}>
                {catName}
              </span>
            )}
          </div>
        </div>

        <div className="qzr-side">
          <div className="qzr-tries" style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)' }}>
            {attempts.toLocaleString()} {attempts === 1 ? 'attempt' : 'attempts'}
          </div>
          {!completed && !locked && (
            <div className="qzr-earn" style={{ fontSize: '0.7rem', color: '#a78bfa', fontWeight: 600 }}>
              +{reward} Scribbles
            </div>
          )}
        </div>
        </div>
      </a>
    );
  };

  return (
    <>
      <Navbar />
      <div style={{ minHeight: '100vh', background: '#0a0a0a', paddingTop: 68 }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '2.5rem 4%' }}>

          <div className="qzs-banner"><ProgramBanner inset={false} /></div>
          <style>{'.qzs-banner:not(:empty) { margin-bottom: 2rem; }' + ROW_CSS}</style>

          <div style={{ marginBottom: '2rem', visibility: hydrated ? 'visible' : 'hidden' }}>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#fff', margin: '0 0 0.4rem' }}>Quizzes</h1>
            <p style={{ fontSize: '0.88rem', color: 'rgba(255,255,255,0.45)', margin: 0 }}>
              Test your comprehension. Earn Scribbles.
            </p>
          </div>

          {user && (
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.75rem', flexWrap: 'wrap' }}>
              {['all', 'unattempted', 'completed'].map(f => (
                <button key={f} onClick={() => setFilter(f)} style={{
                  border: filter === f ? '1px solid rgba(167,139,250,0.6)' : '1px solid rgba(255,255,255,0.1)',
                  background: filter === f ? 'rgba(124,58,237,0.2)' : 'transparent',
                  color: filter === f ? '#c4b5fd' : 'rgba(255,255,255,0.45)',
                  borderRadius: 20, padding: '0.35rem 1rem',
                  fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                  letterSpacing: '0.04em', fontFamily: 'inherit',
                  transition: 'all 0.15s',
                }}>
                  {FILTER_LABELS[f]}
                </button>
              ))}
            </div>
          )}

          {storiesRead.phase === 'failed' && !storiesRead.data ? (
            <Unavailable kind={storiesRead.failure} onRetry={storiesRead.retry} refreshing={storiesRead.refreshing} subject="the quizzes" />
          ) : stories === null ? (
            <div data-quizzes-loading style={{ color: 'rgba(255,255,255,0.25)', fontSize: '0.88rem', textAlign: 'center', paddingTop: '3rem' }}>
              Loading…
            </div>
          ) : visible.length === 0 ? (
            <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: '0.88rem', textAlign: 'center', paddingTop: '3rem' }}>
              {filter === 'completed' ? 'No completed quizzes yet' :
               filter === 'unattempted' ? 'All quizzes attempted' :
               'No quizzes available'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {groups.first.map(renderRow)}
              {groups.archive.length > 0 && (
                <div data-quizzes-archive style={{ margin: groups.first.length ? '1.75rem 0 0.4rem' : '0 0 0.4rem' }}>
                  <h2 style={{ fontFamily: LABEL, fontSize: 11, lineHeight: '16px', letterSpacing: '0.24em', textTransform: 'uppercase', color: '#c9a84c', fontWeight: 400, margin: 0 }}>{ARCHIVE_QUIZZES.label}</h2>
                  <p style={{ fontSize: '0.88rem', color: 'rgba(255,255,255,0.45)', margin: '0.4rem 0 0' }}>{ARCHIVE_QUIZZES.line}</p>
                </div>
              )}
              {groups.archive.map(renderRow)}
            </div>
          )}

          {!user && stories !== null && stories.length > 0 && (
            <div style={{ textAlign: 'center', marginTop: '2.5rem' }}>
              <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: '0.85rem', marginBottom: '0.85rem' }}>
                Sign in to track your progress
              </p>
              <button onClick={() => setShowAuth(true)} style={{
                background: '#7c3aed', border: 'none', borderRadius: 6,
                padding: '0.6rem 1.5rem', color: '#fff', fontSize: '0.85rem',
                fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                Sign In
              </button>
            </div>
          )}

        </div>
      </div>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </>
  );
}
