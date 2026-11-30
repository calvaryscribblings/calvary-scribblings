'use client';
// QUIZ-2.1 — THE FOUNDER PREVIEW OF A QUIZ EDITION: the switch and the hooks. The policy (who, what,
// and the flag's path) is app/lib/editionPreviewPolicy.js.
//
// A founder turns it on in /admin (EditionPreviewToggle) and off there or from the pill it puts on
// every page (EditionPreviewPill), as with the archive preview. The flag is on the ACCOUNT, so it
// follows the founder to every device and browser they sign in on, the Home Screen copy included.
//
// It changes nothing for anyone else: the flag is read only for a founder uid (a reader's browser
// makes no extra read at all), and every surface asks previewEditionBoard, which answers null for
// anyone but a founder with it on.

import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import { isFounder } from './founders.js';
import { WINTER_2026 } from './leaderboards.js';
import { editionPreviewPath, editionPreviewOn, previewEditionBoard } from './editionPreviewPolicy.js';

// One subscription per founder uid, shared by every component on the page.
const state = { uid: null, stored: false, known: false, off: null, listeners: new Set() };
const emit = () => { for (const l of state.listeners) l(); };
let version = 0;
const bump = () => { version++; emit(); };

async function accountRef(uid) {
  const [{ ref }, { db }] = await Promise.all([import('firebase/database'), import('./firebaseCore.js')]);
  return ref(db, editionPreviewPath(uid));
}

function follow(uid) {
  if (state.uid === uid) return;
  if (state.off) { state.off(); state.off = null; }
  state.uid = uid; state.stored = false; state.known = !isFounder(uid);
  bump();
  if (!isFounder(uid)) return;
  let cancelled = false;
  state.off = () => { cancelled = true; };
  (async () => {
    try {
      const { onValue } = await import('firebase/database');
      const r = await accountRef(uid);
      if (cancelled) return;
      const unsub = onValue(r, (snap) => {
        if (state.uid !== uid) return;
        state.stored = snap.val() === true; state.known = true; bump();
      }, () => { if (state.uid === uid) { state.known = true; bump(); } });
      state.off = () => { cancelled = true; unsub(); };
    } catch { if (state.uid === uid) { state.known = true; bump(); } }
  })();
}

const subscribe = (l) => { state.listeners.add(l); return () => state.listeners.delete(l); };
const getVersion = () => version;
const serverVersion = () => 0;

/** { on, known } for this user: `known` once the account's value has arrived (or could not be read). */
export function useEditionPreviewState(user) {
  const uid = user?.uid || null;
  useSyncExternalStore(subscribe, getVersion, serverVersion);
  useEffect(() => { follow(uid); }, [uid]);
  const mine = state.uid === uid;
  return { on: mine && editionPreviewOn(uid, state.stored), known: !isFounder(uid) || (mine && state.known) };
}

/** Turn the edition preview on or off for this founder. Resolves once the account write has landed. */
export async function setEditionPreview(on, user) {
  const uid = user?.uid;
  if (!isFounder(uid)) return;
  const { set, remove } = await import('firebase/database');
  const r = await accountRef(uid);
  if (on) await set(r, true); else await remove(r);
}

// The clock, to the minute (the preview's opening day is today, London).
const MINUTE = 60000;
let bucket = -1, bucketedNow = 0;
const nowSnapshot = () => { const b = Math.floor(Date.now() / MINUTE); if (b !== bucket) { bucket = b; bucketedNow = b * MINUTE; } return bucketedNow; };
const noSubscribe = () => () => {};
const serverNow = () => 0;

/**
 * The edition a founder previews (app/lib/editionPreviewPolicy.js previewEditionBoard), or null for
 * everyone else and whenever the preview is off. `board` defaults to Winter 2026.
 */
export function useEditionPreviewBoard(board = WINTER_2026) {
  const { user } = useAuth() || {};
  const { on } = useEditionPreviewState(user);
  const now = useSyncExternalStore(noSubscribe, nowSnapshot, serverNow);
  if (!on || !now) return null;
  return previewEditionBoard(board, { uid: user?.uid, stored: true, now });
}
