// GIFT-1 — the gift rules, pure (app/lib/gifts.js): the free-gift table (Ikenna's rulings, 18–19 Dec
// 2026), the London month, the link's token, the note, what can be gifted, and the opening line.
// Made-up stories only. The Functions run for real in tests/gifts/gifts.emulator.test.mjs.
//
//   node --test tests/ci/gifts.test.mjs      (npm run test:ci)

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  freeGiftAllowance, FREE_GIFTS, giftMonth, isGiftMonth, isGiftable, cleanNote, NOTE_MAX, newGiftId, GIFT_ID_RE,
  signGiftToken, readGiftToken, giftLink, giftKey, openingLine, OPENING_MAX, senderName, GIFTS_LAUNCHED, canUseGifts,
  giftGrantPath, isGiftGrant,
} from '../../app/lib/gifts.js';
import { editionEligibility } from '../../app/lib/editionEligibility.js';
import { londonWallToUtcMs } from '../../app/lib/londonTime.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { isId } from '../../app/lib/ids.js';

const NOW = londonWallToUtcMs('2027-01-10T12:00');
const DAY = 86_400_000;
const paid = (over = {}) => ({ tier: 'gold', interval: 'monthly', rail: 'stripe', stripeSubscriptionId: 'sub_test', status: 'active', currentPeriodEnd: NOW + 20 * DAY, ...over });

describe('the free-gift table (rulings of 18–19 Dec 2026)', () => {
  const rows = [
    // [what, uid, scalar, detail, eligible, reason, cap]
    ['Gold, monthly', 'r', 'gold', paid(), true, 'eligible', 2],
    ['Gold, annual', 'r', 'gold', paid({ interval: 'annual' }), true, 'eligible', 2],
    ['Platinum, monthly', 'r', 'platinum', paid({ tier: 'platinum' }), true, 'eligible', 5],
    ['Platinum, annual, on Paystack', 'r', 'platinum', paid({ tier: 'platinum', interval: 'annual', rail: 'paystack', stripeSubscriptionId: undefined, paystackSubscriptionCode: 'SUB_test' }), true, 'eligible', 5],
    ['cancelled but paid up (still active, cancelAtPeriodEnd)', 'r', 'gold', paid({ cancelAtPeriodEnd: true }), true, 'eligible', 2],
    ['a day pass', 'r', 'free', { pass: { kind: 'day', tier: 'gold', expiresAt: NOW + 3600_000 } }, false, 'pass-only', 0],
    ['a week pass', 'r', 'free', { pass: { kind: 'week', tier: 'gold', expiresAt: NOW + 3 * DAY } }, false, 'pass-only', 0],
    ['past due (a failed payment)', 'r', 'gold', paid({ status: 'past_due' }), false, 'failed-payment', 0],
    ['cancelled and ended', 'r', 'free', paid({ status: 'cancelled' }), false, 'ended', 0],
    ['active but past its period (lapsed)', 'r', 'gold', paid({ currentPeriodEnd: NOW - 1 }), false, 'lapsed', 0],
    ['no membership', 'r', null, null, false, 'no-membership', 0],
    ['a free account', 'r', 'free', { tier: 'free' }, false, 'tier', 0],
    ['comped Gold', 'r', 'gold', { tier: 'gold', comp: true, status: 'active' }, true, 'comp', 2],
    ['comped Platinum (source: comp)', 'r', 'platinum', { tier: 'platinum', source: 'comp' }, true, 'comp', 5],
    ['founder, Platinum on the scalar only', FOUNDER_UIDS[0], 'platinum', null, true, 'founder', 5],
    ['founder, Gold on the billing record', FOUNDER_UIDS[1], 'free', paid(), true, 'founder', 2],
    ['founder with no tier', FOUNDER_UIDS[0], 'free', null, false, 'tier', 0],
  ];
  for (const [what, uid, scalar, detail, eligible, reason, cap] of rows) {
    test(what, () => {
      const a = freeGiftAllowance(uid, scalar, detail, { now: NOW });
      assert.deepEqual([a.eligible, a.reason, a.cap], [eligible, reason, cap]);
    });
  }
  test('Gold two, Platinum five', () => assert.deepEqual({ ...FREE_GIFTS }, { gold: 2, platinum: 5 }));
  test('its own rule: editionEligibility is unchanged and still leaves founders and comps out', () => {
    assert.equal(editionEligibility(FOUNDER_UIDS[0], paid(), { at: NOW }).reason, 'founder');
    assert.equal(editionEligibility('r', { tier: 'gold', comp: true, status: 'active' }, { at: NOW }).reason, 'comp');
  });
  test('the moment judged is required', () => assert.throws(() => freeGiftAllowance('r', 'gold', paid(), {})));
});

