// SHELF-1 — every shelf button has an address: /short?shelf=horror. The words half, and the five pages' wiring.
// The browser half is tests/shelves/shelves.spec.mjs. Mutants: tests/shelves/shelves-mutations.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as taxonomy from '../../app/lib/taxonomy.js';

const { SUBCATEGORIES, shelfSlug, shelfFromSlug } = taxonomy;
const src = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('every label in every category goes to its address and back', () => {
  for (const [category, labels] of Object.entries(SUBCATEGORIES)) {
    for (const label of labels) {
      const slug = shelfSlug(label);
      assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${category}: ${label}`);
      assert.equal(encodeURIComponent(slug), slug);
      assert.equal(shelfFromSlug(category, slug), label, `${category}: ${label}`);
    }
  }
});

test('no two shelves in a category share an address, and none is called all', () => {
  for (const [category, labels] of Object.entries(SUBCATEGORIES)) {
    const slugs = labels.map(shelfSlug);
    assert.equal(new Set(slugs).size, slugs.length, category);
    assert.ok(!slugs.includes('all'), category);
  }
});

test('the words: lower case, & as and, one hyphen for anything else', () => {
  assert.equal(shelfSlug('Slice of Life'), 'slice-of-life');
  assert.equal(shelfSlug('Sci-Fi'), 'sci-fi');
  assert.equal(shelfSlug('Op-Ed'), 'op-ed');
  assert.equal(shelfSlug('Loss & Recovery'), 'loss-and-recovery');
  assert.equal(shelfSlug('One -- Two'), 'one-two');
});

test('an unknown word, an empty one and odd text are no shelf', () => {
  const odd = ['', null, undefined, 'all', 'nope', 'Horror', ' horror', 'horror ', 'horror/', '-', '%', '<b>', '__proto__', 'constructor', 'loss-recovery', 'x'.repeat(5000)];
  for (const category of Object.keys(SUBCATEGORIES)) for (const o of odd) assert.equal(shelfFromSlug(category, o), null, `${category}: ${String(o).slice(0, 20)}`);
  assert.equal(shelfFromSlug('poetry', 'horror'), null, 'a shelf of another category');
  assert.equal(shelfFromSlug('nowhere', 'horror'), null);
});

for (const page of ['short', 'flash', 'poetry', 'news', 'inspiring']) {
  test(`/${page} keeps its shelf in the address and says which button is pressed`, () => {
    const s = src(`app/${page}/page.js`);
    assert.match(s, /const \[activeTab, setActiveTab\] = useShelfAddress\(cat, shelf\);/);
    assert.match(s, /aria-pressed=\{activeTab === tab\.value\}/);
    assert.doesNotMatch(s, /useSearchParams/);
  });
}
