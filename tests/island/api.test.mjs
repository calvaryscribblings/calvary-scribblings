// ISLAND-1 — /api/island, the Function itself. Its two reads are answered here from invented stories and its
// cache is a Map: nothing in this file leaves the machine.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../../functions/api/island.js';
import { PLACES, placeOf } from '../../app/lib/island/places.mjs';
import { CATEGORIES_FIXTURE } from './stories.fixture.mjs';

const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const SHELVES = PLACES.filter((p) => p.shelf).map((p) => p.id);

let index, counts, asked, kept, waits, answer;
const realFetch = globalThis.fetch;
beforeEach(() => {
  index = {}; counts = {}; asked = []; kept = new Map(); waits = []; answer = null;
  CATEGORIES_FIXTURE.forEach(([category, subcategory], i) => {
    const slug = `fixture-${i}`;
    index[slug] = { title: `Secret title ${i}`, author: 'Ada Fixture', category, subcategory, published: true };
    counts[slug] = { hits: 5000, hitsByDay: { [day(0)]: i + 1, [day(1)]: 100, [day(2)]: 7000 } };
  });
  globalThis.fetch = async (url, init) => {
    asked.push(String(url));
    if (answer) return answer(String(url), init);
    return Response.json(/cms_stories_index/.test(url) ? index : counts);
  };
  globalThis.caches = { default: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, res) => { kept.set(r.url, res); } } };
});
afterEach(() => { globalThis.fetch = realFetch; delete globalThis.caches; });
const ask = async (q = '', method = 'GET') => {
  const res = await onRequest({ request: new Request(`https://site.invalid/api/island${q}`, { method }), env: {}, waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return res;
};

test('every place, today and yesterday together, and no day before', async () => {
  const want = {};
  CATEGORIES_FIXTURE.forEach(([category, subcategory], i) => { const p = placeOf({ category, subcategory }); want[p] = (want[p] || 0) + i + 1 + 100; });
  assert.deepEqual(Object.keys(want).sort(), [...SHELVES].sort(), 'the fixture misses a place');
  const res = await ask();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { reads: want });
});
test('no title, slug, writer or total in the answer', async () => {
  const text = await (await ask()).text();
  assert.doesNotMatch(text, /fixture|Secret|Ada|5000|7000|total/i);
});
test('a story that isn’t live is not counted', async () => {
  const before = (await (await ask()).json()).reads.horror;
  kept.clear();
  index.hidden = { category: 'short', subcategory: 'Horror', published: false };
  index.later = { category: 'short', subcategory: 'Horror', published: true, publishAt: new Date(Date.now() + 864e5).toISOString() };
  counts.hidden = counts.later = { hitsByDay: { [day(0)]: 50 } };
  assert.equal((await (await ask()).json()).reads.horror, before);
});
test('kept five minutes, and a query string changes nothing', async () => {
  const first = await ask('?a=1');
  assert.match(first.headers.get('cache-control'), /s-maxage=300\b/);
  assert.equal(asked.length, 2);
  const again = await ask('?b=2&c=3');
  assert.deepEqual(await again.json(), await first.json());
  assert.equal(asked.length, 2, 'a query string made it read again');
  assert.deepEqual([...kept.keys()], ['https://site.invalid/api/island']);
});
for (const node of ['cms_stories_index', '/stories.json']) {
  for (const [what, bad] of [['fails', () => new Response('no', { status: 500 })], ['is empty', () => Response.json(null)], ['is cut short', () => new Response('{"a":')], ['never connects', () => { throw new TypeError('fetch failed'); }]]) {
    test(`${node} ${what}: 503, and nothing kept`, async () => {
      answer = (url) => (url.includes(node) ? bad() : Response.json(/cms_stories_index/.test(url) ? index : counts));
      const res = await ask();
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(kept.size, 0);
      answer = null;
      assert.equal((await ask()).status, 200, 'the next asker is answered');
    });
  }
}
test('both reads carry a deadline', async () => {
  let signals = 0;
  answer = (url, init) => { if (init?.signal instanceof AbortSignal) signals += 1; throw new DOMException('slow', 'TimeoutError'); };
  assert.equal((await ask()).status, 503);
  assert.equal(signals, 2);
});
test('GET only', async () => {
  for (const m of ['POST', 'PUT', 'DELETE']) assert.equal((await ask('', m)).status, 405);
  assert.equal(asked.length, 0);
});
