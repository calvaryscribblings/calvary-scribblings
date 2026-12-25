// GIFT-2 — paid gifts and the two pass holes, run FOR REAL through the Functions against the Auth and
// database emulators (tests/fifty-to-one/harness.mjs). Stripe and Paystack are STUBBED in the process
// (harness hooks): no call reaches either, and every webhook event is signed here with a test secret.
// Made-up stories only.
//
//   · checkout refused while GIFTS_ON_SALE is off; on both rails the price from the catalogue and the
//     gift in the payment's own metadata; the giftable check again
//   · a payment confirmed at the exact amount and currency makes the gift; status waits for it;
//     underpaid and wrong-currency gifts refused and logged loudly, on each rail
//   · a redelivered gift event changes nothing
//   · refunds and disputes: an unopened gift cancelled, an opened one kept, a partial refund kept
//   · the book webhook ignores a gift
//   · a naira pass: underpaid and wrong currency refused; an older pass payment delivered again changes
//     nothing; one from before the ledger goes to a human
//
//   npm run test:gifts:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleGifts } from '../../functions/api/gifts.js';
import { onRequestPost as membershipStripe } from '../../functions/api/membership/stripe-webhook.js';
import { onRequestPost as bookStripe } from '../../functions/api/bookstore/stripe-webhook.js';
import { onRequestPost as paystackHook } from '../../functions/api/bookstore/paystack-webhook.js';
import { GIFT_PATHS, signGiftToken, buildGiftReference, newGiftId } from '../../app/lib/gifts.js';
import { buildPassReference } from '../../app/lib/membershipPasses.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV as FTO_ENV, install, put, get, wipe, tokenFor, clearAccounts, refused, hooks } from '../fifty-to-one/harness.mjs';

const ENV = Object.freeze({
  ...FTO_ENV, GIFT_LINK_KEY: 'test-only-gift-link-key-'.repeat(3),
  STRIPE_SECRET_KEY: 'sk_test_gift2', STRIPE_MEMBERSHIP_WEBHOOK_SECRET: 'whsec_test_membership', STRIPE_WEBHOOK_SECRET: 'whsec_test_books',
  PAYSTACK_SECRET_KEY: 'sk_test_paystack_gift2', MONEY_ALERT_EMAIL: 'alerts@example.test',
});
const SLUG = 'an-invented-story';
const POEM = 'an-invented-poem';
const DAY = 86_400_000;
const PAID = Date.parse('2027-01-02T10:00:00Z');   // after the payment ledger began
let sender, reader;
let stripeCalls, paystackCalls, sessionsByPi, charges, txns, errors;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await clearAccounts();
  sender = await tokenFor({ uid: FOUNDER_UIDS[0] });
  reader = await tokenFor();
  await put(`cms_stories/${SLUG}`, { title: 'An Invented Story', author: 'A. Writer', category: 'fiction', published: true, publishedAtMs: Date.now() - 90 * DAY });
  await put(`story_bodies/${SLUG}`, { content: '<p>An invented first line. Then more.</p>' });
  await put(`cms_stories/${POEM}`, { title: 'An Invented Poem', author: 'A. Poet', category: 'poetry', published: true, publishedAtMs: Date.now() - 90 * DAY });
  stripeCalls = []; paystackCalls = []; sessionsByPi = {}; charges = {}; txns = {}; errors = [];
  hooks.before = async (url, init) => {
    const ok = (v) => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.startsWith('https://api.stripe.com/')) {
      stripeCalls.push({ url, method: init.method || 'GET', body: init.body ? String(init.body) : '' });
      const u = new URL(url);
      if (u.pathname === '/v1/checkout/sessions' && init.method === 'POST') return ok({ id: 'cs_test_made', url: 'https://checkout.stripe.test/pay' });
      if (u.pathname === '/v1/checkout/sessions') return ok({ data: sessionsByPi[u.searchParams.get('payment_intent')] ? [{ id: sessionsByPi[u.searchParams.get('payment_intent')] }] : [] });
      if (u.pathname.startsWith('/v1/charges/')) return ok(charges[u.pathname.split('/').pop()]);
      return new Response('{}', { status: 404 });
    }
    if (url.startsWith('https://api.paystack.co/')) {
      paystackCalls.push({ url, method: init.method || 'GET', body: init.body ? String(init.body) : '' });
      if (url.includes('/transaction/initialize')) return ok({ status: true, data: { authorization_url: 'https://paystack.test/pay' } });
      const m = /\/transaction\/verify\/(.+)$/.exec(url);
      if (m) { const t = txns[decodeURIComponent(m[1])]; return t ? ok({ status: true, data: t }) : new Response('{"status":false}', { status: 404 }); }
      return new Response('{}', { status: 404 });
    }
    return null;
  };
});
after(() => { hooks.before = null; return clearAccounts(); });

