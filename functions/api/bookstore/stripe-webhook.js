// Bookstore Stripe webhook — Cloudflare Pages Function.
//
// POST /api/bookstore/stripe-webhook
//
// Ported in R5 from an earlier standalone worker (rescued in 8752e04; removed from the tree in
// W27 by ruling 113 — its source is in git history). That worker wrote purchases/{uid}/{slug}
// for a retired paywall. Everything it got right about Stripe and Google is preserved here
// verbatim — the signature verification, the PEM normalisation, the RS256 service-account
// token minting, and the response policy. What changed is the target node, the identity
// fields, and the event set.
//
// Architecture:
//   1. Verify the Stripe-Signature header against STRIPE_WEBHOOK_SECRET using HMAC-SHA256
//      (Web Crypto). Reject if the timestamp is outside a 5-minute window or if no v1
//      signature matches.
//   2. Parse the body as JSON. Only the event types below cause a Firebase write;
//      everything else is acknowledged with 200.
//   3. Mint a Google OAuth2 access token from the Firebase service account (RS256 JWT via
//      Web Crypto) — the same pattern as functions/api/record-attempt.js.
//   4. PATCH bookstore_purchases/{uid}/{titleId}.
//
// RESPONSE POLICY — preserved from the rescued worker, and the reason it looks lopsided:
// Stripe retries on any non-2xx. Once a signature has verified, the request is genuine and
// retrying it will not fix a Firebase outage, so we return 200 and surface the failure via
// console.error to the Pages tail instead of inviting a retry storm. Only failures BEFORE
// that point — a bad signature, unparseable JSON, missing secret — return 4xx/5xx. That is
// deliberate: a 200 here means "received and understood", not "fulfilled".
//
// WHY THE ADMIN TOKEN: database.rules.json gates bookstore_purchases writes to the two
// founder UIDs, so no client can grant itself a book. A service-account token carries
// Admin privilege and bypasses rules entirely, which is exactly why this endpoint — and
// not the browser — is what records a purchase. Do not relax those rules to make anything
// here easier.

// R5b: json(), b64url(), pemToArrayBuffer(), mintAccessToken() and dbBase() moved to
// ./_lib.js when stream.js became the third caller — a move, not a rewrite. The Stripe
// signature SCHEME below stays here: nothing else needs it.
//
// R8.2 moved the purchase-record plumbing (read/patch/denormalise/payload) and the hex-and-
// constant-time comparison helpers there too, when paystack-webhook.js became the second
// writer of bookstore_purchases. Also a move. Everything this file does is unchanged.
import {
  json,
  bytesToHex,
  hexToBytes,
  timingSafeEqual,
  mintAccessToken,
  readPurchase,
  patchPurchase,
  fetchTitleFields,
  buildGrantPayload,
  buildRevokePayload,
  shouldSkipGrant,
  classifyRevocation,
  STRIPE_REF_FIELDS,
  PURCHASE_UNKNOWN,
} from './_lib.js';
import {
  isDuplicatePayment,
  duplicateKey,
  buildDuplicateEntry,
  fileDuplicateOnce,
  readDuplicates,
  alertDuplicate,
  refundPlan,
  promotionUpdates,
  refundedUpdates,
  revokeCompanionUpdates,
  patchRoot,
} from './_duplicates.js';
import { settleWebhook } from '../_money.js';

const LABEL = 'bookstore/stripe-webhook';

const STRIPE_SIGNATURE_TOLERANCE_SECONDS = 300;

// R9.2 PL-14. The tolerance above is how far in the PAST a signed timestamp may be; this is
// how far in the FUTURE. They are deliberately not the same number. Stripe's own libraries
// check age one-sidedly (`now - t > tolerance`) and so accept an arbitrarily future
// timestamp; this file used Math.abs, which was worse in a different way — it made the
// tolerance symmetric and handed a captured, still-valid body five extra minutes of life.
// A future timestamp is only ever clock skew between Cloudflare's edge and Stripe's, which
// is seconds, never minutes.
const STRIPE_CLOCK_SKEW_SECONDS = 30;

