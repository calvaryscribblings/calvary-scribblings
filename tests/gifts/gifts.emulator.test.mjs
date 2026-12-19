// GIFT-1 — /api/gifts, run FOR REAL against the Auth and database emulators (demo-calvary-fto, through
// tests/fifty-to-one/harness.mjs: every outbound call goes to an emulator or is refused). Made-up stories
// only; nothing reaches production.
//
//   · founders only until the switch; `view` for anyone
//   · free gifts: the allowance, create, list, link; the London month's count
//   · THE RACES: two accepts at once (one wins); two free sends at once with one left (one gets it)
//   · accept: the sender can't; the first reader keeps it; the grant; gift_opened with no opener
//   · tampered, truncated and other-version tokens
//   · a deletion: the sender's gifts still work unsigned; the reader's grants go
//   · the limiter, for real; the grant through /api/story
//
//   npm run test:gifts:emulator

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { handleGifts } from '../../functions/api/gifts.js';
import { onRequest as storyRequest } from '../../functions/api/story.js';
import { planOwned } from '../../functions/api/account/_deletion.js';
import { giftMonth, signGiftToken, GIFT_PATHS } from '../../app/lib/gifts.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { ENV as FTO_ENV, install, put, get, wipe, tokenFor, clearAccounts, refused } from '../fifty-to-one/harness.mjs';

const ENV = Object.freeze({ ...FTO_ENV, GIFT_LINK_KEY: 'test-only-gift-link-key-'.repeat(3) });
const NOW = Date.parse('2027-01-10T12:00:00Z');
const MONTH = giftMonth(NOW);
const SLUG = 'an-invented-story';
const POEM = 'an-invented-poem';
const DAY = 86_400_000;
const PROSE = '<p>The kettle sang twice in the empty house. Then it stopped.</p>' + Array.from({ length: 14 }, (_, i) => `<p>Made-up paragraph ${i}, long enough to count as prose for the preview’s cut here.</p>`).join('');
let sender, readerA, readerB;

before(async () => { install(); await clearAccounts(); });
beforeEach(async () => {
  await wipe(); await clearAccounts();
  sender = await tokenFor({ uid: FOUNDER_UIDS[0] });
  readerA = await tokenFor();
  readerB = await tokenFor();
  await put(`cms_stories/${SLUG}`, { title: 'An Invented Story', author: 'A. Writer', category: 'fiction', published: true, publishedAtMs: NOW - 90 * DAY });
  await put(`story_bodies/${SLUG}`, { content: PROSE });
  await put(`cms_stories/${POEM}`, { title: 'An Invented Poem', author: 'A. Poet', category: 'poetry', published: true, publishedAtMs: NOW - 90 * DAY });
  await put(`users/${sender.uid}`, { displayName: 'Sender Name', membership: 'platinum' });
});
after(() => clearAccounts());

const ok = async () => ({ ok: true });
const call = async (who, body, { now = NOW, launched = true, limit = ok, ip = '203.0.113.9' } = {}) => {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(who ? { authorization: `Bearer ${who.idToken}` } : {}) };
  const res = await handleGifts({ env: ENV, request: new Request('https://x.test/api/gifts', { method: 'POST', headers, body: JSON.stringify(body) }) }, { now, limit, launched });
  return { status: res.status, body: await res.json() };
};
const tokenOf = (link) => link.split('#')[1];
const free = (who, extra = {}, opts) => call(who, { action: 'create', slug: SLUG, free: true, ...extra }, opts);
const noUid = (r) => { const s = JSON.stringify(r.body); for (const u of [sender.uid, readerA.uid, readerB.uid]) assert.ok(!s.includes(u), 'a uid in a response'); };

test('founders only until the switch; view for anyone', async () => {
  // (accept is decided per gift before launch: a founder's gift, by anyone signed in; GIFT-3)
  for (const action of ['allowance', 'create', 'checkout', 'status', 'list', 'link']) {
    const r = await call(readerA, { action, slug: SLUG, free: true, giftId: 'x', token: 'x' }, { launched: false });
    assert.deepEqual([r.status, r.body.code], [403, 'not_yet'], action);
  }
  const made = await free(sender, {}, { launched: false });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const v = await call(null, { action: 'view', token: tokenOf(made.body.link) }, { launched: false });
  assert.equal(v.status, 200);
  assert.equal((await call(null, { action: 'allowance' })).body.code, 'signed_out');
});

