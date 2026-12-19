// GIFT-1 — POST /api/gifts: a reader gifts a story to one other reader (docs/GIFTS.md; Ikenna's
// rulings of 18–19 Dec 2026). The rules are pure, in app/lib/gifts.js; this file is the I/O.
//
//   { action: 'allowance' }                         the sender's free gifts this London month
//   { action: 'create', slug, note?, free: true }   a free gift (GIFT-2 builds the paid ones)
//   { action: 'list' }                              the sender's gifts, newest first, with their links
//   { action: 'link', giftId }                      one gift's link again, for its sender
//   { action: 'view', token }                       what /gift shows: anyone, signed in or not
//   { action: 'accept', token }                     signed in, not the sender: the first one keeps it
//   { action: 'received' }                          the reader's own accepted gifts, newest first (GIFT-5b)
//
// Every action but `view` takes a verified idToken (Authorization: Bearer, or `idToken` in the body),
// and until GIFTS_LAUNCHED answers founders only. Every action is rate-limited (functions/api/_ratelimit.js,
// which fails closed).
//
// THE TOKEN (k1.<giftId>.<mac>) IS A SECRET: it arrives in a body, is never logged, and goes back
// only to the gift's own sender. No response ever carries a uid. Logs carry outcome codes and counts.
//
// THE RACES. `accept` is decided by ONE conditional write on gifts/{giftId} (if-match its ETag), from
// ready to opened: of two at once, one wins and the other is told it has been opened. A free gift is
// counted by ONE conditional write on gift_allowance/{uid}/{month}: of two at once with one left, one
// gets it. Both re-read and decide again on a 412.

import { lookupUser, mintAccessToken, dbBase, SCOPES, FIREBASE_TIMEOUT_MS, PROVIDER_TIMEOUT_MS } from './bookstore/_lib.js';
import { stripe } from './_stripe.js';
import { isTestEnv, isTestBuyer } from './_money.js';
import { consume, limitResponse, clientIp, capFromEnv } from './_ratelimit.js';
import { readStoryBody, isReadableStory } from './_story-body.js';
import { cutPreview } from '../../app/lib/previewCut.js';
import { isId } from '../../app/lib/ids.js';
import { recordId } from './_notify.js';
import { QUEUE, queueKey } from '../../app/lib/pushP4.js';
import { isFounder } from '../../app/lib/founders.js';
import {
  canUseGifts, GIFTS_LAUNCHED, GIFT_PATHS, freeGiftAllowance, giftMonth, isGiftable, cleanNote, newGiftId, giftLink,
  readGiftToken, openingLine, senderName, giftKey, GIFT_KEY_CURRENT,
  GIFTS_ON_SALE, giftPrice, buildGiftReference, GIFT_ORIGIN,
} from '../../app/lib/gifts.js';

const ACTIONS = ['allowance', 'create', 'checkout', 'status', 'list', 'link', 'view', 'accept', 'received'];
const RECEIVED_MAX = 50;
const LIST_MAX = 30;
const CAS_TRIES = 6;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
const fail = (code, status, error) => json({ error: error || 'Couldn’t do that just now.', code }, status);