// Events that grant access, and events that take it away. Anything not listed is
// acknowledged and ignored, so the Stripe dashboard can be configured broadly without
// this endpoint needing to change.
//
// R9.2 PL-3: async_payment_succeeded is the OTHER half of a delayed-payment method. For a
// card, checkout.session.completed arrives with payment_status 'paid' and is the whole
// story. For anything asynchronous — BACS, SEPA debit, Bancontact, a bank redirect —
// completed arrives FIRST, with payment_status 'unpaid', and the money lands (or does not)
// days later as async_payment_succeeded / async_payment_failed. Both grant events carry the
// same Session `id`, so a grant that arrives on the second one still stores the same
// stripeSessionId, and the revoke path's reference matching is unaffected.
const GRANT_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
]);
const REVOKE_EVENTS = new Map([
  ['charge.refunded', 'refunded'],
  ['charge.dispute.created', 'disputed'],
  ['checkout.session.async_payment_failed', 'payment-failed'],
]);

/**
 * Has the money actually arrived?
 *
 * Stripe sets `payment_status` on every Checkout Session and it is the only field on the
 * event that answers this. Three values exist:
 *
 *   'paid'                 — settled. Grant.
 *   'no_payment_required'  — a zero-amount session: a 100%-off coupon, a comp. There is no
 *                            money to wait for and the session is legitimately complete, so
 *                            this grants too. Refusing it would mean a free copy that
 *                            silently never appears on the shelf.
 *   'unpaid'               — the delayed-payment case. Do NOT grant; async_payment_succeeded
 *                            is the event that will say the money landed.
 *
 * ANYTHING ELSE, INCLUDING A MISSING FIELD, IS NOT PAID. This is the one place in the grant
 * path that fails closed, and it is the right place: everywhere else the choice is between a
 * duplicate grant and a paying reader with no book, and a duplicate grant is cheaper. Here
 * the choice is between a book given away and a book that arrives a few seconds late behind
 * a loud log line, and the log line is cheaper. Exported for tests.
 */
export function isPaidSession(session) {
  const status = session && session.payment_status;
  return status === 'paid' || status === 'no_payment_required';
}

// ──────────────────────────────────────────────────────────────────────────
// Stripe signature verification — manual HMAC-SHA256 since the Workers
// runtime cannot pull in the Stripe Node SDK without bundling.
// ──────────────────────────────────────────────────────────────────────────

function parseStripeSigHeader(header) {
  // Header looks like: t=1614265030,v1=abc...,v1=def...,v0=...
  // There can be multiple v1 values during a secret rotation; accept any.
  const parts = (header || '').split(',').map(s => s.trim()).filter(Boolean);
  let timestamp = null;
  const v1Sigs = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (k === 't') timestamp = v;
    else if (k === 'v1') v1Sigs.push(v);
  }
  return { timestamp, v1Sigs };
}

async function verifyStripeSignature(rawBody, header, secret) {
  const { timestamp, v1Sigs } = parseStripeSigHeader(header);
  if (!timestamp || v1Sigs.length === 0) {
    return { ok: false, reason: 'malformed Stripe-Signature header' };
  }

  const ts = parseInt(timestamp, 10);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: 'non-numeric timestamp in Stripe-Signature' };
  }
  // R9.2 PL-14: signed, not absolute. A positive age is an old body, a negative one is a
  // body dated in the future — different problems, different bounds, and neither is what
  // Math.abs was measuring.
  const ageSeconds = Math.floor(Date.now() / 1000) - ts;
  if (ageSeconds > STRIPE_SIGNATURE_TOLERANCE_SECONDS) {
    return { ok: false, reason: `timestamp too old (${ageSeconds}s)` };
  }
  if (ageSeconds < -STRIPE_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: `timestamp in the future (${-ageSeconds}s)` };
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expectedBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(signedPayload),
  );
  const expected = new Uint8Array(expectedBuf);

  for (const sig of v1Sigs) {
    const provided = hexToBytes(sig);
    if (provided && timingSafeEqual(provided, expected)) {
      return { ok: true };
    }
  }
  return {
    ok: false,
    reason: `no v1 signature matched (expected ${bytesToHex(expected).slice(0, 12)}…)`,
  };
}

// ──────────────────────────────────────────────────────────────────────────
// Identity. uid comes from client_reference_id (set by checkout.js from a VERIFIED id
// token — never from anything the browser typed) with metadata.uid as the fallback;
// titleId comes from metadata. Charge-shaped events carry neither natively, which is why
// checkout.js also stamps payment_intent_data[metadata] — Stripe copies PaymentIntent
// metadata onto the Charge, so refunds and disputes arrive identifiable.
// ──────────────────────────────────────────────────────────────────────────