describe('the London month: renews at 00:00 London on the 1st', () => {
  const m = (wall) => giftMonth(londonWallToUtcMs(wall));
  test('in winter (GMT): the last minute of December, then 00:00 on 1 January', () => {
    assert.equal(m('2026-12-31T23:59'), '2026-12');
    assert.equal(m('2027-01-01T00:00'), '2027-01');
  });
  test('in summer (BST): 00:00 London on 1 April is 23:00 UTC on 31 March, and already April', () => {
    const t = Date.UTC(2027, 2, 31, 23, 0);
    assert.equal(giftMonth(t), '2027-04');
    assert.equal(giftMonth(t - 1), '2027-03');
    assert.equal(m('2027-04-01T00:00'), '2027-04');
  });
  test('across the clock changes (28 Mar and 31 Oct 2027): the month doesn’t move', () => {
    assert.equal(giftMonth(Date.UTC(2027, 2, 28, 0, 59)), '2027-03');
    assert.equal(giftMonth(Date.UTC(2027, 2, 28, 1, 0)), '2027-03');
    assert.equal(giftMonth(Date.UTC(2027, 9, 31, 0, 30)), '2027-10');
    assert.equal(giftMonth(Date.UTC(2027, 9, 31, 1, 30)), '2027-10');
    // 1 November 00:00 London is GMT again: 00:00 UTC
    assert.equal(giftMonth(Date.UTC(2027, 9, 31, 23, 59, 59)), '2027-10');
    assert.equal(giftMonth(Date.UTC(2027, 10, 1, 0, 0)), '2027-11');
  });
  test('the key’s shape', () => {
    assert.ok(isGiftMonth('2027-01') && !isGiftMonth('2027-13') && !isGiftMonth('2027-1') && !isGiftMonth('../x'));
  });
});

describe('the link: k1.<giftId>.<HMAC>, in the fragment', () => {
  const ENV = { GIFT_LINK_KEY: 'k'.repeat(48) };
  const OTHER = { GIFT_LINK_KEY: 'j'.repeat(48) };
  test('a gift id: 22 characters of base64url, and an id kind', () => {
    for (let i = 0; i < 50; i++) { const id = newGiftId(); assert.match(id, GIFT_ID_RE); assert.ok(isId('giftId', id)); }
    assert.ok(!isId('giftId', 'short') && !isId('giftId', 'x'.repeat(23)) && !isId('giftId', 'a/b' + 'x'.repeat(19)));
  });
  test('it signs and reads back; the link carries it only in the fragment', async () => {
    const id = newGiftId();
    const t = await signGiftToken(ENV, id);
    assert.match(t, /^k1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
    assert.equal(await readGiftToken(ENV, t), id);
    const link = await giftLink(ENV, id);
    assert.equal(link, `https://calvaryscribblings.co.uk/gift#${t}`);
    const u = new URL(link);
    assert.deepEqual([u.pathname, u.search], ['/gift', '']);
  });
  test('tampered, truncated, another key, another version: all refused, the same way', async () => {
    const id = newGiftId();
    const t = await signGiftToken(ENV, id);
    const [v, gid, mac] = t.split('.');
    const flip = (s, i) => s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1);
    const bad = [
      `${v}.${gid}.${flip(mac, 5)}`, `${v}.${flip(gid, 3)}.${mac}`, t.slice(0, -1), `${t}A`, t.slice(0, 30), '',
      `k2.${gid}.${mac}`, `k0.${gid}.${mac}`, `K1.${gid}.${mac}`, `${v}.${gid}`, `${v}..${mac}`, `${v}.${gid}.${mac}.x`,
      ` ${t}`, t.replace('.', '/'), null, undefined, 42, { t },
    ];
    for (const b of bad) assert.equal(await readGiftToken(ENV, b), null, String(b).slice(0, 12));
    assert.equal(await readGiftToken(OTHER, t), null, 'signed with another key');
    assert.equal(await readGiftToken({}, t), null, 'no key at all');
    assert.equal(await readGiftToken({ GIFT_LINK_KEY: 'short' }, t), null, 'a key too short to be one');
  });
  test('without a key nothing is signed', async () => {
    await assert.rejects(signGiftToken({}, newGiftId()));
    await assert.rejects(signGiftToken(ENV, 'not-a-gift-id'));
    assert.equal(giftKey({ GIFT_LINK_KEY: 'x'.repeat(31) }, 'k1'), null);
  });
});

