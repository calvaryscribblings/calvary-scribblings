// GREEN-1 — A FIXED CATALOGUE FOR THE LAYER RATCHET. Never the live one.
//
// The ratchet used to measure the live shop, so it went red when four books were published
// (262 layers against 260): the product working as designed broke CI. CLAUDE.md, "No test may
// pin to live data that editors change". This module is the shelf the ratchet measures instead,
// written into the emulator only (tests/bookstore/layers.spec.mjs).
//
// Every record is checked against validateTitle()/validatePublisher() when the module loads, so a
// schema change that the fixture no longer meets fails here, loudly, rather than drawing an empty
// shelf that "passes" with no boards on it.
import { validateTitle, validatePublisher, GENRES, SCHEMA_VERSION } from '../../app/lib/bookstore/schema.js';

export const PUBLISHER_ID = 'layers-fixture-press';
export const COVER_PATH = '/__layers-fixture__/cover.png';

/** A 2:3 PNG, 1×1 scaled by the browser. The pixels don't matter to compositing; the <img> does. */
export const COVER_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const AT = 1_790_000_000_000; // fixed, so nothing in the fixture moves with the clock

export function publisher() {
  return {
    schemaVersion: SCHEMA_VERSION, name: 'Layers Fixture Press', slug: PUBLISHER_ID,
    contactEmail: 'fixture@example.test', salesSplit: 0.5, status: 'active', titlesCount: 0,
    addedAt: AT, updatedAt: AT,
  };
}

/** Title `i` of the fixture: a plain record, spread across the genres, every field the shop reads. */
export function title(i, origin) {
  const n = String(i + 1).padStart(2, '0');
  return {
    schemaVersion: SCHEMA_VERSION,
    slug: `layers-fixture-${n}`,
    title: `Fixture Title ${n}`,
    author: `Fixture Author ${n}`,
    publisherId: PUBLISHER_ID,
    synopsis: 'A fixture book for the compositing ratchet. It is never published anywhere real.',
    coverUrl: `${origin}${COVER_PATH}?n=${n}`,
    epubPath: `bookstore_epubs/layers-fixture-${n}/master.epub`, // never fetched: the shelf draws no file
    prices: { gbp: 999 },
    genre: GENRES[i % GENRES.length],
    publishedDate: `2026-0${1 + (i % 9)}-${String(1 + (i % 27)).padStart(2, '0')}`,
    addedAt: AT + i,
    updatedAt: AT + i,
    status: 'published',
    featured: false,
    bestseller: false,
    territoriesAllowed: '*',
    salesCount: 0,
    ratingAverage: null,
    ratingCount: 0,
  };
}

/** The whole catalogue for `count` books, as a multi-path update. */
export function catalogue(count, origin) {
  const out = { [`bookstore_publishers/${PUBLISHER_ID}`]: publisher() };
  for (let i = 0; i < count; i++) out[`bookstore_titles/layers-fixture-${String(i + 1).padStart(2, '0')}`] = title(i, origin);
  return out;
}

// Checked at load: a fixture the schema refuses is a fixture the shop may not draw.
{
  const p = validatePublisher(publisher());
  if (!p.valid) throw new Error(`layers fixture: the publisher no longer validates: ${p.errors.join('; ')}`);
  for (let i = 0; i < 24; i++) {
    const t = validateTitle(title(i, 'http://localhost'));
    if (!t.valid) throw new Error(`layers fixture: title ${i} no longer validates: ${t.errors.join('; ')}`);
  }
}
