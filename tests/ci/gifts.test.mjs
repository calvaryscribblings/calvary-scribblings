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
  test('until launched, founders only', () => {
    assert.equal(GIFTS_LAUNCHED, false);
    assert.equal(canUseGifts(FOUNDER_UIDS[0]), true);
    assert.equal(canUseGifts('someReaderUid'), false);
  });
  test('the grant /api/story reads', () => {
    assert.equal(giftGrantPath('abc', 'a-story'), 'gift_grants/abc/a-story');
    const id = newGiftId();
    assert.equal(isGiftGrant({ giftId: id, at: 1 }), true);
    for (const v of [null, true, 'x', { giftId: 'short' }, {}]) assert.equal(isGiftGrant(v), false);
  });
});