// ── the database, with the service account ───────────────────────────────────────────────────
function db(env, token) {
  const url = (p, q = '') => `${dbBase(env)}/${p}.json${q}`;
  const auth = { Authorization: `Bearer ${token}` };
  const signal = () => AbortSignal.timeout(FIREBASE_TIMEOUT_MS);
  return {
    async get(path, { etag = false, query = '' } = {}) {
      const res = await fetch(url(path, query), { headers: { ...auth, ...(etag ? { 'X-Firebase-ETag': 'true' } : {}) }, signal: signal() });
      if (!res.ok) throw new Error(`read_${res.status}`);
      return { value: await res.json(), etag: res.headers.get('ETag') };
    },
    /** PUT only while the path still carries `etag` ('null_etag': only while absent). false on a 412. */
    async putIf(path, value, etag) {
      const res = await fetch(url(path), { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json', 'if-match': etag }, body: JSON.stringify(value), signal: signal() });
      if (res.status === 412) return false;
      if (!res.ok) throw new Error(`write_${res.status}`);
      return true;
    },
    async patch(updates) {
      const res = await fetch(url(''), { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(updates), signal: signal() });
      if (!res.ok) throw new Error(`patch_${res.status}`);
    },
  };
}

// ── the caps (per uid for the sender's actions; per uid and per IP to accept; per IP to view) ─────
const caps = (env, scope, kind, id, minute, day) => [
  { scope, period: 'minute', id, limit: capFromEnv(env, `GIFTS_${scope.toUpperCase()}_MINUTE_CAP`, minute), logAs: kind },
  { scope, period: 'day', id, limit: capFromEnv(env, `GIFTS_${scope.toUpperCase()}_DAY_CAP`, day), logAs: kind },
];
export const GIFT_CAPS = Object.freeze({
  sender: { minute: 20, day: 200 },
  create: { minute: 6, day: 30 },
  acceptUid: { minute: 10, day: 60 },
  acceptIp: { minute: 20, day: 300 },
  view: { minute: 30, day: 500 },
});
function bucketsFor(env, action, uid, ip) {
  const c = GIFT_CAPS;
  if (action === 'view') return caps(env, 'giftview', 'ip', ip || 'unknown', c.view.minute, c.view.day);
  if (action === 'accept') {
    return [...caps(env, 'giftaccept', 'uid', uid, c.acceptUid.minute, c.acceptUid.day), ...caps(env, 'giftacceptip', 'ip', ip || 'unknown', c.acceptIp.minute, c.acceptIp.day)];
  }
  if (action === 'create' || action === 'checkout') return caps(env, 'giftcreate', 'uid', uid, c.create.minute, c.create.day);
  return caps(env, 'giftsender', 'uid', uid, c.sender.minute, c.sender.day);
}

function idTokenOf(request, body) {
  const auth = request.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  return typeof body?.idToken === 'string' && body.idToken ? body.idToken : null;
}

/** The free gifts this account has this month: { month, eligible, reason, tier, cap, used, left }. */
async function allowanceOf(d, uid, now) {
  const month = giftMonth(now);
  const [scalar, detail, used] = await Promise.all([
    d.get(`users/${uid}/membership`), d.get(`memberships/${uid}`), d.get(GIFT_PATHS.allowance(uid, month)),
  ]);
  const a = freeGiftAllowance(uid, scalar.value, detail.value, { now });
  const n = Number(used.value?.used) || 0;
  return { month, eligible: a.eligible, reason: a.reason, tier: a.tier, cap: a.cap, used: n, left: Math.max(0, a.cap - n) };
}

/**
 * `limit` and `launched` are for the tests: the limiter, and the switch (GIFTS_LAUNCHED). The deployed
 * Function (onRequestPost) passes neither.
 */
export async function handleGifts(context, { now = Date.now(), limit = consume, launched = GIFTS_LAUNCHED, onSale = GIFTS_ON_SALE } = {}) {
  const { request, env } = context;
  // The link key is checked first: a gift made and counted must never fail for want of its link.
  if (!env.NEXT_PUBLIC_FIREBASE_API_KEY || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY || !giftKey(env, GIFT_KEY_CURRENT)) {
    console.error('[gifts] not configured');
    return fail('misconfigured', 500);
  }
  let body;
  try { body = await request.json(); } catch { return fail('bad_request', 400, 'Invalid request.'); }
  const action = body?.action;
  if (!ACTIONS.includes(action)) return fail('bad_request', 400, 'Invalid action.');

  // ── who (optional for `view` only) ──
  const idToken = idTokenOf(request, body);
  let uid = null;
  let me = null;
  if (idToken) {
    me = await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null);
    uid = me?.localId && isId('uid', me.localId) ? me.localId : null;
    if (!uid && action !== 'view') return fail('signed_out', 401, 'Sign in again.');
  } else if (action !== 'view') return fail('signed_out', 401, 'Sign in to send or accept a gift.');
  // Until GIFTS_LAUNCHED: founders only, except that ANYONE signed in may accept a gift a founder sent
  // (GIFT-3, so Ikenna can walk the whole flow with a second account). `accept` checks that itself.
  if (action !== 'view' && action !== 'accept' && !canUseGifts(uid, launched)) return fail('not_yet', 403, 'Gifts aren’t open yet.');

  // ── the caps ──
  const verdict = await limit(context, bucketsFor(env, action, uid, clientIp(request)));
  if (!verdict.ok) return limitResponse(verdict);

  let d;
  try { d = db(env, await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, SCOPES)); }
  catch { return fail('unavailable', 502); }

  try {
    if (action === 'allowance') return json(await allowanceOf(d, uid, now));
    if (action === 'create') return await create(d, env, uid, body, now);
    if (action === 'checkout') return await checkout(d, env, uid, body, { onSale, email: typeof me?.email === 'string' && me.email ? me.email : null });
    if (action === 'status') return await status(d, env, uid, body);
    if (action === 'list') return await list(d, env, uid);
    if (action === 'link') return await linkAgain(d, env, uid, body);
    if (action === 'view') return await view(d, env, uid, body);
    if (action === 'received') return await received(d, uid);
    return await accept(d, env, uid, body, now, launched);
  } catch (e) {
    // an outcome code only: never a token, a gift id, a uid or a slug
    console.error(`[gifts] ${action} failed: ${String(e?.message || e).slice(0, 24)}`);
    return fail('unavailable', 502);
  }
}