/**
 * GIFT-2 — is this a BOOK's payment (a session or a charge)? A book carries no `kind` in its metadata
 * (or, should a book ever be marked, 'book'); every other one-off payment on this account is marked
 * with its own kind. Exported for tests.
 */
export function isBookPayment(obj) {
  const k = obj?.metadata?.kind;
  return k === undefined || k === null || k === '' || k === 'book';
}

function extractIdentity(obj) {
  const meta = (obj && obj.metadata) || {};
  const fromRef = typeof obj?.client_reference_id === 'string' ? obj.client_reference_id : '';
  const fromMeta = typeof meta.uid === 'string' ? meta.uid : '';
  const titleId = typeof meta.titleId === 'string' ? meta.titleId : '';
  return { uid: fromRef || fromMeta || null, titleId: titleId || null };
}

// ──────────────────────────────────────────────────────────────────────────
// Event handling.
// ──────────────────────────────────────────────────────────────────────────

async function handleGrant(env, session) {
  // R10.4 — NOT OURS. Membership checkouts are mode 'subscription' and are handled by
  // functions/api/membership/stripe-webhook.js. Stripe delivers checkout.session.completed to
  // EVERY endpoint subscribed to it, so membership sessions arrive here too; without this they
  // fall through to the "no uid/titleId" branch below and log an error on every single
  // membership signup, which would train everyone to ignore that line. A book purchase is
  // always mode 'payment', so this can never affect one.
  if (session?.mode === 'subscription') return;

  // R11.3 — ALSO NOT OURS, and this one cannot be told apart by mode. A membership day or week
  // pass is a one-off, so it is mode 'payment' exactly like a book, and it arrives here for the
  // same fan-out reason. It carries metadata.kind === 'pass', set by
  // functions/api/membership/pass-checkout.js, and functions/api/membership/stripe-webhook.js
  // claims it on the strength of that marker.
  //
  // Without this line every pass sold would fall through to the "no uid/titleId" branch below
  // and log an error — training everyone to ignore the line that means a real book purchase
  // could not be attributed. The marker is explicit rather than inferred from a missing
  // titleId, precisely so that branch keeps meaning what it says.
  //
  // GIFT-2: and NOT A SKIP LIST. This endpoint acts on BOOKS ONLY: a book's payment is the one
  // payment that carries no kind of its own (bookstore/checkout.js sets uid and titleId and no
  // kind), so anything marked with another kind (a pass, a gift, whatever comes next) is never
  // this endpoint's, without anyone having to remember to add it here.
  if (!isBookPayment(session)) return;

  const { uid, titleId } = extractIdentity(session);

  // A verified-but-unattributable session. Returning 4xx would make Stripe retry a request
  // that can never succeed, so this is logged loudly and acknowledged.
  if (!uid || !titleId) {
    return {
      verdict: 'review', uid, ref: session.id,
      why: `${LABEL}: paid session ${session.id} has no uid/titleId (uid=${uid || '—'}, titleId=${titleId || '—'}). Nothing recorded — the buyer has no book.`,
    };
  }

  // R9.2 PL-3. BEFORE the token mint, so an unpaid session costs nothing. This endpoint
  // routed on event type alone and never looked at payment_status; for a card that was
  // correct, because Stripe sets 'paid' before it sends completed. For a delayed-payment
  // method it granted the book on a session where the money had not moved and might never.
  if (!isPaidSession(session)) {
    console.log(
      `[bookstore/stripe-webhook] session ${session.id} for ${uid}/${titleId} has ` +
      `payment_status=${session.payment_status || '—'} — NOT granted. A delayed-payment ` +
      `method will follow with checkout.session.async_payment_succeeded; anything else here ` +
      `needs a human.`,
    );
    return;
  }

  const token = await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY);

  // Idempotency. Stripe delivers at-least-once and retries a non-2xx for up to 72 hours, so
  // the same checkout.session.completed can arrive again long after a refund revoked the
  // purchase. shouldSkipGrant() decides on the SESSION ID ALONE — see the full argument in
  // _lib.js. A different session id for the same book is a genuine repurchase and falls
  // through to the write, which is what makes buying-again-after-a-refund work.
  //
  // R8.2.1 removed a trailing `&& existing.status === 'active'` from this condition. It
  // inverted the guard in the one case the guard existed for: a replay against a revoked
  // record failed the test, fell through, and set status back to 'active'.
  //
  // R14 — the initialiser is PURCHASE_UNKNOWN, not null, and the difference is a public
  // number. This read now feeds two decisions: whether to grant (falls through on failure,
  // because a duplicate grant beats a paying reader with no book) and how far to move the
  // readership count (moves it by nothing on failure, because a guess that lands on an
  // already-active record overstates the count forever). null means "read fine, no record".
  let existing = PURCHASE_UNKNOWN;
  try {
    existing = await readPurchase(env, token, uid, titleId);
  } catch (e) {
    // A failed idempotency read is not a reason to drop a purchase on the floor. Log it and
    // fall through to the write — a duplicate grant is a far smaller problem than a paying
    // reader with no book.
    console.error(`[bookstore/stripe-webhook] idempotency read failed for ${uid}/${titleId}:`, e.message || e);
  }
  if (shouldSkipGrant(existing, 'stripeSessionId', session.id)) {
    console.log(
      `[bookstore/stripe-webhook] duplicate ${session.id} for ${uid}/${titleId} ` +
      `(status=${existing.status}) — skipped`,
    );
    return;
  }

  // R9.1 LB-7: the PaymentIntent id is stored alongside the session id because it is the ONLY
  // identifier that survives the hop from Checkout Session to Charge to Dispute. A
  // charge.refunded carries `payment_intent`; a charge.dispute.created carries it too. Neither
  // carries the session id, so without this field a refund could never prove which purchase it
  // was about, and every revocation would fall to manual review. Stripe types it as a string
  // when the session is complete and as an expandable object only when explicitly requested,
  // which we do not do — but guard anyway rather than store `[object Object]`.
  const paymentIntent = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : (typeof session.payment_intent?.id === 'string' ? session.payment_intent.id : null);

  const fields = await fetchTitleFields(env, token, titleId, LABEL);

  // ── RULING 256: A SECOND PAYMENT NEVER OVERWRITES THE FIRST ──────────────────────────────
  // The reader already holds an active, paid copy, and this payment is not it: the copy's record
  // stays exactly as it is, and this payment is filed beside it for Ikenna to refund by hand.
  // Not a sale of a new copy, so no grant write and no readership move. Filed once per
  // reference, however many times Stripe delivers it. See _duplicates.js.
  if (isDuplicatePayment(existing, [session.id, paymentIntent])) {
    const dupKey = duplicateKey('stripe', session.id);
    const entry = buildDuplicateEntry({
      rail: 'stripe', uid, titleId,
      amount: session.amount_total, currency: session.currency,
      refs: { stripeSessionId: session.id, stripePaymentIntent: paymentIntent },
      title: fields?.title,
    });
    const { filed } = await fileDuplicateOnce(env, token, uid, titleId, dupKey, entry);
    // Ruling 261: the first filing emails Ikenna; a retry raises nothing. Never alters the answer.
    if (filed) await alertDuplicate(env, token, entry, dupKey);
    console.log(`[${LABEL}] DUPLICATE payment for ${uid}/${titleId} — ${filed ? 'filed for a hand refund' : 'already filed'}; the copy is unchanged (ruling 256)`);
    return { verdict: 'duplicate' };
  }

  const payload = buildGrantPayload({
    amount: session.amount_total,
    currency: session.currency,
    refField: 'stripeSessionId',
    refValue: session.id,
    extraRefs: { stripePaymentIntent: paymentIntent },
    fields,
  });

  // ONE write, carrying the grant and the readership delta together — see the READERSHIP
  // block in _lib.js. `existing` is handed over rather than re-read so the count and the
  // idempotency guard cannot see different data.
  const { delta } = await patchPurchase(env, token, uid, titleId, payload, existing);
  console.log(
    `[bookstore/stripe-webhook] recorded uid=${uid} titleId=${titleId} ` +
    `session=${session.id} readership${delta >= 0 ? '+' : ''}${delta}` +
    `${fields ? '' : ' (no denormalised fields)'}`,
  );
}