test('a free gift: the allowance, create with a note, list, link again; the sender’s name read server-side', async () => {
  const a = await call(sender, { action: 'allowance' });
  assert.deepEqual([a.body.month, a.body.eligible, a.body.reason, a.body.tier, a.body.cap, a.body.used, a.body.left], [MONTH, true, 'founder', 'platinum', 5, 0, 5]);
  assert.equal((await free(sender, { note: 'x'.repeat(141) })).body.code, 'note');
  assert.equal((await free(sender, { slug: POEM })).body.code, 'not_giftable');
  assert.equal((await free(sender, { slug: '../users' })).body.code, 'bad_request');
  assert.equal((await call(sender, { action: 'create', slug: SLUG })).body.code, 'paid_not_yet', 'paid gifts are GIFT-2');
  const r = await free(sender, { note: '  For   the train. ' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.link, /^https:\/\/calvaryscribblings\.co\.uk\/gift#k1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
  assert.deepEqual([r.body.state, r.body.allowance.used, r.body.allowance.left], ['ready', 1, 4]);
  const g = await get(GIFT_PATHS.gift(r.body.giftId));
  assert.deepEqual([g.slug, g.from, g.kind, g.state, g.note, g.month], [SLUG, sender.uid, 'free', 'ready', 'For the train.', MONTH]);
  assert.ok(!JSON.stringify(g).includes('k1.'), 'the token is never stored');
  assert.deepEqual(await get(GIFT_PATHS.sent(sender.uid, r.body.giftId)), { slug: SLUG, kind: 'free', at: NOW, state: 'ready', note: 'For the train.' });
  assert.deepEqual(await get(GIFT_PATHS.allowance(sender.uid, MONTH)), { used: 1, gifts: { [r.body.giftId]: true } });
  const l = await call(sender, { action: 'list' });
  assert.deepEqual(l.body.gifts.map((x) => [x.giftId, x.title, x.state, x.link]), [[r.body.giftId, 'An Invented Story', 'ready', r.body.link]]);
  // GIFT-5c: each row carries its story's author and cover (null when it has none)
  assert.deepEqual(l.body.gifts.map((x) => [x.author, x.cover]), [['A. Writer', null]]);
  assert.equal((await call(sender, { action: 'link', giftId: r.body.giftId })).body.link, r.body.link);
  assert.equal((await call(readerA, { action: 'link', giftId: r.body.giftId })).status, 404, 'only its sender');
  assert.deepEqual((await call(readerA, { action: 'list' })).body.gifts, []);
  const v = await call(null, { action: 'view', token: tokenOf(r.body.link) });
  assert.deepEqual(v.body, { state: 'ready', slug: SLUG, title: 'An Invented Story', author: 'A. Writer', from: 'Sender Name', note: 'For the train.', opening: 'The kettle sang twice in the empty house.' });
  const mine = await call(sender, { action: 'view', token: tokenOf(r.body.link) });
  assert.deepEqual([mine.body.yours, mine.body.openedByYou], [true, false]);
  noUid(v); noUid(l); noUid(mine);
});

test('a Gold member: two a month, then none left; next month, two again', async () => {
  await put(`users/${sender.uid}/membership`, 'gold');
  assert.equal((await free(sender)).status, 200);
  assert.equal((await free(sender)).status, 200);
  const third = await free(sender);
  assert.deepEqual([third.status, third.body.code], [409, 'none_left']);
  const next = Date.parse('2027-02-01T00:00:00Z');   // 00:00 London on 1 February
  const feb = await call(sender, { action: 'allowance' }, { now: next });
  assert.deepEqual([feb.body.month, feb.body.left], ['2027-02', 2]);
  assert.equal((await free(sender, {}, { now: next })).status, 200);
});

test('a founder with no tier, and a reader with a day pass, get no free gifts', async () => {
  await put(`users/${sender.uid}/membership`, 'free');
  assert.equal((await free(sender)).body.code, 'no_free_gifts');
  await put(`memberships/${readerA.uid}`, { tier: 'free', pass: { kind: 'day', tier: 'gold', expiresAt: NOW + 3600_000 } });
  const a = await call(readerA, { action: 'allowance' });
  assert.deepEqual([a.body.eligible, a.body.reason, a.body.cap], [false, 'pass-only', 0]);
  assert.equal((await free(readerA)).body.code, 'no_free_gifts');
});

test('THE RACE: two free sends at the same moment with one left — one gets it, the other is told none are left', async () => {
  await put(`users/${sender.uid}/membership`, 'gold');
  await put(GIFT_PATHS.allowance(sender.uid, MONTH), { used: 1, gifts: { AAAAAAAAAAAAAAAAAAAAAA: true } });
  const [x, y] = await Promise.all([free(sender), free(sender)]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  assert.equal([x, y].find((r) => r.status === 409).body.code, 'none_left');
  const used = await get(GIFT_PATHS.allowance(sender.uid, MONTH));
  assert.equal(used.used, 2, 'exactly the cap');
  const gifts = Object.values(await get('gifts'));
  assert.deepEqual(gifts.map((g) => g.state).sort(), ['cancelled', 'ready']);
  assert.equal(gifts.find((g) => g.state === 'cancelled').cancelReason, 'no_free_left');
  assert.equal(Object.keys(await get(GIFT_PATHS.sentAll(sender.uid))).length, 1);
});

test('accept: not the sender; the first reader keeps it; the grant; the sender told, never who', async () => {
  const made = await free(sender);
  const token = tokenOf(made.body.link);
  assert.deepEqual([(await call(sender, { action: 'accept', token })).body.code], ['own_gift']);
  const a = await call(readerA, { action: 'accept', token });
  assert.deepEqual([a.status, a.body.slug, a.body.href], [200, SLUG, `/stories/${SLUG}`]);
  assert.deepEqual(await get(GIFT_PATHS.grant(readerA.uid, SLUG)), { giftId: made.body.giftId, at: NOW });
  const g = await get(GIFT_PATHS.gift(made.body.giftId));
  assert.deepEqual([g.state, g.openedBy, g.openedAt], ['opened', readerA.uid, NOW]);
  const inbox = await get(`inbox/${sender.uid}`);
  // GIFT-3: the record names the story, so the bell and the push can say it; and its push is queued
  assert.deepEqual(Object.values(inbox), [{ kind: 'gift_opened', subject: { giftId: made.body.giftId, slug: SLUG, title: 'An Invented Story' }, at: NOW }]);
  assert.deepEqual(Object.values(await get('push_queue')), [{ uid: sender.uid, rid: `gift_opened:${made.body.giftId}`, kind: 'gift_opened', at: NOW, dueAt: NOW }]);
  assert.ok(!JSON.stringify(inbox).includes(readerA.uid), 'the opener is never named');
  const b = await call(readerB, { action: 'accept', token });
  assert.deepEqual([b.status, b.body.code], [409, 'opened']);
  assert.equal(await get(GIFT_PATHS.grant(readerB.uid, SLUG)), null);
  const again = await call(readerA, { action: 'accept', token });
  assert.deepEqual([again.status, again.body.already], [200, true]);
  const va = await call(readerA, { action: 'view', token });
  assert.deepEqual([va.body.state, va.body.openedByYou, va.body.yours], ['opened', true, false]);
  const vs = await call(sender, { action: 'view', token });
  assert.deepEqual([vs.body.state, vs.body.openedByYou], ['opened', false]);
  noUid(va); noUid(vs); noUid(a);
  assert.equal((await call(sender, { action: 'link', giftId: made.body.giftId })).body.code, 'opened');
  const listed = (await call(sender, { action: 'list' })).body.gifts[0];
  assert.deepEqual([listed.state, listed.openedAt, listed.link], ['opened', NOW, undefined], 'opened on the list, with no link');
  assert.equal((await call(null, { action: 'accept', token })).body.code, 'signed_out', 'accepting needs an account');
});

test('THE RACE: two readers accepting the same gift at the same moment — one keeps it, one grant, one note', async () => {
  const made = await free(sender);
  const token = tokenOf(made.body.link);
  const [x, y] = await Promise.all([call(readerA, { action: 'accept', token }), call(readerB, { action: 'accept', token })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  const winner = x.status === 200 ? readerA : readerB;
  const loser = winner === readerA ? readerB : readerA;
  assert.equal([x, y].find((r) => r.status === 409).body.code, 'opened');
  assert.equal((await get(GIFT_PATHS.gift(made.body.giftId))).openedBy, winner.uid);
  assert.ok(await get(GIFT_PATHS.grant(winner.uid, SLUG)));
  assert.equal(await get(GIFT_PATHS.grant(loser.uid, SLUG)), null);
  assert.equal(Object.keys(await get(`inbox/${sender.uid}`)).length, 1);
});

test('tampered, truncated, unknown-version and other-key tokens: refused, by view and by accept', async () => {
  const made = await free(sender);
  const t = tokenOf(made.body.link);
  const [v, id, mac] = t.split('.');
  const other = await signGiftToken({ GIFT_LINK_KEY: 'another-key-entirely-'.repeat(3) }, id);
  const last = mac.slice(-1) === 'A' ? 'B' : 'A';   // a changed last character, whatever it was
  for (const bad of [`${v}.${id}.${mac.slice(0, -1)}${last}`, t.slice(0, -2), `k2.${id}.${mac}`, other, '', 'k1', `${t}#x`]) {
    assert.equal((await call(null, { action: 'view', token: bad })).status, 404);
    assert.equal((await call(readerA, { action: 'accept', token: bad })).status, 404);
  }
  assert.equal((await get(GIFT_PATHS.gift(made.body.giftId))).state, 'ready', 'untouched');
});

test('a sender deletes their account: the gift still works, unsigned; a reader deletes theirs: the grant goes', async () => {
  const made = await free(sender, { note: 'Yours.' });
  const token = tokenOf(made.body.link);
  const patch = async (u) => { const r = await fetch(`${ENV.FIREBASE_DATABASE_URL}/.json`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u) }); assert.ok(r.ok); };
  await patch(planOwned(sender.uid, { user: await get(`users/${sender.uid}`), giftsSent: await get(GIFT_PATHS.sentAll(sender.uid)), giftGrants: await get(GIFT_PATHS.grants(sender.uid)) }, null));
  assert.equal(await get(GIFT_PATHS.sentAll(sender.uid)), null, 'their list goes');
  assert.equal(await get(`gift_allowance/${sender.uid}`), null, 'their allowance goes');
  const v = await call(null, { action: 'view', token });
  assert.deepEqual([v.body.state, v.body.from, v.body.note, v.body.title], ['ready', null, '', 'An Invented Story'], 'from "a Calvary reader"');
  assert.equal((await call(readerA, { action: 'accept', token })).status, 200, 'it still works');
  assert.equal(await get(`inbox/${sender.uid}`), null, 'nobody to tell');
  // the reader deletes theirs
  await patch(planOwned(readerA.uid, { user: null, giftsSent: null, giftGrants: await get(GIFT_PATHS.grants(readerA.uid)) }, null));
  assert.equal(await get(GIFT_PATHS.grants(readerA.uid)), null);
  const g = await get(GIFT_PATHS.gift(made.body.giftId));
  assert.deepEqual([g.state, g.openedBy, g.from, g.note], ['opened', undefined, undefined, undefined]);
});

test('the grant through /api/story: the reader it was given to reads it whole; anyone else, the preview', async () => {
  const made = await free(sender);
  await call(readerA, { action: 'accept', token: tokenOf(made.body.link) });
  const ask = async (who) => {
    const realNow = Date.now; Date.now = () => NOW;
    try {
      const res = await storyRequest({ env: ENV, request: new Request('https://x.test/api/story', { method: 'POST', body: JSON.stringify({ slug: SLUG, client: 'web', idToken: who.idToken }) }) });
      return res.json();
    } finally { Date.now = realNow; }
  };
  const a = await ask(readerA);
  assert.deepEqual([a.access, a.reason, a.content === PROSE], ['full', 'gift', true]);
  const b = await ask(readerB);
  assert.deepEqual([b.access, b.reason], ['preview', 'archive']);
});

test('the limiter, for real: a sender’s 21st call in a minute is refused', async () => {
  const { consume } = await import('../../functions/api/_ratelimit.js');
  // (a minute window can turn over mid-run, so up to 41 calls: the first 20 pass, and a 429 comes)
  const rs = [];
  for (let i = 0; i < 41 && !rs.includes(429); i++) rs.push((await call(sender, { action: 'allowance' }, { limit: consume })).status);
  assert.ok(rs.slice(0, 20).every((s) => s === 200));
  assert.ok(rs.includes(429), 'refused at the cap');
});

test('ruling 25: a reader who already holds the story through a gift is refused a second gift of it, which stays ready', async () => {
  const one = await free(sender);
  const two = await free(sender);
  assert.equal((await call(readerA, { action: 'accept', token: tokenOf(one.body.link) })).status, 200);
  const again = await call(readerA, { action: 'accept', token: tokenOf(two.body.link) });
  assert.deepEqual([again.status, again.body.code], [409, 'already_yours']);
  assert.equal((await get(GIFT_PATHS.gift(two.body.giftId))).state, 'ready', 'still there for someone else');
  assert.equal((await call(readerB, { action: 'accept', token: tokenOf(two.body.link) })).status, 200, 'and someone else can have it');
});

test('a member may still accept a gift: a gift outlasts a membership', async () => {
  await put(`users/${readerA.uid}/membership`, 'gold');
  await put(`memberships/${readerA.uid}`, { tier: 'gold', interval: 'monthly', rail: 'stripe', stripeSubscriptionId: 'sub_test', status: 'active', currentPeriodEnd: NOW + 20 * DAY });
  const made = await free(sender);
  const a = await call(readerA, { action: 'accept', token: tokenOf(made.body.link) });
  assert.equal(a.status, 200);
  assert.ok(await get(GIFT_PATHS.grant(readerA.uid, SLUG)), 'the grant, beside the membership');
});

test('GIFT-3: before launch, anyone signed in may accept a gift a founder sent, and no other', async () => {
  const founderGift = await free(sender);
  const ok = await call(readerA, { action: 'accept', token: tokenOf(founderGift.body.link) }, { launched: false });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  // a reader's gift (made while launched) can't be accepted before launch
  await put(`memberships/${readerB.uid}`, { tier: 'gold', comp: true, status: 'active' });
  const readersGift = await free(readerB, {}, { launched: true });
  assert.equal(readersGift.status, 200, JSON.stringify(readersGift.body));
  const no = await call(readerA, { action: 'accept', token: tokenOf(readersGift.body.link) }, { launched: false });
  assert.deepEqual([no.status, no.body.code], [403, 'not_yet']);
  // and nobody but a founder can send before launch
  assert.equal((await free(readerB, {}, { launched: false })).body.code, 'not_yet');
});

// ── GIFT-5b: received, the 'Gifted to you' shelf's server side (ruling 31) ──────────────────────
test('GIFT-5b received: none yet; several, newest first, with the story, the sender’s name and the note; no uid or gift id', async () => {
  const me = await tokenFor({ uid: FOUNDER_UIDS[1] });
  const none = await call(me, { action: 'received' });
  assert.deepEqual([none.status, none.body], [200, { gifts: [] }]);
  const slugs = ['invented-one', 'invented-two', 'invented-three'];
  for (const [i, slug] of slugs.entries()) {
    await put(`cms_stories/${slug}`, { title: `Invented ${i}`, author: 'A. Writer', category: 'fiction', published: true, publishedAtMs: NOW - 90 * DAY, cover: `https://x.test/c${i}.webp`, ...(i === 0 ? { coverSmall: 'https://x.test/c0-small.webp' } : {}) });
    const made = await free(sender, { slug, note: i === 1 ? 'For the train.' : '' });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    assert.equal((await call(me, { action: 'accept', token: tokenOf(made.body.link) }, { now: NOW + i * 60_000 })).status, 200);
  }
  const r = await call(me, { action: 'received' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.gifts.map((g) => g.slug), ['invented-three', 'invented-two', 'invented-one'], 'newest first');
  assert.deepEqual(r.body.gifts[1], { slug: 'invented-two', title: 'Invented 1', author: 'A. Writer', cover: 'https://x.test/c1.webp', from: 'Sender Name', note: 'For the train.', at: NOW + 60_000, available: true });
  assert.equal(r.body.gifts[2].cover, 'https://x.test/c0-small.webp', 'the small cover first');
  assert.equal(r.body.gifts[0].note, '');
  for (const g of r.body.gifts) assert.deepEqual(Object.keys(g).sort(), ['at', 'author', 'available', 'cover', 'from', 'note', 'slug', 'title']);
  const text = JSON.stringify(r.body);
  for (const u of [sender.uid, me.uid]) assert.ok(!text.includes(u), 'a uid in the response');
  assert.ok(!/"giftId"|k1\./.test(text), 'a gift id or a token in the response');
});

test('GIFT-5b received: at most 50, newest first', async () => {
  const me = await tokenFor({ uid: FOUNDER_UIDS[1] });
  const gid = (i) => `AbCdEfGhIjKlMnOpQr${String(i).padStart(4, '0')}`;
  const grants = {};
  for (let i = 0; i < 53; i++) {
    grants[`invented-${i}`] = { giftId: gid(i), at: NOW + i };
    await put(`gifts/${gid(i)}`, { slug: `invented-${i}`, from: sender.uid, kind: 'free', state: 'opened', openedBy: me.uid, openedAt: NOW + i, createdAt: NOW });
  }
  await put(`gift_grants/${me.uid}`, grants);
  const r = await call(me, { action: 'received' });
  assert.equal(r.body.gifts.length, 50);
  assert.equal(r.body.gifts[0].slug, 'invented-52');
  assert.equal(r.body.gifts[49].slug, 'invented-3');
  assert.ok(r.body.gifts.every((g) => g.available === false && g.title === null), 'no record: not available');
});

test('GIFT-5b received: a sender who has gone; a story taken down, and one deleted', async () => {
  const me = await tokenFor({ uid: FOUNDER_UIDS[1] });
  const two = 'invented-two';
  await put(`cms_stories/${two}`, { title: 'Invented Two', author: 'B. Writer', category: 'fiction', published: true, publishedAtMs: NOW - 90 * DAY });
  const a = await free(sender, { note: 'A note.' });
  const b = await free(sender, { slug: two });
  await call(me, { action: 'accept', token: tokenOf(a.body.link) });
  await call(me, { action: 'accept', token: tokenOf(b.body.link) }, { now: NOW + 1000 });
  // the sender deletes their account: the deletion takes `from` and `note` off their gifts, and their profile
  await put(`gifts/${a.body.giftId}/from`, null);
  await put(`gifts/${a.body.giftId}/note`, null);
  await put(`users/${sender.uid}`, null);
  let r = await call(me, { action: 'received' });
  const bySlug = (slug) => r.body.gifts.find((g) => g.slug === slug);
  assert.deepEqual([bySlug(SLUG).from, bySlug(SLUG).note, bySlug(SLUG).available], [null, '', true]);
  assert.equal(bySlug(two).from, null, 'a profile gone, the name with it');
  // taken down: still listed, not available
  await put(`cms_stories/${SLUG}/published`, false);
  r = await call(me, { action: 'received' });
  assert.deepEqual([bySlug(SLUG).title, bySlug(SLUG).available], ['An Invented Story', false]);
  assert.equal(bySlug(two).available, true);
  // deleted outright: listed, nothing to show, not available
  await put(`cms_stories/${two}`, null);
  r = await call(me, { action: 'received' });
  assert.deepEqual([bySlug(two).title, bySlug(two).author, bySlug(two).cover, bySlug(two).available], [null, null, null, false]);
});

test('GIFT-5b received: founders only until launch, signed in always; the sender’s caps; counts only in the log', async () => {
  assert.deepEqual([(await call(readerA, { action: 'received' }, { launched: false })).status, (await call(readerA, { action: 'received' }, { launched: false })).body.code], [403, 'not_yet']);
  assert.equal((await call(null, { action: 'received' })).body.code, 'signed_out');
  // after launch, any reader's own
  const made = await free(sender);
  await call(readerA, { action: 'accept', token: tokenOf(made.body.link) });
  assert.deepEqual((await call(readerA, { action: 'received' })).body.gifts.map((g) => g.slug), [SLUG]);
  assert.deepEqual((await call(readerB, { action: 'received' })).body.gifts, [], 'never another reader’s');
  // the sender actions' caps
  let scopes = null;
  await call(readerA, { action: 'received' }, { limit: async (_c, buckets) => { scopes = buckets.map((b) => `${b.scope}/${b.period}/${b.limit}`); return { ok: true }; } });
  assert.deepEqual(scopes, ['giftsender/minute/20', 'giftsender/day/200']);
  // the log: counts only
  const logged = [];
  const real = console.log;
  console.log = (...m) => logged.push(m.join(' '));
  try { await call(readerA, { action: 'received' }); } finally { console.log = real; }
  assert.deepEqual(logged.filter((l) => l.includes('received')), ['[gifts] received ok (1)']);
});

test('nothing reached outside the emulators', () => {
  assert.deepEqual(refused, []);
});