// console.error, captured: "logged loudly"
const realError = console.error;
const loud = async (fn) => { console.error = (...a) => { errors.push(a.join(' ')); }; try { return await fn(); } finally { console.error = realError; } };

const gifts = async (who, body, opts = {}) => {
  const res = await handleGifts({ env: ENV, request: new Request('https://x.test/api/gifts', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${who.idToken}` }, body: JSON.stringify(body) }) }, { limit: async () => ({ ok: true }), launched: true, ...opts });
  return { status: res.status, body: await res.json() };
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function signStripe(body, secret) {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `t=${t},v1=${hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)))}`;
}
async function signPaystack(body) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(ENV.PAYSTACK_SECRET_KEY), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
}
let evt = 0;
const stripeEvent = async (hook, secret, type, object) => {
  const body = JSON.stringify({ id: `evt_${++evt}`, type, data: { object } });
  const res = await hook({ env: ENV, request: new Request('https://x.test/hook', { method: 'POST', headers: { 'Stripe-Signature': await signStripe(body, secret) }, body }) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const membershipEvent = (type, object) => stripeEvent(membershipStripe, ENV.STRIPE_MEMBERSHIP_WEBHOOK_SECRET, type, object);
const bookEvent = (type, object) => stripeEvent(bookStripe, ENV.STRIPE_WEBHOOK_SECRET, type, object);
const paystackEvent = async (event, data) => {
  const body = JSON.stringify({ event, domain: 'test', data });
  const res = await paystackHook({ env: ENV, request: new Request('https://x.test/paystack', { method: 'POST', headers: { 'x-paystack-signature': await signPaystack(body) }, body }) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const giftSession = (giftId, over = {}) => ({
  id: `cs_test_${giftId.slice(0, 6)}`, object: 'checkout.session', mode: 'payment', payment_status: 'paid',
  amount_total: 100, currency: 'gbp', client_reference_id: sender.uid, payment_intent: `pi_${giftId.slice(0, 8)}`,
  created: Math.floor(PAID / 1000), metadata: { uid: sender.uid, kind: 'gift', giftId, slug: SLUG, note: 'For you.' }, ...over,
});
const failures = async () => Object.values((await get('ops/money_failures')) || {});
const tokenOf = (giftId) => signGiftToken(ENV, giftId);

// GIFT-4: while GIFTS_LAUNCHED is off, checkout answers founders only WHATEVER GIFTS_ON_SALE says. A
// non-founder is refused (403 not_yet) before the limiter, the database and any provider: on both
// rails, in every currency, with the sale switch on and off, and as a listed test buyer on test keys.
// Then, through the Function's own defaults (launched, GIFT-6, 25 Dec 2026), the same reader reaches
// the provider: the unlaunched path is proved against an explicit `launched: false`.
test('GIFT-4: until launch, checkout is founders only whatever GIFTS_ON_SALE says; a non-founder never reaches a provider', async () => {
  await put(`ops/test_buyers/${reader.uid}`, true);   // test keys + a listed test buyer: still refused
  const direct = async (who, body, opts) => {
    let limited = 0;
    const res = await handleGifts({ env: ENV, request: new Request('https://x.test/api/gifts', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${who.idToken}` }, body: JSON.stringify(body) }) },
      { limit: async () => { limited++; return { ok: true }; }, ...opts });
    return { status: res.status, body: await res.json(), limited };
  };
  const runs = [{ launched: false, onSale: true }, { launched: false, onSale: false }, { launched: false } /* the sale switch at its deployed value */];
  for (const opts of runs) {
    for (const currency of ['gbp', 'usd', 'ngn']) {
      for (const extra of [{}, { idToken: reader.idToken }, { free: true, uid: FOUNDER_UIDS[0] }]) {
        const r = await direct(reader, { action: 'checkout', slug: SLUG, currency, note: 'x', ...extra }, opts);
        assert.deepEqual([r.status, r.body.code, r.limited], [403, 'not_yet', 0], `${JSON.stringify(opts)} ${currency}`);
      }
    }
  }
  assert.deepEqual([stripeCalls.length, paystackCalls.length], [0, 0], 'no provider was called for a non-founder');
  assert.equal(await get('gifts'), null);
  // the same calls from a founder do reach the provider once on sale (the deployed defaults included,
  // now that GIFTS_ON_SALE is on), so the refusal above is the founder check and nothing else
  for (const currency of ['gbp', 'ngn']) {
    const f = await direct(sender, { action: 'checkout', slug: SLUG, currency }, { launched: false, onSale: true });
    assert.equal(f.status, 200, currency);
  }
  const d = await direct(sender, { action: 'checkout', slug: SLUG, currency: 'gbp' }, {});
  assert.equal(d.status, 200, 'the deployed defaults: on sale, founders through');
  assert.deepEqual([stripeCalls.length, paystackCalls.length], [2, 1]);
  // GIFT-6: the deployed defaults are launched, so a reader now reaches the provider too
  const r = await direct(reader, { action: 'checkout', slug: SLUG, currency: 'gbp' }, {});
  assert.equal(r.status, 200, 'launched: a reader through');
  assert.deepEqual([stripeCalls.length, paystackCalls.length], [3, 1]);
});

