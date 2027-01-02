// OPEN-1 (ruling 130) — WHAT A LINK TO A READER'S PIECE SHOWS, over two real builds.
//
//   npm run test:open-pages:export      (firebase emulators:exec --only database … this file)
//
// Invented pieces, seeded into the database emulator; Storage is stood in for by open-pages-covers.preload.mjs.
// The first build has every case. Then one live piece is deleted and the site is built again, as it is when a
// piece is taken down (ruling 47), and its words must be gone from the export. That its old address then answers
// 404, not Cloudflare's kept copy, is the edge guard's: tests/edge/guard.test.mjs.
// The cutting and the picture rule on their own: tests/openpages/piece-link.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seed } from '../unreleased/fixture.mjs';
import { catalogue } from './unreleased-export.fixture.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'out');
const KEPT = join(ROOT, `.out-as-found-${process.pid}`);   // beside out/: a rename cannot cross devices
const BASE = 'https://calvaryscribblings.co.uk';
const COVER = (n) => `https://firebasestorage.googleapis.com/v0/b/calvary-scribblings.firebasestorage.app/o/open_pages%2F${n}.jpg?alt=media`;
const HOUSE = `${BASE}/share/open-pages-1.jpg`;

const piece = (title, over = {}) => ({
  title, body: 'The ferry was late. Nobody on the quay minded.', authorUid: 'emu-author', authorName: 'Ada Fixture', authorHandle: 'adafixture',
  genre: 'General', status: 'live', createdAt: 1790000000000, ...over,
});
const LONG = `## The *Harbour*\n\n> ${'The lamps were lit along the quay one by one. '.repeat(8)}`;
const P = {
  '-Oemusmallcover00001': piece('Emu Small Cover', { coverImage: COVER('emu-small') }),
  '-Oemubigcover0000001': piece('Emu Big Cover', { coverImage: COVER('emu-big') }),
  '-Oemunocover00000001': piece('Emu No Cover'),
  '-Oemunosize000000001': piece('Emu No Size', { coverImage: COVER('emu-nosize') }),
  '-Oemumissing00000001': piece('Emu Missing Cover', { coverImage: COVER('emu-missing') }),
  '-Oemulong00000000001': piece('Emu Long Markdown', { body: LONG }),
  '-Oemupoem00000000001': piece('Emu Poem', { body: 'The tide came in\nand went\n\nand took the boat' }),
  '-Oemuremoved00000001': piece('Emu Removed Piece', { status: 'removed', body: 'Emu removed words.', coverImage: COVER('emu-small') }),
  '-Oemunotitle00000001': piece('   ', { body: 'Emu untitled words.' }),
  '-Oemudeleted00000001': piece('Emu Deleted Piece', { body: 'Emu deleted words, soon to go.' }),
};
const DELETED = '-Oemudeleted00000001';

const tmp = mkdtempSync(join(tmpdir(), 'open-pages-links-'));
const first = join(tmp, 'first'), second = join(tmp, 'second');
function build(to) {
  execFileSync('npx', ['next', 'build'], {
    cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: 900000,
    env: { ...process.env, NEXT_PUBLIC_FB_EMULATOR: '1', NODE_OPTIONS: `--import ${pathToFileURL(join(ROOT, 'tests/build/open-pages-covers.preload.mjs')).href}` },
  });
  cpSync(OUT, to, { recursive: true, filter: (f) => !f.startsWith(join(OUT, 'dict')) && !f.startsWith(join(OUT, '_next')) });
}

