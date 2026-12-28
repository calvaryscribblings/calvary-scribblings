// MKT-1 — the browser half of where readers come from (the decisions are in sources.js).
//
// On the reader's device ONLY after Accept on the cookie notice. Until then it is held in this module,
// for as long as the page lives, and in the address, which the next page reads as its referrer.
// Nothing here is ever waited for by a sign-up, and nothing here can throw into one.
import { CONSENT_EVENT, hasConsent } from './cookieConsent';
import { db } from './firebase';
import { keepFirst, readArrival } from './sources';

export const SOURCE_KEY = 'cs_source';
let held = null, asking = false, started = false;

const stored = () => { try { return hasConsent() ? JSON.parse(localStorage.getItem(SOURCE_KEY)) : null; } catch { return null; } };
function store() {
  if (asking || !hasConsent()) return;
  try { if (held) localStorage.setItem(SOURCE_KEY, JSON.stringify(held)); else localStorage.removeItem(SOURCE_KEY); } catch { /* storage refused: it lives in the page */ }
}

/** One anonymous count. False only when the server says it doesn't know the label. */
async function count(label) {
  try {
    const res = await fetch('/api/arrive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ via: label }), keepalive: true, signal: AbortSignal.timeout(10000) });
    return !(res.ok && (await res.json()).known === false);
  } catch { return true; }   // not known to be wrong: the record's own rule decides
}

/** Once per page load (components/ArrivalWatch.js). */
export async function noteArrival() {
  if (started) return;
  started = true;
  window.addEventListener(CONSENT_EVENT, store);
  const seen = readArrival({ href: location.href, referrer: document.referrer, origin: location.origin });
  const before = stored();
  held = keepFirst(before, seen);
  // a reload, or the back button, is the same visit
  const again = ['reload', 'back_forward'].includes(performance.getEntriesByType?.('navigation')?.[0]?.type);
  if (seen.arrived && !again) {
    asking = true;
    const known = await count(seen.label);
    asking = false;
    if (!known && held?.label === seen.label && before?.label !== seen.label) held = keepFirst(before, { site: seen.site });
  }
  store();
}

const WEEK = 7 * 86400000;
/**
 * The account is complete: keep how its reader got here. Its own write, made once (the rules refuse a
 * second), never awaited. An account more than a week old finishing its profile is not a new arrival.
 */
export async function recordSource(user) {
  try {
    if (!user?.uid || Date.now() - Date.parse(user.metadata?.creationTime) > WEEK) return;
    const from = location.pathname.replace(/\/$/, '') === '/gift' ? { label: 'gift' } : held;
    const { ref, set } = await import('firebase/database');
    const write = (rec) => set(ref(db, `signup_sources/${user.uid}`), { ...rec, at: Date.now() }).then(() => true, () => false);
    // a label nobody made is refused by the rules, and is ignored: the account is still counted
    const done = (from?.label && await write({ label: from.label })) || await write({ site: from?.site || 'unknown' });
    if (done) { held = null; store(); }
  } catch { /* the sign-up is already done, and stays done */ }
}
