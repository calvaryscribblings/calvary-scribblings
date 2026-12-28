'use client';

// MKT-1 — SHARE, on the story page: at the end of the button row on a tablet or computer, the icon
// alone at the right of the back link on a phone, and ‘Share this story’ at the foot of the page. The
// same capsule as Save and Gift (app/lib/storyPills.js).
//
// Where the device has a share sheet it opens, with the title and the link. Elsewhere the link is
// copied. The answer is a small note beside the button, so nothing in the row moves: "Link copied."
// for 1.6 seconds, as the gift link's (GiftReady.js); a failed copy for 4, being longer and worth
// acting on.

import { useEffect, useRef, useState } from 'react';
import { storyShareUrl } from '../lib/storyMeta';
import { ShareIcon, TickIcon } from './gifts/GiftIcons';

export const SHARE_COPY = {
  pill: 'Share',
  full: 'Share this story',
  copied: 'Link copied.',
  failed: 'Couldn’t copy the link.',
};
const SHOWN_MS = { copied: 1600, failed: 4000 };

/** `variant`: 'pill' (the row), 'icon' (a phone's top line) or 'end' (the foot of the page). */
export default function ShareStory({ slug, title, variant }) {
  const [state, setState] = useState('idle');          // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const say = (s) => { clearTimeout(timer.current); setState(s); timer.current = setTimeout(() => setState('idle'), SHOWN_MS[s]); };
  const share = async () => {
    const url = storyShareUrl(slug);
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title, url }); return; } catch (err) {
        if (err?.name === 'AbortError' || err?.name === 'InvalidStateError') return;   // closed, or already open
      }
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(url);
      say('copied');
    } catch { say('failed'); }
  };

  return (
    <span className={`sp-share sp-share-${variant}`} data-share={variant}>
      <button type="button" className={`sp-pill${variant === 'icon' ? ' sp-round' : ''}`} aria-label={SHARE_COPY.full} onClick={share}>
        {state === 'copied' ? <TickIcon size={16} /> : <ShareIcon size={16} />}
        {variant === 'pill' && SHARE_COPY.pill}
        {variant === 'end' && SHARE_COPY.full}
      </button>
      <span role="status" className="sp-note-at">{state !== 'idle' && <span className="sp-note" data-share-note={state}>{SHARE_COPY[state]}</span>}</span>
    </span>
  );
}
