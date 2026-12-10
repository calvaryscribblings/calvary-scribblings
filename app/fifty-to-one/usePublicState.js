'use client';

// FTO-2.3 — the state of entries as the PUBLIC sees it, shared by the hero button and the entry
// section, so the two can never disagree.
//
//   · THE CLOCK ticks in the browser, waking on each minute boundary and when the tab returns, so
//     the page turns at 00:00 London with no deploy (nothing goes live 19:30–00:00).
//   · THE STATUS (/api/fifty-to-one/status) adds what the clock can't know: the admin switch,
//     whether entries are full (never a count, F9), and whether the full rules are published.
//     Asked on load, every five minutes and when the tab returns. If it can't be read, the clock
//     alone decides, with the rules published as the build's RULES_VERSION says (FTO-2.7).
//   · entryState never answers "open" while the rules are unpublished (Ikenna, FTO-2.3).
//
// The server snapshot is the state at build time, so hydration matches the prerendered HTML.

import { useSyncExternalStore } from 'react';
import { entryState } from '../lib/fiftyToOne.js';
import { RULES_VERSION } from '../lib/fiftyToOneEntry.js';

const STATUS_URL = '/api/fifty-to-one/status';
const STATUS_EVERY_MS = 5 * 60_000;

let status = null;            // { control, full, rules, reopened } once read; null means "the clock alone"
const listeners = new Set();
let statusTimer = null;

async function askStatus() {
  try {
    const res = await fetch(STATUS_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const j = await res.json();
    if (!j || !['auto', 'open', 'closed'].includes(j.control) || typeof j.full !== 'boolean') return;
    // FTO-2.6: 'open' is gone from the switch (rule 5.3); an old answer's 'open' reads as 'auto'.
    const next = { control: j.control === 'closed' ? 'closed' : 'auto', full: j.full, rules: j.rules === true, reopened: j.reopened === true };
    if (status && status.control === next.control && status.full === next.full && status.rules === next.rules && status.reopened === next.reopened) return;
    status = next;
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

function subscribeClock(onChange) {
  let timer = null;
  const arm = () => { timer = setTimeout(() => { onChange(); arm(); }, 60000 - (Date.now() % 60000) + 50); };
  arm();
  document.addEventListener('visibilitychange', onChange);
  return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onChange); };
}

const statusSnapshot = () => status;
const noStatus = () => null;

/** 'soon' | 'open' | 'closed' | 'full', as the public sees it now. `initial` is the build's. */
export function usePublicState(initial) {
  const s = useSyncExternalStore(subscribeStatus, statusSnapshot, noStatus);
  return useSyncExternalStore(
    subscribeClock,
    // FTO-2.7: without a status, the build's own RULES_VERSION says whether the rules are published
    () => entryState({ now: Date.now(), control: s?.control ?? null, latched: s?.full === true, rulesPublished: s ? s.rules === true : RULES_VERSION !== null }),
    () => initial,
  );
}

/**
 * FTO-2.6 — true while entries are open after a reopen (rule 5.3), from the status's yes or no.
 * The hero shows REOPENED_LINE only when this AND its own state say open.
 */
export function useReopened() {
  const s = useSyncExternalStore(subscribeStatus, statusSnapshot, noStatus);
  return s?.reopened === true;
}

/** The window has opened by the clock (the closed card says "closed at 23:59 on 11 January"). */
export function useWindowOpened(opensMs, initial = false) {
  return useSyncExternalStore(subscribeClock, () => Date.now() >= opensMs, () => initial);
}