/**
 * Every identifier on a revoke-shaped event that could name the stored purchase.
 *
 * The three event types reach us as three different objects, and only one of them is the
 * Session that was stored:
 *
 *   checkout.session.async_payment_failed  → a Session. `id` IS the stored stripeSessionId.
 *   charge.refunded                        → a Charge.  `payment_intent` is the link.
 *   charge.dispute.created                 → a Dispute. `payment_intent` is the link, and
 *                                            `charge` names the charge it disputes.
 *
 * All of them are offered and the guard takes any match. `id` is included for every shape
 * because it costs nothing: a `ch_`/`dp_` id simply matches neither stored field.
 *
 * Exported for tests.
 */
export function revocationCandidates(obj) {
  const pi = typeof obj?.payment_intent === 'string'
    ? obj.payment_intent
    : (typeof obj?.payment_intent?.id === 'string' ? obj.payment_intent.id : null);
  const charge = typeof obj?.charge === 'string' ? obj.charge : null;
  const id = typeof obj?.id === 'string' ? obj.id : null;
  return [id, pi, charge].filter((v) => typeof v === 'string' && v);
}

/**
 * W3 / MON-12 + MON-16 — ruled by Ikenna, 24 Sep 2026: a PARTIAL refund on a book KEEPS the
 * book; a FULL refund still revokes it. Stripe sets `refunded: true` on a Charge only when the
 * whole amount has gone back, so that flag is the test. A dispute and a failed delayed payment
 * are not refunds and revoke as before. Exported for tests.
 */