describe('the note, what can be gifted, the opening line, the sender’s name', () => {
  test('the note: plain text up to 140 characters, collapsed; none is ""', () => {
    assert.equal(cleanNote(undefined), '');
    assert.equal(cleanNote('  Read   this\none. '), 'Read this one.');
    assert.equal(cleanNote('é'.repeat(NOTE_MAX)), 'é'.repeat(140));
    assert.equal(cleanNote('😀'.repeat(140)).length, 280, 'counted as a reader counts them');
    assert.equal(cleanNote('x'.repeat(141)), null);
    assert.equal(cleanNote('bad\u0007bell'), null);
    assert.equal(cleanNote(42), null);
  });
  test('giftable: a live story that can lock; not poetry, a Spotlight, a Book Reader title or a draft', () => {
    const base = { title: 'An Invented Story', category: 'fiction', published: true, publishedAtMs: NOW - 100 * DAY };
    assert.equal(isGiftable(base), true);
    assert.equal(isGiftable({ ...base, category: 'poetry' }), false);
    assert.equal(isGiftable({ ...base, category: 'news', subcategory: 'Spotlight' }), false);
    assert.equal(isGiftable({ ...base, readerMode: true }), false);
    assert.equal(isGiftable({ ...base, published: false }), false);
    assert.equal(isGiftable(null), false);
  });
  test('the opening line: the first paragraph’s first sentence, as plain text', () => {
    assert.equal(openingLine('<p class="x">The kettle sang&nbsp;twice. Then it stopped.</p><p>More.</p>'), 'The kettle sang twice.');
    assert.equal(openingLine('<p></p><p>“Who left the gate open?” she asked. Nobody did.</p>'), '“Who left the gate open?” she asked.');
    assert.equal(openingLine('<p>No full stop at all</p>'), 'No full stop at all');
    assert.equal(openingLine('<p><em>Rain</em> &amp; wind &#8212; all night.</p>'), 'Rain & wind — all night.');
    const long = openingLine(`<p>${'word '.repeat(80)}end.</p>`);
    assert.ok([...long].length <= OPENING_MAX + 1 && long.endsWith('…'), long.length);
    assert.equal(openingLine(''), '');
    assert.equal(openingLine(null), '');
  });
  test('the sender’s name: display name, else handle; never an address; null when there is none', () => {
    assert.equal(senderName({ displayName: ' Ada ' }), 'Ada');
    assert.equal(senderName({ handle: 'ada' }), 'ada');
    assert.equal(senderName({}), null);
    assert.equal(senderName(null), null);
  });
});