test('checkout is refused while GIFTS_ON_SALE is off, before any provider is called', async () => {
  for (const currency of ['gbp', 'usd', 'ngn']) {
    const r = await gifts(sender, { action: 'checkout', slug: SLUG, currency }, { onSale: false });
    assert.deepEqual([r.status, r.body.code], [409, 'not_configured'], currency);
  }
  assert.deepEqual([stripeCalls.length, paystackCalls.length], [0, 0]);
  assert.equal(await get('gifts'), null);
});

test('checkout on both rails: the price from the catalogue (never the browser), the gift in the payment’s own metadata, the giftable check again', async () => {
  const s = await gifts(sender, { action: 'checkout', slug: SLUG, currency: 'gbp', note: 'For  you.', amount: 1, unit_amount: 1 }, { onSale: true });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.deepEqual([s.body.url, s.body.rail], ['https://checkout.stripe.test/pay', 'stripe']);
  const form = new URLSearchParams(stripeCalls[0].body);
  assert.deepEqual([form.get('mode'), form.get('line_items[0][price_data][currency]'), form.get('line_items[0][price_data][unit_amount]')], ['payment', 'gbp', '100']);
  assert.deepEqual([form.get('metadata[kind]'), form.get('metadata[giftId]'), form.get('metadata[slug]'), form.get('metadata[note]'), form.get('metadata[uid]')], ['gift', s.body.giftId, SLUG, 'For you.', sender.uid]);
  assert.deepEqual([form.get('payment_intent_data[metadata][kind]'), form.get('payment_intent_data[metadata][giftId]')], ['gift', s.body.giftId]);
  assert.equal((await gifts(sender, { action: 'checkout', slug: SLUG, currency: 'usd' }, { onSale: true })).status, 200);
  assert.equal(new URLSearchParams(stripeCalls[1].body).get('line_items[0][price_data][unit_amount]'), '149');
  const p = await gifts(sender, { action: 'checkout', slug: SLUG, currency: 'ngn' }, { onSale: true });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const init = JSON.parse(paystackCalls[0].body);
  assert.deepEqual([init.amount, init.currency, init.reference, init.metadata.kind, init.metadata.giftId, init.metadata.slug], [30000, 'NGN', init.reference, 'gift', p.body.giftId, SLUG]);
  assert.match(init.reference, /^gf\.[0-9a-f]{32}\.[0-9a-f]{12}$/);
  assert.ok(!('plan' in init), 'a one-off charge');
  // nothing is written at checkout: the payment makes the gift
  assert.equal(await get('gifts'), null);
  assert.equal((await gifts(sender, { action: 'checkout', slug: POEM, currency: 'gbp' }, { onSale: true })).body.code, 'not_giftable');
  assert.equal((await gifts(sender, { action: 'checkout', slug: SLUG, currency: 'eur' }, { onSale: true })).body.code, 'currency');
  assert.equal((await gifts(reader, { action: 'checkout', slug: SLUG, currency: 'gbp' }, { onSale: true, launched: false })).body.code, 'not_yet', 'founders only until launch');
});

