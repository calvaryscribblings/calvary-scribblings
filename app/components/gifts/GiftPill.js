'use client';

// GIFT-3 — "Gift this story", after Save for offline in the story page's back-link row: the same ink
// gold pill (ruling 13) with a 12px gift glyph. Only on a giftable story (live, can lock in the
// archive). Until GIFTS_LAUNCHED, founders only. Signed out (after launch), it opens the site's
// sign-in first. Opens the sheet; focus comes back here when the sheet closes.

import { useRef, useState } from 'react';
import { isGiftable, canUseGifts, GIFTS_LAUNCHED } from '../../lib/gifts';
import { GIFT_COPY as C } from '../../lib/giftUi';
import { STORY_PILL, INK_GOLD_WASH } from '../../lib/storyPills';
import { GiftGlyph } from './GiftReady';
import GiftSheet from './GiftSheet';

export default function GiftPill({ story, sheetStory, user, onSignIn }) {
  const pill = useRef(null);
  const [open, setOpen] = useState(false);
  if (!isGiftable(story)) return null;
  if (user ? !canUseGifts(user.uid) : !GIFTS_LAUNCHED) return null;
  const close = () => { setOpen(false); requestAnimationFrame(() => pill.current?.focus()); };
  return (
    <>
      <button ref={pill} type="button" data-gift-pill style={STORY_PILL}
        aria-haspopup="dialog" aria-expanded={open}
        onClick={() => (user ? setOpen(true) : onSignIn?.())}
        onMouseEnter={(e) => { e.currentTarget.style.background = INK_GOLD_WASH; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
        <GiftGlyph size={12} stroke={1.6} />{C.pill}
      </button>
      {open && <GiftSheet story={sheetStory} user={user} onClose={close} />}
    </>
  );
}