// ── create: a free gift ──────────────────────────────────────────────────────────────────────
async function create(d, env, uid, body, now) {
  if (body.free !== true) return fail('paid_not_yet', 400, 'Paid gifts aren’t open yet.');
  const slug = body.slug;
  if (!isId('slug', slug)) return fail('bad_request', 400, 'Invalid story.');
  const note = cleanNote(body.note);
  if (note === null) return fail('note', 400, 'A note is plain text, up to 140 characters.');
  const story = (await d.get(`cms_stories/${slug}`)).value;
  if (!isGiftable(story)) return fail('not_giftable', 409, 'This story can’t be sent as a gift.');
  const a = await allowanceOf(d, uid, now);
  if (!a.eligible) return fail('no_free_gifts', 403, 'Free gifts come with Gold and Platinum membership.');
  if (a.left < 1) return fail('none_left', 409, 'You’ve sent all your free gifts this month.');

  // 1. the gift, pending until it is counted
  const giftId = newGiftId();
  const gift = { slug, from: uid, kind: 'free', state: 'pending', month: a.month, createdAt: now, ...(note ? { note } : {}) };
  if (!(await d.putIf(GIFT_PATHS.gift(giftId), gift, 'null_etag'))) return fail('unavailable', 502);
  // 2. counted: one conditional write on this month's allowance; a 412 re-reads and decides again
  const path = GIFT_PATHS.allowance(uid, a.month);
  let counted = false;
  for (let i = 0; i < CAS_TRIES && !counted; i++) {
    const { value, etag } = await d.get(path, { etag: true });
    const used = Number(value?.used) || 0;
    if (used >= a.cap) break;
    counted = await d.putIf(path, { used: used + 1, gifts: { ...(value?.gifts || {}), [giftId]: true } }, etag);
  }
  if (!counted) {
    await d.patch({ [`${GIFT_PATHS.gift(giftId)}/state`]: 'cancelled', [`${GIFT_PATHS.gift(giftId)}/cancelledAt`]: now, [`${GIFT_PATHS.gift(giftId)}/cancelReason`]: 'no_free_left' });
    return fail('none_left', 409, 'You’ve sent all your free gifts this month.');
  }
  // 3. ready, and on the sender's list
  await d.patch({
    [`${GIFT_PATHS.gift(giftId)}/state`]: 'ready', [`${GIFT_PATHS.gift(giftId)}/readyAt`]: now,
    [GIFT_PATHS.sent(uid, giftId)]: { slug, kind: 'free', at: now, state: 'ready', ...(note ? { note } : {}) },
  });
  console.log('[gifts] create ok');
  return json({ giftId, link: await giftLink(env, giftId), state: 'ready', allowance: { ...a, used: a.used + 1, left: a.left - 1 } });
}

