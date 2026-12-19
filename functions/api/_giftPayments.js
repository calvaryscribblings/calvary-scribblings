// GIFT-2 — paid gifts after the money moves (docs/GIFTS.md; Ikenna's rulings of 19 Dec 2026).
// Underscore-prefixed, so Pages does not route it. Called by the membership Stripe webhook
// (functions/api/membership/stripe-webhook.js) and the one Paystack webhook
// (functions/api/bookstore/paystack-webhook.js, which hands every gf. reference here first).
//
//   grantPaidGift   the payment confirmed at the exact amount and currency → the gift, ready
//   cancelPaidGift  a full refund or a dispute → an unopened gift cancelled; an opened one kept
//
// THE GIFT IS MADE BY THE PAYMENT, from the payment's own metadata (set by /api/gifts checkout from
// a verified idToken and the server's catalogue): an abandoned checkout leaves nothing behind. Each
// reference counts once (functions/api/_paymentRefs.js), and the gift is created create-only, so a
// redelivered event can never make a second gift or touch an opened one.
//
// ⚠ NEVER GATE THIS ON GIFTS_ON_SALE. The switch lives at checkout; a payment that arrives means
// money has moved, and the sender gets what they paid for (the passes' ruling, 23 Sep 2026).
//
// Logs carry outcome codes only. A verdict a human must see carries its detail in `why`, which
// settleWebhook records privately (ops/money_failures) and emails; it is never a log line.

import { dbBase, FIREBASE_TIMEOUT_MS, PROVIDER_TIMEOUT_MS } from './bookstore/_lib.js';
import { MoneyTransientError } from './_money.js';
import { countOnce, markCounted } from './_paymentRefs.js';
import { isId } from '../../app/lib/ids.js';
import { GIFT_PATHS, cleanNote, giftPaidRight, parseGiftReference } from '../../app/lib/gifts.js';

const LABEL = 'gifts/payment';

