// GIFT-1 — the gift grant through /api/story (functions/api/story.js). gift_grants/{uid}/{slug} is read
// beside the membership reads, only when the answer would otherwise be a preview, for a signed-in reader,
// with the founder preview off; it answers full with reason 'gift'. grantFor is untouched. Made-up story,
// fetch stubbed: nothing leaves the process.
//
//   node --test tests/ci/gifts-story.test.mjs      (npm run test:ci)

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { grantFor } from '../../app/lib/storyAccess.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

const NOW = Date.parse('2027-01-10T12:00:00Z');
const SLUG = 'an-invented-story';
const READER = 'someReaderUid';
const GIFT_ID = 'AbCdEfGhIjKlMnOpQrStUv';
const ARCHIVE = { title: 'An Invented Story', author: 'A. Writer', category: 'fiction', published: true, publishedAtMs: Date.parse('2026-11-02T09:00:00Z') };
const FRESH = { ...ARCHIVE, publishedAtMs: Date.parse('2027-01-08T09:00:00Z') };
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ENV = { NEXT_PUBLIC_FIREBASE_API_KEY: 'k', FIREBASE_CLIENT_EMAIL: 'sa@x', FIREBASE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), FIREBASE_DATABASE_URL: 'https://db.test' };
const BODY = '<p>' + Array.from({ length: 12 }, (_, i) => `Made-up paragraph ${i}, with enough words in it to count as prose here.`).join('</p><p>') + '</p>';

async function ask({ uid = null, record = ARCHIVE, gift = null, membership = null, previewGate = false, accountFlag = null, giftFails = false, now = NOW } = {}) {
  const reads = [];
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  Date.now = () => now;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const ok = (j) => new Response(JSON.stringify(j), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://oauth2.googleapis.com/token')) return ok({ access_token: 'admin', expires_in: 3600 });
    if (u.includes('identitytoolkit.googleapis.com')) return ok({ users: [{ localId: uid }] });
    const path = decodeURIComponent(u.replace('https://db.test/', '').replace(/\.json.*$/, ''));
    reads.push(path);
    if (path === `cms_stories/${SLUG}`) return ok(record);
    if (path === `story_bodies/${SLUG}`) return ok({ content: BODY });
    if (path === `users/${uid}/membership`) return ok(membership);
    if (path === `founder_preview/${uid}`) return ok(accountFlag);
    if (path === `gift_grants/${uid}/${SLUG}`) return giftFails ? new Response('{}', { status: 500 }) : ok(gift);
    return ok(null);
  };
  try {
    const { onRequest } = await import('../../functions/api/story.js');
    const body = { slug: SLUG, client: 'web', ...(uid ? { idToken: 'tok' } : {}), ...(previewGate ? { previewGate: true } : {}) };
    const res = await onRequest({ request: new Request('https://x/api/story', { method: 'POST', body: JSON.stringify(body) }), env: ENV });
    return { status: res.status, data: await res.json(), reads };
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}
const giftRead = (r) => r.reads.some((p) => p.startsWith('gift_grants/'));

describe('GIFT-1 · /api/story reads the gift grant', () => {
  test('a reader given the story: the whole of it, full/gift', async () => {
    const r = await ask({ uid: READER, gift: { giftId: GIFT_ID, at: 1 } });
    assert.equal(r.status, 200);
    assert.deepEqual([r.data.access, r.data.reason], ['full', 'gift']);
    assert.equal(r.data.content, BODY);
    assert.equal(r.data.preview, undefined);
  });
  test('the same reader without a grant: the archive preview', async () => {
    const r = await ask({ uid: READER });
    assert.deepEqual([r.data.access, r.data.reason], ['preview', 'archive']);
    assert.ok(giftRead(r), 'asked');
  });
  test('a grant that isn’t one (no gift id) grants nothing', async () => {
    const r = await ask({ uid: READER, gift: { giftId: 'x' } });
    assert.equal(r.data.access, 'preview');
  });
  test('a Gold member with a grant reads by their tier, as before', async () => {
    const r = await ask({ uid: READER, membership: 'gold', gift: { giftId: GIFT_ID, at: 1 } });
    assert.deepEqual([r.data.access, r.data.reason], ['full', 'tier']);
  });
  test('signed out: no gift read, the preview', async () => {
    const r = await ask();
    assert.equal(r.data.access, 'preview');
    assert.ok(!giftRead(r));
  });
  test('a story free this week: nothing to read, full/free_week', async () => {
    const r = await ask({ uid: READER, record: FRESH, gift: { giftId: GIFT_ID, at: 1 } });
    assert.deepEqual([r.data.access, r.data.reason], ['full', 'free_week']);
    assert.ok(!giftRead(r), 'read only when the answer would otherwise be a preview');
  });
  test('the founder preview (before the gate) is the non-member view: a gift doesn’t lift it, and isn’t read', async () => {
    // The preview only exists before 00:00 on 30 Sept 2026 (gatePreviewPolicy.js): a week-old story then
    const before = Date.parse('2026-09-25T10:00:00Z');
    const record = { ...ARCHIVE, publishedAtMs: Date.parse('2026-09-18T09:00:00Z') };
    const r = await ask({ uid: FOUNDER_UIDS[0], previewGate: true, record, now: before, gift: { giftId: GIFT_ID, at: 1 } });
    assert.equal(r.data.access, 'preview');
    assert.ok(!giftRead(r));
  });
  test('a failed gift read degrades as a failed membership read does: never the whole story', async () => {
    const r = await ask({ uid: READER, giftFails: true });
    assert.notEqual(r.data.access, 'full');
    assert.ok(r.data.preview, 'the opening, not an error');
  });
  test('a hidden or unpublished story is still 404, gift or not', async () => {
    const r = await ask({ uid: READER, record: { ...ARCHIVE, published: false }, gift: { giftId: GIFT_ID, at: 1 } });
    assert.equal(r.status, 404);
  });
  test('grantFor is unchanged: no gift reason, and no gift in the policy module', () => {
    assert.equal(grantFor(ARCHIVE, { tier: 'free', now: NOW }).reason, 'archive');
    const src = readFileSync(new URL('../../app/lib/storyAccess.js', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /gift/i);
  });
});