// ── checkout: a paid gift (GIFT-2) ───────────────────────────────────────────────────────────
// The day pass price on Stripe (GBP, USD) or Paystack (NGN), as a pass is bought: the uid from the
// verified idToken, the price from the server's catalogue, never the browser. Nothing is written
// here: the gift is made by the payment's own webhook, from this metadata, once the provider
// confirms the exact amount and currency (functions/api/_giftPayments.js). The return page waits
// for it with `status`.
async function checkout(d, env, uid, body, { onSale, email }) {
  if (onSale !== true && !(isTestEnv(env) && (await isTestBuyer(env, uid)))) {
    console.error('[gifts] checkout refused: gifts are not on sale');
    return json({ error: 'Gifts aren’t on sale yet.', code: 'not_configured' }, 409);
  }
  const slug = body.slug;
  if (!isId('slug', slug)) return fail('bad_request', 400, 'Invalid story.');
  const note = cleanNote(body.note);
  if (note === null) return fail('note', 400, 'A note is plain text, up to 140 characters.');
  const price = giftPrice(body.currency);
  if (!price) return fail('currency', 400, 'Choose pounds, dollars or naira.');
  // the giftable check again, at checkout
  if (!isGiftable((await d.get(`cms_stories/${slug}`)).value)) return fail('not_giftable', 409, 'This story can’t be sent as a gift.');
  const giftId = newGiftId();
  const origin = (env.SITE_ORIGIN || GIFT_ORIGIN).replace(/\/$/, '');
  const back = `${origin}/gifts?sent=${giftId}`;
  if (price.rail === 'stripe') {
    if (!env.STRIPE_SECRET_KEY) return fail('misconfigured', 500);
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('client_reference_id', uid);
    form.set('success_url', back);
    form.set('cancel_url', `${origin}/stories/${slug}`);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', price.currency);
    form.set('line_items[0][price_data][unit_amount]', String(price.amount));
    form.set('line_items[0][price_data][product_data][name]', 'A gift of a story');
    // the payment's own metadata: what the webhook makes the gift from, on the session and on the
    // PaymentIntent (which is what a refund or a dispute carries)
    for (const [k, v] of Object.entries({ uid, kind: 'gift', giftId, slug, ...(note ? { note } : {}) })) form.set(`metadata[${k}]`, v);
    for (const [k, v] of Object.entries({ uid, kind: 'gift', giftId })) form.set(`payment_intent_data[metadata][${k}]`, v);
    const r = await stripe(env, '/checkout/sessions', { form });
    if (!r.ok || typeof r.body?.url !== 'string') {
      console.error(`[gifts] Stripe checkout failed (${r.status})`);
      return fail('provider', 502, 'Checkout couldn’t be opened. Please try again.');
    }
    return json({ url: r.body.url, giftId, rail: 'stripe' });
  }
  if (!env.PAYSTACK_SECRET_KEY) return fail('misconfigured', 500);
  // Paystack's initialize needs an email: the account's own, from the verified token, never the body
  if (!email) return fail('no_email', 400, 'Your account needs an email address to pay in naira.');
  const res = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email, amount: price.amount, currency: 'NGN', reference: buildGiftReference(giftId), callback_url: back,
      metadata: { uid, kind: 'gift', giftId, slug, ...(note ? { note } : {}) },
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || j?.status !== true || typeof j?.data?.authorization_url !== 'string') {
    console.error(`[gifts] Paystack initialize failed (${res.status})`);
    return fail('provider', 502, 'Checkout couldn’t be opened. Please try again.');
  }
  return json({ url: j.data.authorization_url, giftId, rail: 'paystack' });
}

/** The return page's wait: 'waiting' until the payment's webhook has made the gift. */
async function status(d, env, uid, body) {
  const giftId = body.giftId;
  if (!isId('giftId', giftId)) return fail('not_found', 404, 'There is no such gift.');
  const g = (await d.get(GIFT_PATHS.gift(giftId))).value;
  if (!g) return json({ giftId, state: 'waiting' });
  if (g.from !== uid) return fail('not_found', 404, 'There is no such gift.');
  return json({ giftId, state: g.state, ...(g.state === 'ready' ? { link: await giftLink(env, giftId) } : {}) });
}

// ── list and link: the sender's own ──────────────────────────────────────────────────────────
// The sender's list is gifts_sent/{uid}: each entry carries its gift's state, kept in step by the
// writes that change it (create, accept; GIFT-2's refunds), so the list is one read and a title each.
async function list(d, env, uid) {
  const all = (await d.get(GIFT_PATHS.sentAll(uid))).value || {};
  const mine = Object.entries(all).filter(([id, g]) => isId('giftId', id) && g && typeof g === 'object')
    .sort((x, y) => (Number(y[1].at) || 0) - (Number(x[1].at) || 0)).slice(0, LIST_MAX);
  const slugs = [...new Set(mine.map(([, g]) => g.slug).filter((s) => isId('slug', s)))];
  // GIFT-5c: each row shows its story's cover and author too (a 40×60 cover, 'by …')
  const str = (v) => (typeof v === 'string' && v ? v : null);
  const stories = Object.fromEntries(await Promise.all(slugs.map(async (s) => {
    const [title, author, cover, coverSmall] = await Promise.all(['title', 'author', 'cover', 'coverSmall'].map((f) => d.get(`cms_stories/${s}/${f}`).then((r) => r.value)));
    return [s, { title: str(title), author: str(author), cover: str(coverSmall) || str(cover) }];
  })));
  const gifts = await Promise.all(mine.map(async ([giftId, g]) => ({
    giftId, slug: g.slug, title: stories[g.slug]?.title ?? null, author: stories[g.slug]?.author ?? null, cover: stories[g.slug]?.cover ?? null, kind: g.kind, state: g.state,
    note: g.note || '', createdAt: g.at || null, openedAt: g.openedAt || null,
    ...(g.state === 'ready' ? { link: await giftLink(env, giftId) } : {}),
  })));
  return json({ gifts });
}

