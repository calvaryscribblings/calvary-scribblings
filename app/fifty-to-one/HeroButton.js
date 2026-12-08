'use client';

// FTO-1 — the hero button. Its state is heroState (app/lib/fiftyToOne.js).
//
// THE CLOCK TICKS IN THE BROWSER, so the button changes at 00:00 London on 5 January and again on
// 12 January with no deploy at that moment (a 00:00 change could not wait for one: nothing goes
// live between 19:30 and 00:00). It wakes on each minute boundary, not every 60 s from load, so it
// is never more than a moment late, and again whenever the tab comes back into view.
//
// FTO-2.2 — THE SWITCH AND THE CAP. /api/fifty-to-one/status says what the clock cannot: the admin
// switch, and whether entries are full (50 standing, or held closed after the 50th until Ikenna
// reopens). Never the count (ruling F9). It is asked on load, every five minutes and when the tab
// comes back; the clock still turns the button by itself between asks. If the status cannot be
// read, the button follows the clock alone, exactly as it did before FTO-2.2.
//
// THE PRERENDERED HTML carries the state at build time (`initial`, from the page), which is the
// server snapshot below, so hydration matches the HTML exactly. If the reader's clock or the status
// says otherwise, React re-renders straight after hydration with that state.

import { useSyncExternalStore } from 'react';
import { HERO_BUTTON, heroState } from '../lib/fiftyToOne.js';

const STATUS_URL = '/api/fifty-to-one/status';
const STATUS_EVERY_MS = 5 * 60_000;

// ── the status: a tiny external store, shared by every button on the page ──────────────────
let status = null;            // { control, full } once read; null means "the clock alone"
const listeners = new Set();
let statusTimer = null;

async function askStatus() {
  try {
    const res = await fetch(STATUS_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const j = await res.json();
    if (!j || !['auto', 'open', 'closed'].includes(j.control) || typeof j.full !== 'boolean') return;
    if (status && status.control === j.control && status.full === j.full) return;
    status = { control: j.control, full: j.full };
    for (const l of listeners) l();
  } catch {
    // The clock alone, until the next ask.
  }
}

function onVisible() { if (document.visibilityState === 'visible') askStatus(); }

function subscribeStatus(onChange) {
  listeners.add(onChange);
  if (listeners.size === 1) {
    askStatus();
    statusTimer = setInterval(askStatus, STATUS_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) {
      clearInterval(statusTimer);
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}
const statusSnapshot = () => status;
const noStatus = () => null;

// ── the clock ──────────────────────────────────────────────────────────────────────────────
function subscribeClock(onChange) {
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

export default function HeroButton({ initial }) {
  const s = useSyncExternalStore(subscribeStatus, statusSnapshot, noStatus);
  const state = useSyncExternalStore(
    subscribeClock,
    () => heroState({ now: Date.now(), control: s?.control ?? null, latched: s?.full === true }),
    () => initial,
  );
  const { label, href } = HERO_BUTTON[state];
  return href
    ? <a className={`fto-btn fto-btn-${state}`} data-state={state} href={href}>{label}</a>
    : <p className={`fto-btn fto-btn-${state}`} data-state={state}>{label}</p>;
}
