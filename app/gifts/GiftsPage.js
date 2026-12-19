'use client';

// GIFT-3 — /gifts, the reader's own page for gifts (ruling 18). Signed out: the site's sign-in. Founders
// only until GIFTS_LAUNCHED.
//
// GIFT-5c (Claude's v2 mock, approved 19 Dec 2026). The page stays on the account pages' ground with its
// tab bar, as /account and /settings do (a ruled divergence from the sheet's and /gift's night ground;
// docs/GIFTS.md). Every part loads, fails and retries on its own:
//   · loading: skeletons in the page's real shape (the month line, five pips, the renewal, two Send rows,
//     one Sent row);
//   · members: the month's free gifts in words at 18, a gift glyph per gift (gold left, 30% used), and
//     the renewal at 16;
//   · rows in both lists: the story's own 40×60 cover, the title at 18, 'by …' at 16 italic. Send rows end
//     in a Gift capsule; Sent rows show the date and a status with a dot (waiting gold, opened sage,
//     withdrawn stone), and a waiting gift keeps its link, Copy and Share;
//   · no recent reads: a card that says where gifts start, with Find a story;
//   · "You haven't sent a gift yet." only when the list truly answered empty; a list, an allowance or a
//     recent-reads read that failed says so in its own block, with Try again;
//   · after paying (?sent=): a card with a turning ring; after 30s the longer line; polling every 2s for
//     2 minutes, then it stops and offers Check again; a withdrawn gift ends the wait; ready cross-fades in.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AccountFrame, { AccountSkeleton } from '../components/AccountFrame';
import AuthModal from '../components/AuthModal';
import NotFound from '../not-found';
import { useAuth } from '../lib/AuthContext';
import { canUseGifts } from '../lib/giftsLaunch';
import { isGiftable } from '../lib/gifts';
import { GIFT_COPY as C, callGifts, freeLeftLine, renewShort, sentState, londonDate } from '../lib/giftUi';
import { ACCOUNT_COPY } from '../lib/accountPage';
import { MOTION } from '../lib/giftLook';
import GiftReady, { LinkBlock, Ring } from '../components/gifts/GiftReady';
import GiftSheet from '../components/gifts/GiftSheet';
import GiftStyle from '../components/gifts/GiftStyle';
import { GiftIcon, AlertIcon } from '../components/gifts/GiftIcons';

const RECENT = 8;
const SLOW_MS = 30_000;
const POLL_MS = 2_000;
const STOP_MS = 120_000;

const CSS = `
.gp-body { max-width: 740px; margin: 0 auto; padding: 24px 24px 112px; box-sizing: border-box; }
.gp-title { margin: 0; font-size: 36px; line-height: 40px; font-weight: 400; color: #f5f0e8; }
.gp-h2 { margin: 48px 0 16px; }
.gp-row { display: flex; align-items: center; gap: 16px; padding: 16px; margin-bottom: 8px; }
.gp-row[data-has-link] { flex-wrap: wrap; }
.gp-cover { width: 40px; height: 60px; flex-shrink: 0; object-fit: cover; border-radius: 4px; background: #1c1730; box-shadow: 0 6px 14px -8px rgba(0,0,0,0.8); }
.gp-row-main { flex: 1; min-width: 0; }
.gp-row-title { margin: 0; font-size: 18px; line-height: 24px; font-weight: 600; color: #f5f0e8; overflow-wrap: anywhere; }
.gp-row-sub { margin: 0; font-size: 16px; line-height: 24px; font-style: italic; color: #cfc6b6; }
.gp-status { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 4px 0 0; font-size: 16px; line-height: 24px; }
.gp-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.gp-cap { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 16px 0 13px; flex-shrink: 0; box-sizing: border-box;
  border: 1px solid rgba(201,168,76,0.5); border-radius: 999px; background: transparent; color: #c9a84c; font-family: inherit; font-weight: 600; font-size: 16px; cursor: pointer;
  transition: background-color ${MOTION.press}ms linear, transform ${MOTION.press}ms ${MOTION.arrive}; }
.gp-cap::before { content: ''; position: absolute; inset: -5px -1px; }
@media (hover: hover) and (pointer: fine) { .gp-cap:hover { background: rgba(201,168,76,0.08); } }
.gp-cap:active { background: rgba(201,168,76,0.14); transform: scale(0.97); }
.gp-cap:focus-visible { outline: 2px solid #f5f0e8; outline-offset: 3px; }
.gp-pips { display: flex; gap: 8px; margin: 8px 0; color: #c9a84c; }
.gp-signin { margin-top: 32px; }
.gp-block { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
@media (prefers-reduced-motion: reduce) { .gp-cap:active { transform: none; } }
`;

