'use client';

// FTO-1 — the hero button. Its state is heroState (app/lib/fiftyToOne.js), and in FTO-1 only the
// clock acts: count and control are absent until FTO-2 passes them in from its status Function.
//
// THE CLOCK TICKS IN THE BROWSER, so the button changes at 00:00 London on 5 January and again on
// 12 January with no deploy at that moment (a 00:00 change could not wait for one: nothing goes
// live between 19:30 and 00:00). It wakes on each minute boundary, not every 60 s from load, so it
// is never more than a moment late, and again whenever the tab comes back into view.
//
// THE PRERENDERED HTML carries the state at build time (`initial`, from the page), which is the
// server snapshot below, so hydration matches the HTML exactly. If the reader's clock says
// otherwise, React re-renders straight after hydration with the state their clock gives.

import { useSyncExternalStore } from 'react';
import { HERO_BUTTON, heroState } from '../lib/fiftyToOne.js';

function subscribe(onChange) {
  let timer = null;
  const arm = () => {
    timer = setTimeout(() => { onChange(); arm(); }, 60000 - (Date.now() % 60000) + 50);
  };
  arm();
  document.addEventListener('visibilitychange', onChange);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

export default function HeroButton({ initial, count = null, control = null }) {
  const state = useSyncExternalStore(
    subscribe,
    () => heroState({ now: Date.now(), count, control }),
    () => initial,
  );
  const { label, href } = HERO_BUTTON[state];
  return href
    ? <a className={`fto-btn fto-btn-${state}`} data-state={state} href={href}>{label}</a>
    : <p className={`fto-btn fto-btn-${state}`} data-state={state}>{label}</p>;
}
