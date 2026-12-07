// FTO-1 — no story can take calvaryscribblings.co.uk/fifty-to-one away from the competition page.
//
//   node --test tests/ci/fifty-to-one-slug.test.mjs      (npm run test:ci)
//
// scripts/generate-redirects.mjs writes `/<slug> → /stories/<slug>` for every published story, and
// a redirect beats a static page at the same address (R24.1). Two halves hold the address:
//   · the CMS refuses a NEW story whose address is reserved, and offers the next free one;
//   · the generator never emits a root rule for a reserved address, whatever wrote the record.
// Pure, plus source checks of the wiring (the admin is a browser client and the generator reads
// the database at import, so neither runs here). No network, no database.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newStorySlug } from '../../app/lib/storySlug.js';
import { RESERVED_STORY_SLUGS, isReservedStorySlug, rootRedirectSlugs } from '../../app/lib/reservedSlugs.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const src = (p) => readFileSync(`${ROOT}${p}`, 'utf8');
const takenBy = (...slugs) => { const set = new Set(slugs); return (s) => set.has(s); };

test('fifty-to-one is reserved, and it is a page that exists', () => {
  assert.ok(isReservedStorySlug('fifty-to-one'));
  for (const slug of RESERVED_STORY_SLUGS) {
    assert.ok(existsSync(`${ROOT}app/${slug}/page.js`), `app/${slug}/page.js`);
  }
});

test('a new story titled "Fifty to One" is refused, and the next free address offered', async () => {
  assert.deepEqual(await newStorySlug({ title: 'Fifty to One', isTaken: takenBy() }),
    { ok: false, reason: 'reserved', slug: 'fifty-to-one', offer: 'fifty-to-one-2' });
  assert.deepEqual(await newStorySlug({ title: 'Fifty to One', isTaken: takenBy('fifty-to-one-2') }),
    { ok: false, reason: 'reserved', slug: 'fifty-to-one', offer: 'fifty-to-one-3' });
});

test('choosing the reserved address by hand is refused too', async () => {
  const v = await newStorySlug({ title: 'Anything', chosen: 'fifty-to-one', isTaken: takenBy() });
  assert.equal(v.ok, false);
  assert.equal(v.reason, 'reserved');
});

test('the offer for a taken address is never a reserved one', async () => {
  // A story already holds "fifty-to-one-…"? No: here the natural address is taken, and the
  // walk to a free one must skip a reserved candidate. Exercised with a reserved base.
  const v = await newStorySlug({ title: 'Fifty to One', chosen: 'fifty-to-one-2', isTaken: takenBy('fifty-to-one-2') });
  assert.equal(v.reason, 'taken');
  assert.notEqual(v.offer, 'fifty-to-one');
  assert.equal(v.offer, 'fifty-to-one-3');
});

test('other titles are untouched', async () => {
  assert.deepEqual(await newStorySlug({ title: 'Fifty Shades', isTaken: takenBy() }), { ok: true, slug: 'fifty-shades' });
  assert.deepEqual(await newStorySlug({ title: 'Fifty to One More', isTaken: takenBy() }), { ok: true, slug: 'fifty-to-one-more' });
});

test('the redirect list never carries a reserved address', () => {
  assert.deepEqual(rootRedirectSlugs(['alive', 'fifty-to-one', 'fifty-to-one-2']), ['alive', 'fifty-to-one-2']);
});

test('wiring: the generator builds its story rules from rootRedirectSlugs', () => {
  const gen = src('scripts/generate-redirects.mjs');
  assert.match(gen, /import \{ rootRedirectSlugs \} from '\.\.\/app\/lib\/reservedSlugs\.js'/);
  assert.match(gen, /const slugs = rootRedirectSlugs\(\[\.\.\.cmsSlugs\]\)\.sort\(\);/);
  assert.equal((gen.match(/storyRules = slugs\.flatMap/g) || []).length, 1);
});

test('wiring: the CMS tells the editor why a reserved address is refused', () => {
  const admin = src('app/admin/page.js');
  assert.match(admin, /verdict\.reason === 'reserved'/);
});