function Page({ state, children }) {
  return (
    <AccountFrame>
      <title>{C.pageTitle}</title>
      <GiftStyle />
      <style>{CSS}</style>
      <main className="gp-body g-root" data-gifts={state}>
        <h1 className="gp-title">{C.pageTitle}</h1>
        {children}
      </main>
    </AccountFrame>
  );
}

async function recentGiftable(uid) {
  const { db } = await import('../lib/firebaseCore');
  const { ref, get } = await import('firebase/database');
  const pos = (await get(ref(db, `reading_position/${uid}/stories`))).val() || {};
  const slugs = Object.entries(pos).sort((a, b) => (Number(b[1]?.updatedAt) || 0) - (Number(a[1]?.updatedAt) || 0)).map(([s]) => s).slice(0, RECENT * 2);
  const recs = await Promise.all(slugs.map(async (slug) => [slug, (await get(ref(db, `cms_stories_index/${slug}`))).val()]));
  return recs.filter(([, r]) => r && isGiftable(r)).slice(0, RECENT)
    .map(([slug, r]) => ({ slug, title: r.title, author: r.author, cover: r.coverSmall || r.cover || null, kind: [r.category, r.subcategory].filter(Boolean).join(' · ') }));
}

/** A read of its own: { data, failed, retry }. data null while loading. */
function useRead(load, deps) {
  const [state, setState] = useState({ data: null, failed: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!load) return undefined;
    let off = false;
    // a refresh keeps what is showing (no skeleton flash); a retry after a failure shows the skeleton
    Promise.resolve().then(() => { if (!off) setState((x) => ({ data: x.data, failed: false })); });
    load().then((d) => { if (!off) setState({ data: d, failed: false }); }).catch(() => { if (!off) setState({ data: null, failed: true }); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is a fresh closure; deps name what it reads
  }, [...deps, n]);
  return { ...state, retry: useCallback(() => setN((x) => x + 1), []) };
}

function Failed({ words, onRetry, at }) {
  return (
    <div className="gp-block g-swap" data-gifts-failed={at}>
      <p className="g-notice" role="alert" style={{ margin: 0 }}><AlertIcon size={18} />{words}</p>
      <button type="button" className="g-btn2" onClick={onRetry} data-gifts-retry={at}>{C.tryAgain}</button>
    </div>
  );
}

const Cover = ({ src }) => (src
  // eslint-disable-next-line @next/next/no-img-element -- a 40×60 cover; the export has no image optimiser
  ? <img src={src} alt="" width={40} height={60} className="gp-cover" />
  : <span className="gp-cover" aria-hidden="true" />);

function SkeletonRow({ capsule = false }) {
  return (
    <div className="gp-row g-card" aria-hidden="true">
      <span className="gp-cover g-skel" />
      <div className="gp-row-main">
        <div className="g-skel" style={{ height: 16, width: '55%' }} />
        <div className="g-skel" style={{ height: 14, width: '35%', marginTop: 8 }} />
      </div>
      {capsule && <span className="g-skel" style={{ width: 72, height: 36, borderRadius: 999 }} />}
    </div>
  );
}

/** The month's free gifts: the line, a glyph per gift, the renewal. */
function Month({ a }) {
  return (
    <div data-gifts-month-block style={{ marginTop: 16 }}>
      <p data-gifts-month className="g-t18 g-soft" style={{ margin: 0 }}>{freeLeftLine(a.left, a.cap)}</p>
      <div className="gp-pips" role="img" aria-label={`${a.left} of ${a.cap} left`} data-gifts-pips>
        {Array.from({ length: a.cap }, (_, i) => (
          <span key={i} data-pip={i < a.left ? 'left' : 'used'} style={{ opacity: i < a.left ? 1 : 0.3, display: 'inline-flex' }}><GiftIcon size={18} /></span>
        ))}
      </div>
      <p className="g-t16 g-quiet" style={{ margin: 0 }} data-gifts-renew>{renewShort(a.month)}</p>
    </div>
  );
}

/** After paying: the wait for the payment's webhook to make the gift. */
function Sent({ user, giftId, titleFor, onReady }) {
  const [s, setS] = useState({ phase: 'waiting', slow: false });
  const [round, setRound] = useState(0);
  const timer = useRef(null);
  useEffect(() => {
    let off = false;
    const started = Date.now();
    const tick = async () => {
      try {
        const r = await callGifts(user, { action: 'status', giftId });
        if (off) return;
        if (r.state === 'ready' && r.link) { setS({ phase: 'ready', link: r.link }); onReady?.(); return; }
        if (r.state === 'cancelled') { setS({ phase: 'cancelled' }); return; }
      } catch { /* keep waiting, until the wait stops */ }
      if (off) return;
      const waited = Date.now() - started;
      if (waited >= STOP_MS) { setS({ phase: 'stopped' }); return; }
      setS((x) => ({ ...x, phase: 'waiting', slow: waited >= SLOW_MS }));
      timer.current = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { off = true; clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onReady is a fresh closure each render; one wait per round
  }, [user, giftId, round]);
  if (s.phase === 'ready') return <div className="g-card" style={{ marginTop: 24, padding: 24 }}><GiftReady link={s.link} title={titleFor(giftId)} /></div>;
  const card = (children, state) => (
    <div data-gift-wrapping={state} className="g-card g-swap" style={{ marginTop: 24, padding: 24, display: 'flex', gap: 16, alignItems: 'flex-start' }}>
      <Ring size={56} turning={state === 'waiting'} />
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
  if (s.phase === 'cancelled') return card(<p className="g-t20 g-paper" style={{ margin: '14px 0 0' }}>{C.withdrawn}</p>, 'cancelled');
  if (s.phase === 'stopped') {
    return card(<>
      <p className="g-t20 g-paper" style={{ margin: 0 }}>{C.wrapping}</p>
      <p className="g-t16 g-soft" style={{ margin: '8px 0 0' }} data-gift-stopped>{C.stillWrapping}</p>
      <button type="button" className="g-btn2" style={{ marginTop: 16 }} onClick={() => { setS({ phase: 'waiting', slow: false }); setRound((n) => n + 1); }} data-gift-check-again>{C.checkAgain}</button>
    </>, 'stopped');
  }
  return card(<>
    <p className="g-t20 g-paper" style={{ margin: 0 }}>{C.wrapping}</p>
    <p className="g-t16 g-soft" style={{ margin: '8px 0 0' }}>{s.slow ? <span data-gift-slow>{C.slow}</span> : C.paid}</p>
  </>, 'waiting');
}

export default function GiftsPage() {
  const { user, loading } = useAuth() || {};
  const uid = user?.uid || null;
  const may = !!uid && canUseGifts(uid);
  const [dismissed, setDismissed] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [sentId, setSentId] = useState(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('sent');
    if (id && /^[A-Za-z0-9_-]{22}$/.test(id)) Promise.resolve().then(() => setSentId(id));
  }, []);
  const allowance = useRead(may ? () => callGifts(user, { action: 'allowance' }) : null, [uid]);
  const list = useRead(may ? () => callGifts(user, { action: 'list' }).then((r) => (Array.isArray(r?.gifts) ? r.gifts : Promise.reject(new Error('shape')))) : null, [uid]);
  const recent = useRead(may ? () => recentGiftable(uid) : null, [uid]);

  if (loading) return <Page state="loading"><AccountSkeleton /></Page>;
  if (!user) {
    return (
      <Page state="signed-out">
        <button type="button" className="g-btn2 gp-signin" data-gifts-signin onClick={() => setDismissed(false)}>{ACCOUNT_COPY.signIn}</button>
        {!dismissed && <AuthModal onClose={() => setDismissed(true)} />}
      </Page>
    );
  }
  if (!may) return <NotFound />;

  const a = allowance.data;
  const anyLoading = (!a && !allowance.failed) || (!list.data && !list.failed) || (!recent.data && !recent.failed);
  const titleFor = (id) => list.data?.find((g) => g.giftId === id)?.title || '';
  return (
    <Page state={anyLoading ? 'loading' : 'ready'}>
      {sentId && <Sent user={user} giftId={sentId} titleFor={titleFor} onReady={list.retry} />}

      {/* the month's free gifts */}
      {allowance.failed ? <div style={{ marginTop: 16 }}><Failed at="allowance" words={C.allowanceFailed} onRetry={allowance.retry} /></div>
        : !a ? (
          <div aria-hidden="true" data-gifts-skeleton="month" style={{ marginTop: 16 }}>
            <div className="g-skel" style={{ height: 18, width: '62%' }} />
            <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>{Array.from({ length: 5 }, (_, i) => <span key={i} className="g-skel" style={{ width: 18, height: 18, borderRadius: 4 }} />)}</div>
            <div className="g-skel" style={{ height: 14, width: '34%' }} />
          </div>
        ) : a.eligible ? <Month a={a} /> : null}

      <h2 className="g-label gp-h2">{C.sendHeading.toUpperCase()}</h2>
      <div data-gifts-recent>
        {recent.failed ? <Failed at="recent" words={C.recentFailed} onRetry={recent.retry} />
          : !recent.data ? <><SkeletonRow capsule /><SkeletonRow capsule /></>
            : recent.data.length === 0 ? (
              <div className="g-card g-swap" data-gifts-no-recent style={{ padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16 }}>
                <Ring size={48} />
                <div>
                  <p className="g-t20 g-paper" style={{ margin: 0 }}>{C.noRecentTitle}</p>
                  <p className="g-t16 g-soft" style={{ margin: '8px 0 0' }}>{C.noRecentBody}</p>
                </div>
                <Link href="/search" className="g-btn2" data-gifts-find>{C.findStory}</Link>
              </div>
            ) : recent.data.map((s) => (
              <div key={s.slug} className="gp-row g-card g-swap">
                <Cover src={s.cover} />
                <div className="gp-row-main">
                  <p className="gp-row-title">{s.title}</p>
                  {s.author && <p className="gp-row-sub">by {s.author}</p>}
                </div>
                <button type="button" className="gp-cap" onClick={() => setSheet(s)} data-gifts-gift={s.slug}><GiftIcon size={16} />{C.giftButton}</button>
              </div>
            ))}
      </div>

      <h2 className="g-label gp-h2">{C.sentHeading.toUpperCase()}</h2>
      <div data-gifts-sent>
        {list.failed ? <Failed at="list" words={C.listFailed} onRetry={list.retry} />
          : !list.data ? <SkeletonRow />
            : list.data.length === 0 ? <p data-gifts-empty className="g-t18 g-soft" style={{ margin: 0 }}>{C.noneSent}</p>
              : list.data.map((g) => {
                const dot = g.state === 'opened' ? '#9cc0a4' : g.state === 'cancelled' ? '#6d675f' : '#c9a84c';
                return (
                  <div key={g.giftId} className="gp-row g-card g-swap" data-gifts-row={g.state} data-has-link={g.link ? '' : undefined}>
                    <Cover src={g.cover} />
                    <div className="gp-row-main">
                      <p className="gp-row-title">{g.title || '—'}</p>
                      {g.author && <p className="gp-row-sub">by {g.author}</p>}
                      <p className="gp-status">
                        <span className="g-quiet">{londonDate(g.createdAt)}</span>
                        <span aria-hidden="true" className="g-quiet">·</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} className="g-soft" data-gifts-state={g.state}>
                          <span className="gp-dot" aria-hidden="true" style={{ background: dot }} />{sentState(g)}
                        </span>
                      </p>
                    </div>
                    {g.link && <div style={{ flexBasis: '100%' }}><LinkBlock link={g.link} /></div>}
                  </div>
                );
              })}
      </div>
      {sheet && <GiftSheet story={sheet} user={user} onClose={() => { setSheet(null); list.retry(); allowance.retry(); }} />}
    </Page>
  );
}