test('Stripe: a payment confirmed at the exact amount makes the gift; status waits, then shows it; a redelivery changes nothing', async () => {
  const giftId = newGiftId();
  assert.deepEqual((await gifts(sender, { action: 'status', giftId })).body, { giftId, state: 'waiting' });
  const r = await membershipEvent('checkout.session.completed', giftSession(giftId));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const g = await get(GIFT_PATHS.gift(giftId));
  assert.deepEqual([g.state, g.kind, g.from, g.slug, g.note, g.payment.rail, g.payment.amount, g.payment.currency], ['ready', 'paid', sender.uid, SLUG, 'For you.', 'stripe', 100, 'gbp']);
  assert.deepEqual((await get(GIFT_PATHS.sent(sender.uid, giftId))).state, 'ready');
  const st = await gifts(sender, { action: 'status', giftId });
  assert.equal(st.body.state, 'ready');
  assert.match(st.body.link, /\/gift#k1\./);
  assert.equal((await gifts(reader, { action: 'status', giftId })).status, 404, 'only its sender');
  // a redelivery, even after the gift has been opened: nothing changes
  assert.equal((await gifts(reader, { action: 'accept', token: await tokenOf(giftId) })).status, 200);
  const opened = await get(GIFT_PATHS.gift(giftId));
  await membershipEvent('checkout.session.completed', giftSession(giftId));
  await membershipEvent('checkout.session.async_payment_succeeded', giftSession(giftId));
  assert.deepEqual(await get(GIFT_PATHS.gift(giftId)), opened, 'untouched');
  assert.equal(Object.keys(await get('gifts')).length, 1, 'one gift');
});

test('Stripe: an underpaid gift and a wrong-currency gift are refused, logged loudly, and sent to a human', async () => {
  const a = newGiftId(), b = newGiftId();
  await loud(async () => {
    await membershipEvent('checkout.session.completed', giftSession(a, { amount_total: 50 }));
    await membershipEvent('checkout.session.completed', giftSession(b, { currency: 'eur' }));
  });
  assert.equal(await get(GIFT_PATHS.gift(a)), null);
  assert.equal(await get(GIFT_PATHS.gift(b)), null);
  assert.equal(errors.filter((e) => e.includes('REFUSED')).length, 2);
  assert.equal((await failures()).filter((f) => f.kind === 'review').length, 2, 'recorded for a human (ops/money_failures)');
});

test('Stripe: a full refund and a dispute cancel an unopened gift (view says so, accept refuses); an opened gift and a partial refund keep it', async () => {
  const [g1, g2, g3, g4] = [newGiftId(), newGiftId(), newGiftId(), newGiftId()];
  for (const id of [g1, g2, g3, g4]) {
    const s = giftSession(id);
    sessionsByPi[s.payment_intent] = s.id;
    await membershipEvent('checkout.session.completed', s);
  }
  const charge = (id, over = {}) => ({ id: `ch_${id.slice(0, 6)}`, object: 'charge', payment_intent: giftSession(id).payment_intent, refunded: true, metadata: { uid: sender.uid, kind: 'gift', giftId: id }, ...over });
  // g1: full refund, unopened → cancelled
  await membershipEvent('charge.refunded', charge(g1));
  assert.equal((await get(GIFT_PATHS.gift(g1))).state, 'cancelled');
  assert.equal((await get(GIFT_PATHS.sent(sender.uid, g1))).state, 'cancelled');
  assert.deepEqual((await gifts(reader, { action: 'view', token: await tokenOf(g1) })).body, { state: 'cancelled' });
  assert.deepEqual([(await gifts(reader, { action: 'accept', token: await tokenOf(g1) })).status], [410]);
  // g2: a dispute, unopened → cancelled
  charges[`ch_${g2.slice(0, 6)}`] = charge(g2, { refunded: false });
  await membershipEvent('charge.dispute.created', { id: 'dp_1', object: 'dispute', charge: `ch_${g2.slice(0, 6)}`, payment_intent: giftSession(g2).payment_intent });
  assert.equal((await get(GIFT_PATHS.gift(g2))).state, 'cancelled');
  // g3: opened, then fully refunded → kept
  assert.equal((await gifts(reader, { action: 'accept', token: await tokenOf(g3) })).status, 200);
  await membershipEvent('charge.refunded', charge(g3));
  assert.equal((await get(GIFT_PATHS.gift(g3))).state, 'opened', 'an opened gift stays with its reader');
  // g4: a partial refund → kept, ready
  await membershipEvent('charge.refunded', charge(g4, { refunded: false, amount_refunded: 50 }));
  assert.equal((await get(GIFT_PATHS.gift(g4))).state, 'ready');
});

test('Stripe: a refund that arrives before its payment event means the gift is never made', async () => {
  const id = newGiftId();
  const s = giftSession(id);
  sessionsByPi[s.payment_intent] = s.id;
  await membershipEvent('charge.refunded', { id: 'ch_early', object: 'charge', payment_intent: s.payment_intent, refunded: true, metadata: { uid: sender.uid, kind: 'gift', giftId: id } });
  await membershipEvent('checkout.session.completed', s);
  assert.equal(await get(GIFT_PATHS.gift(id)), null);
});

test('the book webhook acts only on books: a gift’s session and its refund are never its business', async () => {
  const id = newGiftId();
  const r1 = await bookEvent('checkout.session.completed', giftSession(id));
  const r2 = await bookEvent('charge.refunded', { id: 'ch_g', object: 'charge', payment_intent: 'pi_g', refunded: true, metadata: { uid: sender.uid, kind: 'gift', giftId: id } });
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal(await get(GIFT_PATHS.gift(id)), null);
  assert.equal(await get(`bookstore_purchases/${sender.uid}`), null);
  assert.deepEqual(await failures(), [], 'not even a review');
  assert.equal(stripeCalls.length, 0);
});

test('Paystack: a confirmed gift charge makes the gift; underpaid and wrong currency refused loudly; a refund cancels; a partial keeps; a redelivery changes nothing', async () => {
  const mk = (id, over = {}) => {
    const ref = buildGiftReference(id);
    txns[ref] = { status: 'success', reference: ref, amount: 30000, currency: 'NGN', paid_at: new Date(PAID).toISOString(), metadata: { uid: sender.uid, kind: 'gift', giftId: id, slug: SLUG, note: 'Yours.' }, ...over };
    return ref;
  };
  const [ok, under, wrong, refundMe, partial] = [newGiftId(), newGiftId(), newGiftId(), newGiftId(), newGiftId()];
  const refOk = mk(ok);
  assert.equal((await paystackEvent('charge.success', { reference: refOk, status: 'success' })).status, 200);
  const g = await get(GIFT_PATHS.gift(ok));
  assert.deepEqual([g.state, g.kind, g.payment.rail, g.payment.amount, g.payment.currency, g.note], ['ready', 'paid', 'paystack', 30000, 'ngn', 'Yours.']);
  await paystackEvent('charge.success', { reference: refOk, status: 'success' });
  assert.deepEqual(await get(GIFT_PATHS.gift(ok)), g, 'a redelivery changes nothing');
  await loud(async () => {
    await paystackEvent('charge.success', { reference: mk(under, { amount: 20000 }), status: 'success' });
    await paystackEvent('charge.success', { reference: mk(wrong, { currency: 'USD' }), status: 'success' });
  });
  assert.equal(await get(GIFT_PATHS.gift(under)), null);
  assert.equal(await get(GIFT_PATHS.gift(wrong)), null);
  assert.equal(errors.filter((e) => e.includes('REFUSED')).length, 2);
  const refR = mk(refundMe);
  await paystackEvent('charge.success', { reference: refR, status: 'success' });
  await paystackEvent('refund.processed', { transaction_reference: refR, status: 'processed', amount: 30000 });
  assert.equal((await get(GIFT_PATHS.gift(refundMe))).state, 'cancelled');
  const refP = mk(partial);
  await paystackEvent('charge.success', { reference: refP, status: 'success' });
  await paystackEvent('refund.processed', { transaction_reference: refP, status: 'processed', amount: 10000 });
  assert.equal((await get(GIFT_PATHS.gift(partial))).state, 'ready', 'a partial refund keeps the gift');
  // a gift reference never reaches the membership or the book code
  assert.equal(await get(`memberships/${sender.uid}`), null);
  assert.equal(await get(`bookstore_purchases/${sender.uid}`), null);
});

test('a naira pass: underpaid and wrong currency refused loudly; an older pass payment delivered again changes nothing; one from before the ledger goes to a human', async () => {
  const pay = (kind, nonce, over = {}) => {
    const ref = buildPassReference(reader.uid, kind, nonce);
    txns[ref] = { status: 'success', reference: ref, amount: kind === 'day' ? 30000 : 50000, currency: 'NGN', paid_at: new Date(PAID).toISOString(), ...over };
    return ref;
  };
  await loud(async () => {
    await paystackEvent('charge.success', { reference: pay('day', 'aaaaaaaaaaaa', { amount: 100 }), status: 'success' });
    await paystackEvent('charge.success', { reference: pay('day', 'bbbbbbbbbbbb', { currency: 'GHS' }), status: 'success' });
  });
  assert.equal(await get(`memberships/${reader.uid}/pass`), null, 'nothing granted');
  assert.equal(errors.filter((e) => e.includes('REFUSED')).length, 2);
  // two genuine payments, then the OLDER one delivered again
  const first = pay('day', 'cccccccccccc');
  const second = pay('week', 'dddddddddddd');
  await paystackEvent('charge.success', { reference: first, status: 'success' });
  await paystackEvent('charge.success', { reference: second, status: 'success' });
  const pass = await get(`memberships/${reader.uid}/pass`);
  assert.equal(pass.ref, second);
  await paystackEvent('charge.success', { reference: first, status: 'success' });
  assert.deepEqual(await get(`memberships/${reader.uid}/pass`), pass, 'the older payment, again: the pass unchanged');
  // a payment from before the ledger existed, not the pass on record: a human decides
  const old = pay('day', 'eeeeeeeeeeee', { paid_at: '2026-12-01T10:00:00.000Z' });
  const before = (await failures()).length;
  await paystackEvent('charge.success', { reference: old, status: 'success' });
  assert.deepEqual(await get(`memberships/${reader.uid}/pass`), pass, 'not applied');
  assert.equal((await failures()).length, before + 1, 'sent to review');
});

test('GIFT-2.1: a pass paid after the ledger went live (09:00 UTC on 19 Dec), first delivery, is granted, not reviewed; one paid before it, again and not on record, still goes to review', async () => {
  const pay = (kind, nonce, paidAt) => {
    const ref = buildPassReference(reader.uid, kind, nonce);
    txns[ref] = { status: 'success', reference: ref, amount: kind === 'day' ? 30000 : 50000, currency: 'NGN', paid_at: paidAt };
    return ref;
  };
  const before = (await failures()).length;
  // paid at 09:00 UTC on 19 Dec: after the ledger went live, before GIFT-2's wrong 18:00 cutoff
  const fresh = pay('day', 'f1f1f1f1f1f1', '2026-12-19T09:00:00.000Z');
  assert.equal((await paystackEvent('charge.success', { reference: fresh, status: 'success' })).status, 200);
  const pass = await get(`memberships/${reader.uid}/pass`);
  assert.equal(pass?.ref, fresh, 'granted on its first delivery');
  assert.equal((await failures()).length, before, 'not sent to review');
  // paid at 08:00 UTC, before the ledger, delivered again and not the pass on record
  const old = pay('day', 'f2f2f2f2f2f2', '2026-12-19T08:00:00.000Z');
  await paystackEvent('charge.success', { reference: old, status: 'success' });
  assert.deepEqual(await get(`memberships/${reader.uid}/pass`), pass, 'not applied');
  assert.equal((await failures()).length, before + 1, 'sent to review');
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
