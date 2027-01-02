// ISLAND-1 — what the page is built from: invented stories in, the card's data out. And the year's keep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placesWith, starsWith, londonDay } from '../../app/lib/island/data.mjs';
import { PLACES } from '../../app/lib/island/places.mjs';
import { STARS } from '../../app/lib/island/stars.mjs';

const DAY = 864e5;
const NOW = Date.parse('2027-01-22T12:00:00Z');       // a Friday
const story = (slug, over = {}) => ({
  slug, title: `Title ${slug}`, author: 'Ada Fixture', category: 'short', subcategory: 'Horror', publishedAtMs: NOW - DAY,
  cover: `https://x.invalid/${slug}.png`, opening: 'Secret opening', authorUid: 'fixture-uid', trailerQuote: 'Secret quote', ...over,
});
const shelf = (stories, id) => placesWith(stories, NOW).find((p) => p.id === id).shelf;

test('a card story is its title, writer, address, day, cover and free week, and nothing else', () => {
  const [s] = shelf([story('a')], 'horror');
  assert.deepEqual(Object.keys(s).sort(), ['by', 'cover', 'free', 'on', 'slug', 'title']);
  assert.equal(s.by, 'Ada Fixture');
  assert.equal(s.on, '2027-01-21');
});
test('the small cover where there is one, else the cover', () => {
  const [a, b] = shelf([story('a', { coverSizes: { w360: 'small' } }), story('b', { publishedAtMs: NOW - 2 * DAY })], 'horror');
  assert.equal(a.cover, 'small');
  assert.equal(b.cover, 'https://x.invalid/b.png');
});
test('free: always by policy, until the last moment of its week, and null once that has passed', () => {
  const [now, old] = shelf([story('now'), story('old', { publishedAtMs: NOW - 20 * DAY })], 'horror');
  assert.ok(Number.isInteger(now.free) && now.free > NOW && now.free < NOW + 7 * DAY);
  assert.equal(old.free, null);
  assert.equal(shelf([story('p', { category: 'poetry', subcategory: '', publishedAtMs: NOW - 90 * DAY })], 'poetry')[0].free, 'always');
});
test('its day is London’s', () => {
  assert.equal(londonDay(Date.parse('2026-07-01T23:30:00Z')), '2026-07-02');
  assert.equal(londonDay(Date.parse('2027-01-21T23:30:00Z')), '2027-01-21');
});
test('a story with no title or no day is on no card, and no stories at all still leaves every place', () => {
  assert.deepEqual(shelf([story('a', { title: '' }), story('b', { publishedAtMs: undefined })], 'horror'), []);
  assert.deepEqual(placesWith([], NOW).map((p) => p.id), PLACES.map((p) => p.id));
});
test('a star is won where that edition has its final board, and only there', () => {
  assert.deepEqual(starsWith([STARS[1].id]).map((s) => s.won === true), STARS.map((_, i) => i === 1));
});
test('the island’s files are kept for a year', () => {
  const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
  for (const dir of ['v1', 'app']) assert.ok(headers.includes(`\n/island/${dir}/*\n  Cache-Control: public, max-age=31536000, immutable\n`), dir);
});
