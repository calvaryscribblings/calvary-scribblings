// HIT-1 — /api/hit refuses a story that doesn't exist. Against the RTDB emulator, the endpoint
// unmodified (tests/reads/harness.mjs).
//
//   npm run test:reads:emulator
//
// On 28 Nov the app's new story harness sent about ten POSTs to /api/hit?slug=cr-open on the live
// site. No story has that slug, and the endpoint wrote it anyway: a read-ledger entry, a count, a
// day bucket the weekly ranking reads. What this holds:
//   · a slug that isn't in cms_stories_index is refused (404, counted:false) and NOTHING is written
//     under it: no ledger entry, no count, no day bucket, no telemetry bucket;
//   · the check is ONE keyed, shallow read of cms_stories_index/<slug> per request: never the
//     index root, never a second read;
//   · a story counts from the moment its index entry exists (the publish writes it in the same
//     update that flips published), and stops counting when it's removed;
//   · an index read that fails counts nothing (fail closed).
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { install, uninstall, wipe, get, set, request, context, tokenFor } from './harness.mjs';
import { onRequestPost } from '../../functions/api/hit.js';

const LIVE = 'hit1-live-story';
const GHOST = 'cr-open';
const UID = 'hit1ReaderUid000000000000001';
const DEVICE = '9b1d3a52-7c1e-4a5b-9d2f-0123456789ab';
const today = () => new Date().toISOString().slice(0, 10);

let seen = [];
let failIndex = false;
async function hit(slug, { token, readerId } = {}) {
  const body = { slug, client: 'web' };
  if (readerId) body.readerId = readerId;
  const req = request(`/api/hit?slug=${slug}`, { token, body });
  const { ctx, settle } = context(req);
  const res = await onRequestPost(ctx);
  await settle();
  return { status: res.status, ...(await res.json()) };
}

before(() => {
  install();
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push(url);
    if (failIndex && url.includes('/cms_stories_index')) return new Response('{"error":"unavailable"}', { status: 503 });
    return inner(input, init);
  };
});
after(uninstall);
beforeEach(async () => {
  seen = [];
  failIndex = false;
  await wipe();
  await set(`cms_stories_index/${LIVE}`, { title: 'A live fixture', published: true, url: `/stories/${LIVE}` });
  await set(`stories/${LIVE}`, { hits: 7 });
});

describe('HIT-1 · /api/hit counts only stories in the index', () => {
  test('a slug with no index entry is refused, signed in or not, and nothing is written under it', async () => {
    for (const who of [{ token: tokenFor(UID) }, { readerId: DEVICE }]) {
      const r = await hit(GHOST, who);
      assert.equal(r.status, 404);
      assert.equal(r.counted, false);
    }
    assert.equal(await get(`storyReads/${GHOST}`), null, 'no ledger entry');
    assert.equal(await get(`stories/${GHOST}`), null, 'no count and no day bucket');
    const clients = (await get(`story_clients/${today()}/hit`)) || {};
    assert.deepEqual(clients, {}, 'no telemetry bucket for a story that does not exist');
  });

  test('the check is one keyed, shallow read of cms_stories_index/<slug>: never the root, never twice', async () => {
    await hit(GHOST, { token: tokenFor(UID) });
    const idx = seen.filter((u) => u.includes('/cms_stories_index'));
    assert.equal(idx.length, 1, 'exactly one index read');
    assert.match(idx[0], new RegExp(`/cms_stories_index/${GHOST}\\.json\\?shallow=true$`));
    seen = [];
    await hit(LIVE, { token: tokenFor(UID) });
    const idx2 = seen.filter((u) => u.includes('/cms_stories_index'));
    assert.equal(idx2.length, 1);
    assert.match(idx2[0], new RegExp(`/cms_stories_index/${LIVE}\\.json\\?shallow=true$`));
  });

  test('a live story still counts once per reader, as W49 ruled', async () => {
    const a = await hit(LIVE, { token: tokenFor(UID) });
    assert.deepEqual([a.status, a.counted, a.count], [200, true, 8]);
    const b = await hit(LIVE, { token: tokenFor(UID) });
    assert.deepEqual([b.counted, b.count], [false, 8]);
    assert.equal(await get(`stories/${LIVE}/hitsByDay/${today()}`), 1);
  });

  test('a story counts from the moment it is published (its index entry lands), and stops when it is unpublished', async () => {
    const SLUG = 'hit1-just-published';
    assert.equal((await hit(SLUG, { readerId: DEVICE })).status, 404, 'scheduled: not in the index yet');
    await set(`cms_stories_index/${SLUG}`, { title: 'Just published', published: true, url: `/stories/${SLUG}` });
    const r = await hit(SLUG, { readerId: DEVICE });
    assert.deepEqual([r.status, r.counted, r.count], [200, true, 1], 'counted in its first minute, no deploy needed');
    await set(`cms_stories_index/${SLUG}`, null);
    assert.equal((await hit(SLUG, { readerId: 'another-device-0001' })).status, 404, 'unpublished: refused again');
    assert.equal(await get(`stories/${SLUG}/hits`), 1);
  });

  test('an index read that fails counts nothing (fail closed)', async () => {
    failIndex = true;
    const r = await hit(LIVE, { token: tokenFor(UID) });
    assert.equal(r.status, 503);
    assert.equal(r.counted, false);
    assert.equal(await get(`storyReads/${LIVE}`), null);
    assert.equal(await get(`stories/${LIVE}/hits`), 7);
  });
});