export function refundKeepsBook(reason, obj) {
  return reason === 'refunded' && obj?.refunded !== true;
}

async function handleRevoke(env, obj, reason) {
  // GIFT-2: books only. A charge marked with another kind (a pass, a gift) is never a book's.
  if (!isBookPayment(obj)) return { verdict: 'ignored' };
  const { uid, titleId } = extractIdentity(obj);

  if (!uid || !titleId) {
    // Membership and pass charges arrive here too (Stripe delivers to every endpoint subscribed
    // to an event); they carry no titleId and are the membership endpoint's business. A book
    // charge always carries both (payment_intent_data metadata, R9.1 LB-7).
    console.log(`[${LABEL}] ${reason} event ${obj?.id || '—'} is not a book's (no uid/titleId) — ignored here`);
    return { verdict: 'ignored' };
  }

  if (refundKeepsBook(reason, obj)) {
    console.log(
      `[${LABEL}] PARTIAL refund on ${obj?.id || '—'} for ${uid}/${titleId} ` +
      `(${obj?.amount_refunded ?? '—'} of ${obj?.amount ?? '—'}) — the book is KEPT (ruling, 24 Sep 2026)`,
    );
    return { verdict: 'kept' };
  }

  const token = await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY);

  // R9.1 LB-7. The read is REQUIRED before the write, and a failed read must not fall through
  // to one — see the fail-closed argument on classifyRevocation in _lib.js. This is the
  // opposite posture to handleGrant above, on purpose.
  const candidates = revocationCandidates(obj);
  let existing;
  try {
    existing = await readPurchase(env, token, uid, titleId);
  } catch (e) {
    // A failed read is retryable — throw, and Stripe redelivers (W3 / MON-04).
    throw new Error(`could not read ${uid}/${titleId} to match the reference: ${e.message || e}`);
  }

  const { verdict, stored } = classifyRevocation(existing, STRIPE_REF_FIELDS, candidates);

  // ── RULING 256: WHICH PAYMENT DOES THIS REFUND NAME? ─────────────────────────────────────
  // The copy's own, or one filed beside it as a duplicate. A refund revokes the copy only when
  // no unrefunded payment for it remains. A failed read of the duplicates fails the event (500,
  // retried): revoking on a guess could take a book that another payment still stands behind.
  let entries = null;
  if (verdict !== 'absent') {
    try {
      entries = await readDuplicates(env, token, uid, titleId);
    } catch (e) {
      throw new Error(`could not read the duplicates for ${uid}/${titleId}: ${e.message || e}`);
    }
  }
  const plan = refundPlan({ copyMatched: verdict === 'revoke', entries, candidates });
  if (plan.action === 'duplicate') {
    if (plan.entry.status === 'open') await patchRoot(env, token, refundedUpdates({ uid, titleId, key: plan.key, reason }));
    console.log(`[${LABEL}] ${reason} names a DUPLICATE payment for ${uid}/${titleId} — marked; the copy is unchanged (ruling 256)`);
    return { verdict: 'duplicate-refunded' };
  }
  if (plan.action === 'promote') {
    await patchRoot(env, token, promotionUpdates({ uid, titleId, existing, key: plan.key, entry: plan.entry, reason }));
    console.log(`[${LABEL}] ${reason} names the copy's payment for ${uid}/${titleId}, but a duplicate stands — the copy stays active on it (ruling 256)`);
    return { verdict: 'kept-on-duplicate' };
  }

  if (verdict === 'absent') {
    // R9.2 PL-3 changed what 'absent' MEANS for one of the three revoke events. Now that an
    // unpaid session no longer grants, the ordinary life of a failed delayed payment is
    // completed(unpaid) → nothing written → async_payment_failed → nothing to revoke. That
    // is the system working, and it must not page anyone. The other two reasons keep the
    // loud line: a refund or a dispute for a purchase that was never recorded means money
    // moved somewhere this ledger cannot see.
    if (reason === 'payment-failed') {
      console.log(
        `[bookstore/stripe-webhook] ${reason} for ${uid}/${titleId} with no purchase ` +
        `recorded — expected: the session was never granted because it was never paid.`,
      );
      return;
    }
    return {
      verdict: 'review', uid, ref: candidates[0],
      why: `${LABEL}: ${reason} for ${uid}/${titleId} but no purchase is recorded (event refs ${candidates.join(', ') || '—'}). Money moved somewhere this ledger cannot see.`,
    };
  }

  if (verdict === 'review') {
    // BOTH references, as the finding requires: the one on the record and the one on the
    // event. Without the pair a human cannot tell a repurchase from a bug.
    return {
      verdict: 'review', uid, ref: candidates[0],
      why: `${LABEL}: ${reason} for ${uid}/${titleId}: event refs [${candidates.join(', ') || '—'}] do not match stored refs [${stored.join(', ') || '—'}] (status ${existing.status || '—'}). Most likely a dispute for a refunded charge after a repurchase. NOTHING WRITTEN; the reader keeps the book.`,
    };
  }

  const { delta } = await patchPurchase(env, token, uid, titleId, buildRevokePayload(reason), existing,
    revokeCompanionUpdates({ uid, titleId, existing, entries, reason }));
  console.log(
    `[bookstore/stripe-webhook] revoked uid=${uid} titleId=${titleId} reason=${reason} ` +
    `(matched stored ref) readership${delta >= 0 ? '+' : ''}${delta}`,
  );
  return { verdict: 'revoked' };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const sigHeader = request.headers.get('Stripe-Signature');
  if (!sigHeader) return new Response('Missing Stripe-Signature', { status: 400 });

  if (!env.STRIPE_WEBHOOK_SECRET) {
    console.error('[bookstore/stripe-webhook] STRIPE_WEBHOOK_SECRET is not set');
    return new Response('Server misconfigured', { status: 500 });
  }
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    console.error('[bookstore/stripe-webhook] Missing FIREBASE_CLIENT_EMAIL or FIREBASE_PRIVATE_KEY');
    return new Response('Server misconfigured', { status: 500 });
  }

  // Must be the raw bytes as sent: the signature is over the exact body, so re-serialising
  // parsed JSON here would break verification for any payload Stripe formats differently.
  const rawBody = await request.text();

  const verification = await verifyStripeSignature(rawBody, sigHeader, env.STRIPE_WEBHOOK_SECRET);
  if (!verification.ok) {
    // MON-21: logged, never returned — the reason can carry signature material.
    console.error('[bookstore/stripe-webhook] signature verification failed:', verification.reason);
    return new Response('Invalid signature', { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const obj = event.data && event.data.object;
  if (!obj) return new Response('Missing data.object', { status: 400 });

  // Past this line the request is provably from Stripe. W3 / MON-04: a failure a retry could
  // fix answers 500 so Stripe redelivers (grants and revokes are idempotent on the session /
  // payment-intent reference); a verdict a retry cannot fix answers 200 and is recorded and
  // emailed. See functions/api/_money.js.
  if (!GRANT_EVENTS.has(event.type) && !REVOKE_EVENTS.has(event.type)) {
    return json({ received: true, ignored: event.type });
  }
  return settleWebhook(env, {
    run: () => (GRANT_EVENTS.has(event.type)
      ? handleGrant(env, obj)
      : handleRevoke(env, obj, REVOKE_EVENTS.get(event.type))),
    rail: 'stripe', eventType: event.type, eventKey: event.id || obj.id, label: LABEL, json,
  });
}