async function linkAgain(d, env, uid, body) {
  const giftId = body.giftId;
  if (!isId('giftId', giftId)) return fail('not_found', 404, 'There is no such gift.');
  const g = (await d.get(GIFT_PATHS.gift(giftId))).value;
  if (!g || g.from !== uid) return fail('not_found', 404, 'There is no such gift.');
  if (g.state === 'opened') return fail('opened', 409, 'This gift has been opened.');
  if (g.state !== 'ready') return fail('not_ready', 409, 'This gift isn’t ready.');
  return json({ giftId, link: await giftLink(env, giftId) });
}

// ── view: what /gift shows ───────────────────────────────────────────────────────────────────
async function view(d, env, uid, body) {
  const giftId = await readGiftToken(env, body.token);
  if (!giftId) return fail('not_found', 404, 'This gift link isn’t right.');
  const g = (await d.get(GIFT_PATHS.gift(giftId))).value;
  if (!g || g.state === 'pending') return fail('not_found', 404, 'This gift link isn’t right.');
  if (g.state === 'cancelled') return json({ state: 'cancelled' });
  const story = isId('slug', g.slug) ? (await d.get(`cms_stories/${g.slug}`)).value : null;
  if (!isReadableStory(story)) return json({ state: 'unavailable' });
  const [user, opening] = await Promise.all([
    g.from && isId('uid', g.from) ? d.get(`users/${g.from}`).then((r) => r.value) : null,
    readStoryBody(env, g.slug).then((b) => openingLine(cutPreview(b.content).html)).catch(() => ''),
  ]);
  const out = {
    state: g.state, slug: g.slug, title: typeof story.title === 'string' ? story.title : null,
    author: typeof story.author === 'string' ? story.author : null,
    // null when the sender has gone (or shows no name): the tag reads from "a Calvary reader"
    from: g.from ? senderName(user) : null, note: g.from && g.note ? g.note : '', opening,
  };
  if (uid) {
    out.yours = g.from === uid;
    out.openedByYou = g.state === 'opened' && g.openedBy === uid;
  }
  return json(out);
}

// ── received: the reader's own accepted gifts (GIFT-5b, ruling 31: the 'Gifted to you' shelf) ──────
// From gift_grants/{uid}, newest first, at most 50. Each: the story as it stands (title, author, cover),
// the sender's display name read server-side (null once they have gone), the gift's note (gone with the
// sender), when it was accepted, and whether the story is still live: a story taken down is listed with
// available false, and the shelf shows it dimmed. Never a uid or a gift id.
async function received(d, uid) {
  const grants = (await d.get(GIFT_PATHS.grants(uid))).value || {};
  const mine = Object.entries(grants)
    .filter(([slug, g]) => isId('slug', slug) && g && typeof g === 'object' && isId('giftId', g.giftId))
    .sort((x, y) => (Number(y[1].at) || 0) - (Number(x[1].at) || 0))
    .slice(0, RECEIVED_MAX);
  const field = (slug, f) => d.get(`cms_stories/${slug}/${f}`).then((r) => r.value);
  const names = new Map();
  const nameOf = (from) => {
    if (!names.has(from)) names.set(from, d.get(`users/${from}`).then((r) => senderName(r.value)).catch(() => null));
    return names.get(from);
  };
  const gifts = await Promise.all(mine.map(async ([slug, g]) => {
    const [gift, exists, title, author, cover, coverSmall, published] = await Promise.all([
      d.get(GIFT_PATHS.gift(g.giftId)).then((r) => r.value),
      d.get(`cms_stories/${slug}`, { query: '?shallow=true' }).then((r) => r.value !== null),
      field(slug, 'title'), field(slug, 'author'), field(slug, 'cover'), field(slug, 'coverSmall'), field(slug, 'published'),
    ]);
    const from = gift?.from && isId('uid', gift.from) ? gift.from : null;
    const str = (v) => (typeof v === 'string' && v ? v : null);
    return {
      slug, title: str(title), author: str(author), cover: str(coverSmall) || str(cover),
      from: from ? await nameOf(from) : null,
      note: from && typeof gift?.note === 'string' ? gift.note : '',
      at: Number(g.at) || null,
      available: exists && isReadableStory({ published }),
    };
  }));
  console.log(`[gifts] received ok (${gifts.length})`);
  return json({ gifts });
}