describe('the switch and the grant', () => {
  test('GIFT-6: launched (Ikenna, 25 Dec 2026): everyone by default', () => {
    assert.equal(GIFTS_LAUNCHED, true);
    assert.equal(canUseGifts(FOUNDER_UIDS[0]), true);
    assert.equal(canUseGifts('someReaderUid'), true);
  });
  test('unlaunched (explicit false), founders only: the path the switch would return to', () => {
    assert.equal(canUseGifts(FOUNDER_UIDS[0], false), true);
    assert.equal(canUseGifts('someReaderUid', false), false);
    for (const v of [undefined, null, 0, 'true', 1]) assert.equal(canUseGifts('someReaderUid', v), v === undefined, `launched=${String(v)}: only true opens it (undefined takes the default)`);
  });
  test('the grant /api/story reads', () => {
    assert.equal(giftGrantPath('abc', 'a-story'), 'gift_grants/abc/a-story');
    const id = newGiftId();
    assert.equal(isGiftGrant({ giftId: id, at: 1 }), true);
    for (const v of [null, true, 'x', { giftId: 'short' }, {}]) assert.equal(isGiftGrant(v), false);
  });
});

// ── GIFT-2 ──────────────────────────────────────────────────────────────────────────────────
import {
  GIFTS_ON_SALE, giftPrice, giftPaidRight, buildGiftReference, parseGiftReference, isGiftReference, isGiftSession,
} from '../../app/lib/gifts.js';
import { isPassReference, buildPassReference } from '../../app/lib/membershipPasses.js';
import { parsePaystackReference } from '../../functions/api/bookstore/_lib.js';
import { isBookPayment } from '../../functions/api/bookstore/stripe-webhook.js';
import { GROUP_CAP } from '../../app/lib/searchIndex.js';

