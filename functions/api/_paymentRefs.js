// GIFT-2 — EACH PAYMENT REFERENCE COUNTS ONCE (Ikenna's ruling 23; docs/GIFTS.md). Underscore-
// prefixed, so Pages does not route it.
//
//   payment_refs/{sha256("<rail>:<ref>")} = { state: 'pending'|'done', kind, at, verdict? }
//
// Server-only: no rules entry, so no client can read or write it (the rules' root grants nothing).
// Keyed by a hash, so no payment reference is ever a database key, and none appears in a path.
//
// countOnce() runs a grant (a pass, a paid gift) AT MOST ONCE per reference:
//   1. the entry is read; 'done' → a replay, nothing happens
//   2. absent → claimed with claimOnce (_ledger.js: one conditional PUT, so of two deliveries at
//      once exactly one proceeds; the other is told to retry)
//   3. the grant runs; only then is the entry marked 'done'
// A grant that throws leaves the entry 'pending'. The provider retries; a pending entry older
// than STALE_MS is taken over (one conditional write) and the grant runs again. Every grant behind
// this is itself safe to run twice on the same reference (a pass checks its own ref, a gift is
// created once), so a takeover never doubles anything; it only finishes what a failure left.
//
// REFERENCES FROM BEFORE THE LEDGER. A reference paid before LEDGER_FROM_MS (when the ledger went
// live) has no entry, and the
// ledger cannot say whether it was granted. countOnce() hands it to `beforeLedger` instead of the
// grant: a pass whose reference is still the one on record is a plain replay (skipped); any other
// goes to a human (review), never silently extends a pass.

import { claimOnce } from './_ledger.js';
import { dbBase, FIREBASE_TIMEOUT_MS } from './bookstore/_lib.js';
import { MoneyTransientError } from './_money.js';

export const PAYMENT_REFS = 'payment_refs';
/**
 * The moment the ledger went live: GIFT-2 was first served at 08:46 UTC on 19 Dec 2026 (its deploy
 * record: 3e68b109 seen on /build.json at 08:46:35; the minute is used, so nothing served by the
 * ledger's code falls before it). A payment from before this has no entry and goes to beforeLedger.
 *
 * GIFT-2.1: GIFT-2 set this to 18:00 UTC, ten hours AFTER its own deploy, so every new pass paid in
 * between was "before the ledger" on its FIRST delivery, went to review and was marked done: the
 * reader paid and got no pass. It must never be later than the deploy that brought the ledger in.
 */
export const LEDGER_FROM_MS = Date.parse('2026-12-19T08:46:00Z');
export const STALE_MS = 10 * 60_000;

/** The entry's key: SHA-256 of "<rail>:<ref>", hex. */
export async function refKey(rail, ref) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${rail}:${ref}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Run `grant()` once for this reference. `paidAt` (ms) is when the payment was made, from the
 * provider's verified record; `beforeLedger()` decides a reference with no entry paid before the
 * ledger existed. Returns the grant's verdict, or { verdict: 'skipped' } for a replay.
 */
export async function countOnce(env, token, { rail, ref, kind, paidAt = null, now = Date.now(), label = 'payment_refs' }, grant, beforeLedger = null) {
  if (typeof ref !== 'string' || !ref) throw new Error('countOnce: ref is required');
  const url = `${dbBase(env)}/${PAYMENT_REFS}/${await refKey(rail, ref)}.json`;
  const auth = { Authorization: `Bearer ${token}` };
  const res = await fetch(url, { headers: { ...auth, 'X-Firebase-ETag': 'true' }, signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS) });
  if (!res.ok) throw new MoneyTransientError(`[${label}] ledger read failed: ${res.status}`);
  const entry = await res.json();
  const etag = res.headers.get('ETag');

  if (entry?.state === 'done') {
    console.log(`[${label}] ${kind} reference already counted — a replay, nothing changed`);
    return { verdict: 'skipped' };
  }
  if (!entry && Number.isFinite(paidAt) && paidAt < LEDGER_FROM_MS && beforeLedger) {
    const v = await beforeLedger();
    await mark(url, auth, { state: 'done', kind, at: now, verdict: v?.verdict || 'before_ledger' });
    return v;
  }
  if (!entry) {
    if (!(await claimOnce(url, auth, { state: 'pending', kind, at: now }))) {
      throw new MoneyTransientError(`[${label}] another delivery of this ${kind} reference is in flight`);
    }
  } else {
    // 'pending': a grant that failed, or one in flight now
    if (now - (Number(entry.at) || 0) < STALE_MS) throw new MoneyTransientError(`[${label}] this ${kind} reference is being counted`);
    const take = await fetch(url, {
      method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json', 'if-match': etag },
      body: JSON.stringify({ state: 'pending', kind, at: now }), signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
    });
    if (take.status === 412) throw new MoneyTransientError(`[${label}] this ${kind} reference was taken over`);
    if (!take.ok) throw new MoneyTransientError(`[${label}] ledger takeover failed: ${take.status}`);
  }
  const v = await grant();
  await mark(url, auth, { state: 'done', kind, at: now, verdict: v?.verdict || 'written' });
  return v;
}

/** Record a reference as counted without a grant (a refund that arrived first, or a refusal). */
export async function markCounted(env, token, { rail, ref, kind, verdict, now = Date.now() }) {
  const url = `${dbBase(env)}/${PAYMENT_REFS}/${await refKey(rail, ref)}.json`;
  await mark(url, { Authorization: `Bearer ${token}` }, { state: 'done', kind, at: now, verdict });
}

async function mark(url, auth, value) {
  const r = await fetch(url, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(value), signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS) });
  if (!r.ok) throw new MoneyTransientError(`ledger mark failed: ${r.status}`);
}