// ── accept: one write decides it ─────────────────────────────────────────────────────────────
async function accept(d, env, uid, body, now, launched) {
  const giftId = await readGiftToken(env, body.token);
  if (!giftId) return fail('not_found', 404, 'This gift link isn’t right.');
  const path = GIFT_PATHS.gift(giftId);
  for (let i = 0; i < CAS_TRIES; i++) {
    const { value: g, etag } = await d.get(path, { etag: true });
    if (!g || g.state === 'pending') return fail('not_found', 404, 'This gift link isn’t right.');
    // before launch, only a gift a founder sent can be accepted (by anyone signed in)
    if (!canUseGifts(uid, launched) && !isFounder(g.from)) return fail('not_yet', 403, 'Gifts aren’t open yet.');
    if (g.state === 'cancelled') return fail('cancelled', 410, 'This gift was cancelled.');
    if (g.from && g.from === uid) return fail('own_gift', 409, 'You can’t accept your own gift.');
    if (g.state === 'opened') {
      if (g.openedBy !== uid) return fail('opened', 409, 'This gift has already been opened.');
      // theirs already: make sure the grant is there (a retry after a failed write heals it)
      await grantAndTell(d, uid, giftId, g, Number(g.openedAt) || now);
      return json({ slug: g.slug, href: `/stories/${g.slug}`, already: true });
    }
    if (g.state !== 'ready' || !isId('slug', g.slug)) return fail('not_found', 404, 'This gift link isn’t right.');
    // Ruling 25 (19 Dec 2026): a reader who already holds this story through a gift is refused a
    // second gift of it, and the gift stays ready for someone else. A member may still accept one:
    // a gift outlasts a membership.
    if ((await d.get(GIFT_PATHS.grant(uid, g.slug))).value) return fail('already_yours', 409, 'This story is already yours, from another gift.');
    if (await d.putIf(path, { ...g, state: 'opened', openedAt: now, openedBy: uid }, etag)) {
      await grantAndTell(d, uid, giftId, g, now);
      console.log('[gifts] accept ok');
      return json({ slug: g.slug, href: `/stories/${g.slug}` });
    }
  }
  return fail('busy', 409, 'Try again in a moment.');
}

/** The reader's grant, the sender's list, and the sender's note that it was opened: never who by. */
async function grantAndTell(d, uid, giftId, g, at) {
  const sender = g.from && isId('uid', g.from) ? g.from : null;   // gone when the sender deleted their account
  await d.patch({
    [GIFT_PATHS.grant(uid, g.slug)]: { giftId, at },
    ...(sender ? { [`${GIFT_PATHS.sent(sender, giftId)}/state`]: 'opened', [`${GIFT_PATHS.sent(sender, giftId)}/openedAt`]: at } : {}),
  });
  if (sender) {
    // GIFT-3 (ruling 26): the record carries the story's title, so the bell and the push can name it;
    // a new record is queued for its push (the drain holds it for 08:00 London and the day's cap)
    const id = recordId('gift_opened', giftId);
    const title = await d.get(`cms_stories/${g.slug}/title`).then((r) => (typeof r.value === 'string' ? r.value.slice(0, 200) : null)).catch(() => null);
    const made = await d.putIf(`inbox/${sender}/${id}`, { kind: 'gift_opened', subject: { giftId, slug: g.slug, ...(title ? { title } : {}) }, at }, 'null_etag');
    if (made) await d.patch({ [`${QUEUE}/${queueKey(sender, id)}`]: { uid: sender, rid: id, kind: 'gift_opened', at, dueAt: at } });
  }
}

export const onRequestPost = (context) => handleGifts(context);
