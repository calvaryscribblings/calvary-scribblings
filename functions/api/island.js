// ISLAND-1 — GET /api/island → { "reads": { "horror": 9 } }
//
// How many times each place's stories were opened today and yesterday (UTC days, as hit.js counts them): a
// number for each place on the island, and never a title, a slug, a reader or a total. The island floats a
// lantern or two over a place from it, and asks again every few minutes while it is on the screen.
//
// Both nodes are public, so there is no service account here. Together they are about 414 KB (2 Jan 2027), so
// the answer is kept for five minutes at the edge, under this address without its query string: no ?x=1 can
// make it read again. A read that fails or is slow answers 503 and nothing is kept; the island then shows no
// lanterns, and is otherwise the same.
import { opensByPlace } from '../../app/lib/island/places.mjs';
import { utcDayKey } from './_ledger.js';

const FB_DB = 'https://calvary-scribblings-default-rtdb.europe-west1.firebasedatabase.app';
const KEEP_S = 300;
const SLOW_MS = 5000;
const DAY_MS = 864e5;

const answer = (body, status, cache, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, ...extra },
});

/** One public node, whole, as an object. The deadline covers the body as well as the first byte. */
async function read(base, node) {
  const res = await fetch(`${base}/${node}.json`, { signal: AbortSignal.timeout(SLOW_MS) });
  if (!res.ok) throw new Error(`${node}: HTTP ${res.status}`);
  const value = await res.json();
  if (!value || typeof value !== 'object') throw new Error(`${node}: empty`);
  return value;
}

const live = (s, now) => s && s.published !== false && (!s.publishAt || new Date(s.publishAt).getTime() <= now);

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET') return answer({ error: 'GET only.' }, 405, 'no-store', { Allow: 'GET' });

  const key = new Request(new URL('/api/island', request.url).toString());
  const cache = globalThis.caches?.default;
  try {
    const kept = await cache?.match(key);
    if (kept) return kept;
  } catch { /* no cache: read */ }

  try {
    const base = (env?.FIREBASE_DATABASE_URL ?? FB_DB).replace(/\/$/, '');
    const [index, counts] = await Promise.all([read(base, 'cms_stories_index'), read(base, 'stories')]);
    const now = Date.now();
    const stories = Object.entries(index).filter(([, s]) => live(s, now)).map(([slug, s]) => ({ category: s.category, subcategory: s.subcategory, slug }));
    const reads = opensByPlace(stories, counts, [utcDayKey(now), utcDayKey(now - DAY_MS)]);
    const res = answer({ reads }, 200, `public, max-age=0, s-maxage=${KEEP_S}`);
    if (cache) context.waitUntil(cache.put(key, res.clone()).catch(() => {}));
    return res;
  } catch (e) {
    console.error('[island] no counts:', e?.message || 'unknown');
    return answer({ error: 'Not just now.' }, 503, 'no-store');
  }
}
