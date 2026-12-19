'use client';

// GIFT-3 — /gifts, the reader's own page for gifts (ruling 18; the approved mock, part 6), in the house
// night style: the GIFT READY block when ?sent= is present (after paying: it waits on the status
// action), the month's free gifts for members, "Send a gift" from the reader's recently read giftable
// stories, and "Sent" with each gift's state and its link while unopened. Signed out: the site's
// sign-in. Founders only until GIFTS_LAUNCHED.

import { useEffect, useState } from 'react';
import AccountFrame, { AccountSkeleton } from '../components/AccountFrame';
import AuthModal from '../components/AuthModal';
import NotFound from '../not-found';
import { useAuth } from '../lib/AuthContext';
import { canUseGifts } from '../lib/giftsLaunch';
import { isGiftable } from '../lib/gifts';
import { GIFT_COPY as C, GIFT_INK as K, callGifts, monthLine, sentState, londonDate } from '../lib/giftUi';
import { ACCOUNT_COPY } from '../lib/accountPage';
import GiftReady, { LinkField, SERIF, CAPS } from '../components/gifts/GiftReady';
import GiftSheet from '../components/gifts/GiftSheet';

const RECENT = 8;
const SLOW_MS = 30_000;
const POLL_MS = 2_000;

const CSS = `
.gp-body { max-width: 740px; margin: 0 auto; padding: 1.5rem 1.5rem 7rem; box-sizing: border-box; color: #e6e0d6; }
.gp-title { font-family: ${SERIF}; font-size: clamp(1.9rem, 5vw, 2.4rem); font-weight: 400; color: #ffffff; line-height: 1.05; margin: 0; }
.gp-h2 { margin: 2.2rem 0 0.8rem; font-family: ${CAPS}; font-size: 12px; font-weight: 600; letter-spacing: 0.2em; color: #c9a84c; }
.gp-row { display: flex; align-items: center; gap: 0.9rem; padding: 0.8rem 1rem; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.07); border-radius: 10px; margin-bottom: 0.45rem; }
.gp-row-main { flex: 1; min-width: 0; }
.gp-row-title { margin: 0; font-family: ${SERIF}; font-size: 1.12rem; color: #f5f0e8; overflow-wrap: anywhere; }
.gp-row-sub { margin: 0.15rem 0 0; font-family: ${SERIF}; font-size: 0.95rem; color: #b3aca3; }
.gp-btn { flex-shrink: 0; min-height: 44px; padding: 0 1rem; background: transparent; color: #c9a84c; border: 1px solid rgba(201,168,76,0.55); border-radius: 8px; font-family: ${CAPS}; font-size: 12px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; }
.gp-btn:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }
.gp-signin { margin-top: 2rem; min-height: 44px; padding: 0.78rem 1.4rem; border-radius: 9px; background: #6b2fad; color: #fff; border: 1px solid #6b2fad; font-family: Inter, system-ui, sans-serif; font-size: 0.72rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; }
`;

