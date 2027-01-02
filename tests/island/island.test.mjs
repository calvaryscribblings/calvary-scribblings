// The island's words and links, without a browser: node --test "tests/island/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLACES, placeOf, newestByPlace, opensByPlace } from '../../app/lib/island/places.mjs';
import { STARS } from '../../app/lib/island/stars.mjs';
import { light } from '../../app/lib/island/lamps.mjs';
import { islandHtml } from '../../app/components/island/markup.mjs';
import { shelfFromSlug } from '../../app/lib/taxonomy.js';

const SCRIPT = readFileSync(new URL('../../public/island/app/island.js', import.meta.url), 'utf8');
const SCENE = JSON.parse(SCRIPT.match(/^const SCENE=(\{.*\});$/m)[1]);
const page = (o = {}) => islandHtml({
  base: '/island/v1/', app: { main: '/island/app/island.js?v=1', more: '/island/app/more.js?v=1', sound: '/island/app/sound.js?v=1' },
  latest: '/api/island', places: PLACES, stars: STARS, onSale: [], counts: { stories: 1226, books: 36 }, shopLine: 'The Book Store is open.', ...o,
});

test('every place has a spot in the pictures, and every spot a place', () => {
  assert.deepEqual(PLACES.map((p) => p.id).sort(), Object.keys(SCENE.places).sort());
  assert.equal(SCENE.books.length, SCENE.houses.length);
});

test('every shelf address opens the shelf its sign names', () => {
  for (const p of PLACES.filter((q) => q.shelf?.[1])) {
    const u = new URL(p.href, 'https://x');
    assert.equal(u.pathname, `/${p.shelf[0]}`);
    assert.equal(shelfFromSlug(p.shelf[0], u.searchParams.get('shelf')), p.shelf[1], p.id);
  }
});

test('a story belongs to one place: its own shelf first, then its category', () => {
  assert.equal(placeOf({ category: 'short', subcategory: 'Horror' }), 'horror');
  assert.equal(placeOf({ category: 'news', subcategory: 'Tech' }), 'tech');
  assert.equal(placeOf({ category: 'news', subcategory: 'Spotlight' }), 'news');
  assert.equal(placeOf({ category: 'flash', subcategory: 'Horror' }), 'flash');
  assert.equal(placeOf({ category: 'poetry', subcategory: 'Elegy' }), 'poetry');
  assert.equal(placeOf({ category: 'short', subcategory: 'Mystery' }), null);
  assert.equal(placeOf({ category: 'novel' }), null);
  assert.equal(placeOf(null), null);
});

test('three newest stories for each place, newest first', () => {
  const s = [1, 5, 3, 4, 2].map((n) => ({ slug: `h${n}`, category: 'short', subcategory: 'Horror', publishedAtMs: n }));
  const got = newestByPlace([...s, { slug: 'x', category: 'short', subcategory: 'Mystery', publishedAtMs: 9 }]);
  assert.deepEqual(got.horror.map((q) => q.slug), ['h5', 'h4', 'h3']);
  assert.deepEqual(got.romance, []);
});

test('opens are counted by place, for the days asked and no others', () => {
  const s = [{ slug: 'a', category: 'short', subcategory: 'Horror' }, { slug: 'b', category: 'short', subcategory: 'Horror' }, { slug: 'c', category: 'novel' }];
  const counts = { a: { hitsByDay: { '2027-01-21': 2, '2027-01-22': 3, '2027-01-01': 50 } }, b: { hitsByDay: { '2027-01-22': 1 } }, c: { hitsByDay: { '2027-01-22': 7 } } };
  assert.deepEqual(opensByPlace(s, counts, ['2027-01-21', '2027-01-22']), { horror: 6 });
  assert.deepEqual(opensByPlace(s, null, ['2027-01-22']), {});
});

test('the page can be used without scripts: every place is a real link, and there is one heading', () => {
  const h = page();
  for (const p of PLACES) assert.match(h, new RegExp(`data-place="${p.id}" href="${p.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/&/g, '&amp;')}"><b>`), p.id);
  assert.equal(h.match(/<h1/g).length, 1);
  for (const to of ['/public-library', '/bookstore', '/voices', '/ai-policy', 'https://calvaryfilms.co.uk']) assert.ok(h.includes(`href="${to}"`), to);
  assert.ok(h.includes('1,226 stories to read, 36 books in the shop.'));
});

test('a title can never close the script it travels in', () => {
  const places = PLACES.map((p) => (p.id === 'horror' ? { ...p, shelf: [{ title: '</script><img src=x onerror=alert(1)>', by: 'A & "B"', slug: 'x', on: '2027-01-01' }] } : p));
  const h = page({ places });
  assert.ok(!h.includes('</script><img'));
  const d = JSON.parse(h.match(/<script type="application\/json" id="isle-data">(.*?)<\/script>/s)[1]);
  assert.equal(d.places.find((p) => p.id === 'horror').shelf[0].title, '</script><img src=x onerror=alert(1)>');
});

test('words with a date in them know when to change', () => {
  const at = (ms, list) => list.find((l) => !l.until || ms < l.until);
  const print = PLACES.find((p) => p.id === 'print').lines;
  assert.match(at(Date.parse('2027-04-04T23:59:59+01:00'), print).line, /out on 5 April/);
  assert.match(at(Date.parse('2027-04-05T00:00:00+01:00'), print).line, /out now/);
  const [, winter, fto] = STARS;
  assert.match(at(Date.parse('2027-01-16T23:59:59Z'), winter.states).line, /on until 16 January/);
  assert.match(at(Date.parse('2027-01-17T00:00:00Z'), winter.states).line, /has closed/);
  assert.match(at(Date.parse('2027-04-07T23:59:59+01:00'), fto.states).sub, /8 April/);
  assert.match(at(Date.parse('2027-04-08T00:00:00+01:00'), fto.states).sub, /has been named/);
});

test('a lamp is lit once, and only for a place with something to read', () => {
  const box = new Map();
  globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  for (const id of ['horror', 'horror', 'home', 'nowhere', null, 'quizzes']) light(id);
  assert.equal(box.get('island_lit'), 'horror|quizzes');
  delete globalThis.localStorage;
  light('horror');                                   // no storage: nothing happens, nothing throws
});