describe('GIFT-2: paid gifts, pure', () => {
  test('GIFT-4: on sale (Ikenna’s word, 19 Dec 2026); GIFT-6: launched (25 Dec 2026)', () => {
    assert.equal(GIFTS_ON_SALE, true);
    assert.equal(GIFTS_LAUNCHED, true);
  });
  test('GIFT-4: checkout is gated on the founder check before any provider, and no other checkout can start a gift payment', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const src = readFileSync(new URL('../../functions/api/gifts.js', import.meta.url), 'utf8');
    const gate = src.indexOf("if (action !== 'view' && action !== 'accept' && !canUseGifts(uid, launched))");
    assert.ok(gate > 0, 'the founders-only gate');
    for (const later of ['await limit(', 'mintAccessToken(env.', "action === 'checkout') return await checkout("]) {
      assert.ok(src.indexOf(later) > gate, `the gate comes before ${later}`);
    }
    // every other Function that opens a Stripe session or a Paystack transaction sets its own kind
    // (never 'gift') and builds its own reference (never gf.), so only /api/gifts can make a gift's payment
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const root = new URL('../../functions/', import.meta.url).pathname;
    const openers = walk(root).filter((f) => f.endsWith('.js') && !f.endsWith('/api/gifts.js'))
      .filter((f) => /checkout\/sessions['"`]|transaction\/initialize/.test(readFileSync(f, 'utf8')))
      .filter((f) => !/webhook|return-status/.test(f));
    assert.ok(openers.length >= 6, `found the other checkouts (${openers.length})`);
    for (const f of openers) {
      const t = readFileSync(f, 'utf8');
      assert.ok(!/kind\]?['"]?\s*[,:]\s*['"]gift['"]/.test(t) && !/buildGiftReference|['"`]gf\./.test(t), f.slice(root.length));
    }
  });
  test('the price is the day pass’s, from the catalogue, by currency; nothing else is a price', () => {
    assert.deepEqual(giftPrice('gbp'), { currency: 'gbp', rail: 'stripe', amount: 100 });
    assert.deepEqual(giftPrice('USD'), { currency: 'usd', rail: 'stripe', amount: 149 });
    assert.deepEqual(giftPrice('ngn'), { currency: 'ngn', rail: 'paystack', amount: 30000 });
    for (const c of ['eur', '', null, 'gbpx']) assert.equal(giftPrice(c), null, String(c));
    assert.equal(giftPaidRight(100, 'gbp'), true);
    assert.equal(giftPaidRight(99, 'gbp'), false, 'underpaid');
    assert.equal(giftPaidRight(100, 'eur'), false, 'wrong currency');
    assert.equal(giftPaidRight(100, 'usd'), false, 'the pound amount in dollars');
    assert.equal(giftPaidRight(30000, 'ngn'), true);
    assert.equal(giftPaidRight('30000', 'NGN'), true);
  });
  test('a Paystack gift reference: gf.<hex>.<nonce>, back to its gift id; apart from mp., ms. and cs.', () => {
    for (let i = 0; i < 40; i++) {
      const id = newGiftId();
      const ref = buildGiftReference(id);
      assert.match(ref, /^gf\.[0-9a-f]{32}\.[0-9a-f]{12}$/);
      assert.deepEqual(parseGiftReference(ref), { giftId: id });
      assert.equal(isPassReference(ref), false);
      assert.equal(parsePaystackReference(ref), null, 'never a book’s');
    }
    assert.equal(isGiftReference(buildPassReference('abc123', 'day', 'aaaaaaaaaaaa')), false);
    for (const bad of ['gf.', 'gf.zz.aaaaaaaa', `gf.${'0'.repeat(31)}.aaaaaaaa`, 'ms.x', 'cs.x', null]) assert.equal(isGiftReference(bad), false, String(bad));
  });
  test('a gift session is marked by its own kind; the book webhook acts only on books', () => {
    assert.equal(isGiftSession({ mode: 'payment', metadata: { kind: 'gift' } }), true);
    assert.equal(isGiftSession({ mode: 'payment', metadata: { kind: 'pass' } }), false);
    assert.equal(isBookPayment({ metadata: { uid: 'u', titleId: 't' } }), true, 'a book carries no kind');
    assert.equal(isBookPayment({ metadata: { kind: 'book' } }), true);
    for (const kind of ['gift', 'pass', 'anything-new']) assert.equal(isBookPayment({ metadata: { kind } }), false, kind);
  });
  test('the opening line skips front matter the way the drop cap does: an epigraph, a content note, a part heading', () => {
    const html = '<p><em>“An invented epigraph, entirely in italics.”</em></p>'
      + '<p class="intro-note">A made-up content note.</p>'
      + '<p>PART ONE</p>'
      + '<p>The real opening of an invented story begins here. It goes on.</p>';
    assert.equal(openingLine(html), 'The real opening of an invented story begins here.');
    assert.equal(openingLine('<blockquote><p>A quoted block first.</p></blockquote><p>Then the story starts. More.</p>'), 'Then the story starts.');
    assert.equal(openingLine('<p class="intro-note">Only a note.</p>'), '', 'no prose at all: no opening line');
  });
  test('ruling 27: the search group cap is 78, nine above Drama’s 69', () => assert.equal(GROUP_CAP, 78));
});

// ── GIFT-2.1: the ledger's start is the moment it went live, never later ──────────────────────
import { LEDGER_FROM_MS } from '../../functions/api/_paymentRefs.js';
describe('GIFT-2.1: the payment ledger’s start time', () => {
  test('it is 08:46 UTC on 19 Dec 2026, when GIFT-2 was first served, and not after the deploy', () => {
    assert.equal(LEDGER_FROM_MS, Date.parse('2026-12-19T08:46:00Z'));
    assert.ok(LEDGER_FROM_MS <= Date.parse('2026-12-19T08:46:35Z'), 'no later than the moment 3e68b109 was seen served');
  });
});

// ── GIFT-3: the bell row and its push (ruling 26) ─────────────────────────────────────────────
import { fromInbox, headline, secondLine } from '../../app/lib/bell.js';
import { pushWords } from '../../app/lib/pushWords.js';
import { kindAllowed, pushesPersonally } from '../../app/lib/pushP4.js';
import { freeLeftLine, renewLine, payLabel, sentState, inWords as giftWords } from '../../app/lib/giftUi.js';
import { visibleAccountLinks, ACCOUNT_LINKS } from '../../app/lib/accountPage.js';

describe('GIFT-3: the bell draws gift_opened, and it pushes the same words', () => {
  const rec = { kind: 'gift_opened', subject: { giftId: 'AbCdEfGhIjKlMnOpQrStUv', slug: 'an-invented-story', title: 'An Invented Story' }, at: 1 };
  test('‘Your gift of <i>Title</i> was opened.’, to /gifts, never the opener', () => {
    const row = fromInbox('gift_opened:AbCdEfGhIjKlMnOpQrStUv', rec);
    assert.deepEqual(headline(row, {}), [{ text: 'Your gift of ' }, { title: 'An Invented Story' }, { text: ' was opened.' }]);
    assert.equal(row.href, '/gifts');
    assert.equal(row.actor, null);
    assert.equal(row.tile, 'gift');
    assert.equal(secondLine(row, {}), null);
  });
  test('the push: the same sentence; it opens the notifications list, which the app already handles', () => {
    const row = fromInbox('gift_opened:AbCdEfGhIjKlMnOpQrStUv', rec);
    const w = pushWords(row, {});
    assert.equal(w.body, 'Your gift of An Invented Story was opened.');
    assert.equal(w.url, '/notifications');
    assert.equal(w.channelId, 'your_writing');
    assert.equal(pushesPersonally('gift_opened'), true, 'at once: held for 08:00 and the day’s cap by the drain');
    assert.equal(kindAllowed('gift_opened', {}, {}), true, 'no switch of its own');
  });
});

describe('GIFT-3: the sheet’s and page’s words', () => {
  test('numbers in words, from the real allowance', () => {
    assert.equal(freeLeftLine(1, 2), 'One of your two free gifts left this month.');
    assert.equal(freeLeftLine(5, 5), 'Five of your five free gifts left this month.');
    assert.equal(giftWords(11), '11');
  });
  test('the renewal is the 1st of the next London month', () => {
    assert.equal(renewLine('2026-12'), 'Your free gifts renew on 1 January.');
    assert.equal(renewLine('2027-01'), 'Your free gifts renew on 1 February.');
    assert.equal(renewLine(Date.parse('2027-03-31T23:30:00Z')), 'Your free gifts renew on 1 May.', '00:30 on 1 April in London');
  });
  test('the price by the reader’s currency', () => {
    assert.deepEqual(['gbp', 'usd', 'ngn'].map(payLabel), ['Pay £1 and get the link', 'Pay $1.49 and get the link', 'Pay ₦300 and get the link']);
  });
  test('a sent gift’s state', () => {
    assert.equal(sentState({ state: 'ready' }), 'Waiting to be opened');
    assert.equal(sentState({ state: 'opened', openedAt: Date.parse('2026-12-19T12:00:00Z') }), 'Opened 19 December');
    assert.equal(sentState({ state: 'cancelled' }), 'Withdrawn');
  });
  test('/account’s fifth way on: everyone since the launch (GIFT-6); founders only when unlaunched', () => {
    assert.deepEqual(visibleAccountLinks(FOUNDER_UIDS[0]).map((l) => l.href), ACCOUNT_LINKS.map((l) => l.href));
    assert.deepEqual(visibleAccountLinks('someReaderUid').map((l) => l.href), ACCOUNT_LINKS.map((l) => l.href));
    assert.deepEqual(visibleAccountLinks(FOUNDER_UIDS[0], false).map((l) => l.href), ACCOUNT_LINKS.map((l) => l.href));
    assert.ok(!visibleAccountLinks('someReaderUid', false).some((l) => l.href === '/gifts'));
  });
});