function Page({ state, children }) {
  return (
    <AccountFrame>
      <title>{C.pageTitle}</title>
      <style>{CSS}</style>
      <main className="gp-body" data-gifts={state}>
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

/** After paying: wait on the status action until the payment's webhook has made the gift. */
// GIFT-4: the list was read before the payment made the gift, so on ready it is read again (onReady):
// without that the ready block's sentence ended "…keeps ." with no title.
function Sent({ user, giftId, titleFor, onReady }) {
  const [state, setState] = useState({ phase: 'waiting', slow: false });
  useEffect(() => {
    let off = false;
    const started = Date.now();
    const tick = async () => {
      try {
        const s = await callGifts(user, { action: 'status', giftId });
        if (off) return;
        if (s.state === 'ready' && s.link) { setState({ phase: 'ready', link: s.link }); onReady?.(); return; }
      } catch { /* keep waiting */ }
      if (off) return;
      setState((x) => ({ ...x, slow: Date.now() - started >= SLOW_MS }));
      setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { off = true; };
  }, [user, giftId]); // eslint-disable-line react-hooks/exhaustive-deps -- onReady is a fresh closure each render; one poll per gift
  if (state.phase === 'ready') return <div style={{ marginTop: 24 }}><GiftReady link={state.link} title={titleFor(giftId)} /></div>;
  return (
    <div data-gift-wrapping style={{ marginTop: 24 }}>
      <p style={{ margin: 0, fontFamily: SERIF, fontSize: 20, color: K.paper }}>{C.wrapping}</p>
      {state.slow && <p data-gift-slow style={{ margin: '8px 0 0', fontFamily: SERIF, fontSize: 16.5, color: K.soft }}>{C.slow}</p>}
    </div>
  );
}

export default function GiftsPage() {
  const { user, loading } = useAuth() || {};
  const uid = user?.uid || null;
  const [dismissed, setDismissed] = useState(false);
  const [data, setData] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [sentId, setSentId] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('sent');
    if (id && /^[A-Za-z0-9_-]{22}$/.test(id)) Promise.resolve().then(() => setSentId(id));
  }, []);
  useEffect(() => {
    if (!uid || !canUseGifts(uid)) return undefined;
    let off = false;
    Promise.all([
      callGifts(user, { action: 'allowance' }).catch(() => null),
      callGifts(user, { action: 'list' }).catch(() => ({ gifts: [] })),
      recentGiftable(uid).catch(() => []),
    ]).then(([allowance, list, recent]) => { if (!off) setData({ allowance, gifts: list.gifts || [], recent }); });
    return () => { off = true; };
  }, [uid, user, reload]);

  if (loading) return <Page state="loading"><AccountSkeleton /></Page>;
  if (!user) {
    return (
      <Page state="signed-out">
        <button type="button" className="gp-signin" data-gifts-signin onClick={() => setDismissed(false)}>{ACCOUNT_COPY.signIn}</button>
        {!dismissed && <AuthModal onClose={() => setDismissed(true)} />}
      </Page>
    );
  }
  if (!canUseGifts(uid)) return <NotFound />;
  if (!data) return <Page state="loading"><AccountSkeleton /></Page>;

  const a = data.allowance;
  const titleFor = (id) => data.gifts.find((g) => g.giftId === id)?.title || '';
  return (
    <Page state="ready">
      {sentId && <Sent user={user} giftId={sentId} titleFor={titleFor} onReady={() => setReload((n) => n + 1)} />}
      {a?.eligible && <p data-gifts-month style={{ margin: '1rem 0 0', fontFamily: SERIF, fontSize: 18, color: K.soft }}>{monthLine(a.left, a.cap, a.month)}</p>}

      <h2 className="gp-h2">{C.sendHeading.toUpperCase()}</h2>
      <div data-gifts-recent>
        {data.recent.map((s) => (
          <div key={s.slug} className="gp-row">
            <div className="gp-row-main">
              <p className="gp-row-title">{s.title}</p>
              {s.author && <p className="gp-row-sub">by {s.author}</p>}
            </div>
            <button type="button" className="gp-btn" onClick={() => setSheet(s)} data-gifts-gift={s.slug}>{C.giftButton}</button>
          </div>
        ))}
      </div>

      <h2 className="gp-h2">{C.sentHeading.toUpperCase()}</h2>
      <div data-gifts-sent>
        {data.gifts.length === 0 && <p data-gifts-empty style={{ margin: 0, fontFamily: SERIF, fontSize: 18, color: K.soft }}>{C.noneSent}</p>}
        {data.gifts.map((g) => (
          <div key={g.giftId} className="gp-row" data-gifts-row={g.state} style={{ flexDirection: g.link ? 'column' : 'row', alignItems: g.link ? 'stretch' : 'center' }}>
            <div className="gp-row-main">
              <p className="gp-row-title"><i>{g.title || '—'}</i></p>
              <p className="gp-row-sub">{londonDate(g.createdAt)} · {sentState(g)}</p>
            </div>
            {g.link && <LinkField link={g.link} />}
          </div>
        ))}
      </div>
      {sheet && <GiftSheet story={sheet} user={user} onClose={() => { setSheet(null); setReload((n) => n + 1); }} />}
    </Page>
  );
}