before(async () => {
  assert.ok(process.env.FIREBASE_DATABASE_EMULATOR_HOST, 'run through `npm run test:open-pages:export`: it needs the database emulator');
  if (existsSync(OUT)) renameSync(OUT, KEPT);
  try {
    await seed({ ...catalogue(), open_pages: P });
    build(first);
    const { [DELETED]: gone, ...left } = P;
    await seed({ open_pages: left });
    build(second);
  } finally {
    rmSync(OUT, { recursive: true, force: true });
    if (existsSync(KEPT)) renameSync(KEPT, OUT);
  }
});
after(() => rmSync(tmp, { recursive: true, force: true }));

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function read(dir, id) {
  const html = readFileSync(join(dir, 'open-pages', `${id}.html`), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<svg\b[\s\S]*?<\/svg>/g, '');
  const meta = Object.fromEntries([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map((m) => [m[1], unesc(m[2])]));
  return { titles: [...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => unesc(m[1])), canonical: [...html.matchAll(/rel="canonical" href="([^"]*)"/g)].map((m) => m[1]), meta };
}
function own(id, { picture, description }) {
  const p = read(first, id), { title } = P[id], url = `${BASE}/open-pages/${id}`;
  assert.deepEqual(p.titles, [`${title} · Open Pages · Calvary Scribblings`]);
  assert.deepEqual(p.canonical, [url]);
  assert.equal(p.meta.robots, undefined);
  assert.equal(p.meta['og:url'], url);
  assert.equal(p.meta['og:type'], 'article');
  assert.equal(p.meta['twitter:card'], 'summary_large_image');
  for (const k of ['og:title', 'twitter:title']) assert.equal(p.meta[k], title, k);
  for (const k of ['description', 'og:description', 'twitter:description']) assert.equal(p.meta[k], description, k);
  for (const k of ['og:image', 'twitter:image']) assert.equal(p.meta[k], picture, k);
  const size = [p.meta['og:image:width'], p.meta['og:image:height']];
  if (picture === HOUSE) {
    assert.deepEqual(size, ['1200', '630']);
    assert.equal(p.meta['og:image:alt'], 'A writer’s hut with pages pegged out to dry on the beach');
  } else assert.deepEqual(size, [undefined, undefined], 'a cover’s shape is not ours to state');
}
const PLAIN = 'The ferry was late. Nobody on the quay minded.';

test('a small cover: its own title, words, address and cover, with no size stated', () => own('-Oemusmallcover00001', { picture: COVER('emu-small'), description: PLAIN }));
for (const [id, what] of [['-Oemubigcover0000001', 'a cover of 600 KB'], ['-Oemunocover00000001', 'no cover'], ['-Oemunosize000000001', 'a cover whose size isn’t given'], ['-Oemumissing00000001', 'a cover that can’t be read']]) {
  test(`${what}: its own words, and the Open Pages picture`, () => own(id, { picture: HOUSE, description: PLAIN }));
}
test('Markdown goes, and a long opening is cut at a whole word', () => {
  const d = read(first, '-Oemulong00000000001').meta.description;
  assert.match(d, /^The Harbour The lamps were lit/);
  assert.match(d, /(lamps|were|lit|along|the|quay|one|by|one\.|The)…$/);
  assert.ok(d.length > 140 && d.length <= 160, String(d.length));
  own('-Oemulong00000000001', { picture: HOUSE, description: d });
});
test('a poem’s lines are joined by spaces', () => own('-Oemupoem00000000001', { picture: HOUSE, description: 'The tide came in and went and took the boat' }));

for (const [id, what] of [['-Oemuremoved00000001', 'a removed piece'], ['-Oemunotitle00000001', 'a piece with no title']]) {
  test(`${what}: the general title, line and picture, and noindex`, () => {
    const p = read(first, id);
    assert.deepEqual(p.titles, ['Open Pages · Calvary Scribblings']);
    assert.match(p.meta.robots, /noindex/);
    assert.deepEqual(p.canonical, []);
    for (const k of ['description', 'og:description', 'twitter:description']) assert.equal(p.meta[k], 'Original writing, published by readers like you.', k);
    for (const k of ['og:image', 'twitter:image']) assert.equal(p.meta[k], HOUSE, k);
    assert.doesNotMatch(JSON.stringify(p), /Emu /, 'its own words are on its link');
  });
}

test('a deleted piece: after the rebuild it has no page, and its title and words are nowhere in the export', () => {
  assert.equal(read(first, DELETED).meta['og:title'], 'Emu Deleted Piece', 'it was never there to go');
  assert.equal(existsSync(join(second, 'open-pages', `${DELETED}.html`)), false);
  const files = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  const texts = files(second).filter((f) => /\.(html|txt|xml|json)$/.test(f));
  assert.ok(texts.length > 50, 'the second build is there to be read');
  assert.equal(texts.filter((f) => /Emu Deleted Piece|Emu deleted words/.test(readFileSync(f, 'utf8'))).length, 0);
  assert.match(readFileSync(join(second, '404.html'), 'utf8'), /name="robots" content="noindex/, 'the page its address lands on is kept out of search');
});