function db(env, token) {
  const url = (p) => `${dbBase(env)}/${p}.json`;
  const auth = { Authorization: `Bearer ${token}` };
  const signal = () => AbortSignal.timeout(FIREBASE_TIMEOUT_MS);
  return {
    async get(path) {
      const r = await fetch(url(path), { headers: { ...auth, 'X-Firebase-ETag': 'true' }, signal: signal() });
      if (!r.ok) throw new MoneyTransientError(`${LABEL}: read ${r.status}`);
      return { value: await r.json(), etag: r.headers.get('ETag') };
    },
    async putIf(path, value, etag) {
      const r = await fetch(url(path), { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json', 'if-match': etag }, body: JSON.stringify(value), signal: signal() });
      if (r.status === 412) return false;
      if (!r.ok) throw new MoneyTransientError(`${LABEL}: write ${r.status}`);
      return true;
    },
    async patch(u) {
      const r = await fetch(url(''), { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(u), signal: signal() });
      if (!r.ok) throw new MoneyTransientError(`${LABEL}: patch ${r.status}`);
    },
  };
}

/**
 * A payment for a gift, CONFIRMED: `amount` and `currency` are the provider's record of what was
 * paid. Refused (review, nothing made) unless they match the catalogue exactly.
 *   meta: { uid, giftId, slug, note }   from the payment's own metadata
 *   pay:  { rail, ref, pi?, amount, currency, paidAt }
 */
export async function grantPaidGift(env, token, meta, pay, now = Date.now()) {
  const { uid, giftId, slug } = meta || {};
  if (!isId('uid', uid) || !isId('giftId', giftId) || !isId('slug', slug)) {
    return { verdict: 'review', ref: pay.ref, why: `${LABEL}: a paid gift (${pay.rail} ${pay.ref}) carries no usable sender, gift id or story. Nothing made — refund it, or make the gift by hand.` };
  }
  if (!giftPaidRight(pay.amount, pay.currency)) {
    console.error(`[${LABEL}] REFUSED: a gift paid the wrong amount or currency on ${pay.rail} — nothing made`);
    return { verdict: 'review', uid, ref: pay.ref, why: `${LABEL}: gift ${giftId} paid ${pay.amount} ${String(pay.currency || '—').toUpperCase()} on ${pay.rail} (${pay.ref}); the price is the day pass's. NOT made — resolve by hand.` };
  }
  const note = cleanNote(meta.note) || '';
  return countOnce(env, token, { rail: pay.rail, ref: pay.ref, kind: 'gift', paidAt: pay.paidAt, now, label: LABEL }, async () => {
    const d = db(env, token);
    const gift = {
      slug, from: uid, kind: 'paid', state: 'ready', createdAt: pay.paidAt || now, readyAt: now,
      payment: { rail: pay.rail, ref: pay.ref, currency: String(pay.currency).toLowerCase(), amount: Number(pay.amount), ...(pay.pi ? { pi: pay.pi } : {}) },
      ...(note ? { note } : {}),
    };
    if (!(await d.putIf(GIFT_PATHS.gift(giftId), gift, 'null_etag'))) {
      console.log(`[${LABEL}] gift already made — nothing changed`);
      return { verdict: 'skipped' };
    }
    await d.patch({ [GIFT_PATHS.sent(uid, giftId)]: { slug, kind: 'paid', at: pay.paidAt || now, state: 'ready', ...(note ? { note } : {}) } });
    console.log(`[${LABEL}] paid gift ready (${pay.rail})`);
    return { verdict: 'written' };
  });
}

/**
 * A full refund or a dispute on a gift's payment (rulings of 19 Dec 2026): an unopened gift is
 * cancelled; an opened one stays with its reader. A partial refund is the caller's to keep.
 * `grantRef` is the reference the grant counts under (the session id on Stripe), so a refund that
 * arrives before its grant can make sure the grant never lands.
 */
export async function cancelPaidGift(env, token, { giftId, rail, grantRef, pi = null, reason }, now = Date.now()) {
  if (!isId('giftId', giftId)) return { verdict: 'review', ref: grantRef, why: `${LABEL}: a ${reason} gift payment (${rail} ${grantRef || pi || '—'}) names no gift. Nothing cancelled.` };
  const d = db(env, token);
  for (let i = 0; i < 6; i++) {
    const { value: g, etag } = await d.get(GIFT_PATHS.gift(giftId));
    if (!g) {
      // refunded before the payment's own event made the gift: it never will now
      if (grantRef) await markCounted(env, token, { rail, ref: grantRef, kind: 'gift', verdict: `${reason}_before_grant`, now });
      console.log(`[${LABEL}] ${reason} before the gift was made — it won't be`);
      return { verdict: 'stale' };
    }
    const p = g.payment || {};
    if (p.rail !== rail || (grantRef ? p.ref !== grantRef : p.pi !== pi)) {
      return { verdict: 'refund_unmatched', ref: grantRef || pi, why: `${LABEL}: a ${reason} on ${rail} for gift ${giftId} doesn't match the payment on record. Nothing cancelled; check by hand.` };
    }
    if (g.state === 'opened') {
      console.log(`[${LABEL}] ${reason} on an opened gift — it stays with its reader`);
      return { verdict: 'kept' };
    }
    if (g.state === 'cancelled') return { verdict: 'skipped' };
    if (await d.putIf(GIFT_PATHS.gift(giftId), { ...g, state: 'cancelled', cancelledAt: now, cancelReason: reason }, etag)) {
      if (g.from && isId('uid', g.from)) await d.patch({ [`${GIFT_PATHS.sent(g.from, giftId)}/state`]: 'cancelled' });
      console.log(`[${LABEL}] ${reason}: an unopened gift cancelled`);
      return { verdict: 'written' };
    }
  }
  throw new MoneyTransientError(`${LABEL}: the gift kept changing under the ${reason}`);
}

// ── Paystack ─────────────────────────────────────────────────────────────────────────────────
const REFUNDS = new Map([
  ['refund.processed', 'refunded'], ['charge.dispute.create', 'disputed'], ['dispute.create', 'disputed'], ['charge.reversed', 'reversed'],
]);
const refOf = (d) => (typeof d?.reference === 'string' && d.reference) || (typeof d?.transaction?.reference === 'string' && d.transaction.reference)
  || (typeof d?.transaction_reference === 'string' && d.transaction_reference) || null;
/** Is this Paystack payload about a gift (its reference is gf.)? */
export const isGiftPaystackEvent = (data) => !!parseGiftReference(refOf(data));

async function verify(env, ref) {
  const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` }, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok || body?.status !== true || !body?.data) throw new MoneyTransientError(`${LABEL}: verify ${r.status}`);
  return body.data;
}
const metaOf = (txn) => {
  const m = txn?.metadata;
  if (m && typeof m === 'object') return m;
  try { return typeof m === 'string' ? JSON.parse(m) : {}; } catch { return {}; }
};

/** One Paystack event about a gift. The transaction is re-read from Paystack: never trusted from the event. */
export async function handleGiftPaystackEvent(env, getToken, event, now = Date.now()) {
  const data = event?.data || {};
  const name = event?.event;
  const ref = refOf(data);
  const parsed = parseGiftReference(ref);
  if (!parsed) return { verdict: 'ignored' };

  if (REFUNDS.has(name)) {
    const reason = REFUNDS.get(name);
    if (name === 'refund.processed' && data.status && data.status !== 'processed') return { verdict: 'ignored' };
    const txn = await verify(env, ref);
    const refund = Number(data.amount);
    const full = reason !== 'refunded' || !(Number.isFinite(refund) && refund < Number(txn.amount));
    if (!full) { console.log(`[${LABEL}] partial refund on a gift — the gift is kept`); return { verdict: 'kept' }; }
    return cancelPaidGift(env, await getToken(), { giftId: parsed.giftId, rail: 'paystack', grantRef: ref, reason }, now);
  }
  if (name !== 'charge.success') return { verdict: 'ignored' };
  const txn = await verify(env, ref);
  if (txn.status !== 'success') {
    console.error(`[${LABEL}] a gift charge verified as not successful — nothing made`);
    return { verdict: 'ignored' };
  }
  const m = metaOf(txn);
  if (m.kind !== 'gift' || m.giftId !== parsed.giftId) {
    return { verdict: 'review', ref, why: `${LABEL}: Paystack gift ${ref}'s metadata doesn't name its gift. Nothing made.` };
  }
  const paidAt = Date.parse(txn.paid_at || txn.paidAt || txn.created_at || txn.createdAt || '') || null;
  return grantPaidGift(env, await getToken(), { uid: m.uid, giftId: m.giftId, slug: m.slug, note: m.note }, {
    rail: 'paystack', ref, amount: txn.amount, currency: String(txn.currency || '').toLowerCase(), paidAt,
  }, now);
}
