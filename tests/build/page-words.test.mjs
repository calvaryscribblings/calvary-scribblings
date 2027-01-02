// TITLES-1 (ruling 129) — EVERY PAGE HAS A NAME, AND NO PAGE WEARS ANOTHER'S.
//
//   npx next build && npm run test:words:export
//
// Over a BUILT out/. Next hands a layout's metadata to every page underneath it, field by field: a page that
// sets only a title still takes the canonical, the line and the picture of the page above. So the words of each
// page in the table are read back whole from its HTML, and every other page is compared with each page above it.
// The approved words and the pictures' checksums are in tests/build/fixtures/page-words.json. Nothing here
// names a story, a book, a series or a reader's piece (CLAUDE.md: no test pins live data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PAGE_WORDS } from '../../app/lib/pageWords.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = process.env.WORDS_OUT || join(ROOT, 'out');
const BASE = 'https://calvaryscribblings.co.uk';
const APPROVED = JSON.parse(readFileSync(join(ROOT, 'tests/build/fixtures/page-words.json'), 'utf8'));
const MAX_BYTES = 300 * 1024;

// These take the title of the page above on purpose. Everything else of that page's is still refused.
//   the instalment pages: an instalment's own title may not be built into a page before its release;
//   the notifications settings and a held book: noindex pages of the reader's own, under one tab title;
//   a voice that isn't published: noindex, and its page may not say whose it is.
const SAME_TITLE = [/^\/series\/(read|instalment)\/[^/]+$/, /^\/notifications\/settings$/, /^\/my-library\/book$/];
const sharesTitle = (route, p) => SAME_TITLE.some((re) => re.test(route)) || (/^\/voices\/[^/]+$/.test(route) && /noindex/.test(p.meta.robots?.[0] || ''));

// These set the same picture as the page above for themselves: the competition's own.
const SAME_PICTURE = [/^\/fifty-to-one\/(rules|privacy)$/];

// A reader's piece (OPEN-1): held by its own test, below.
const PIECE = /^\/open-pages\/(?!(?:new|drafts)$)[^/]+$/;

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : []; });
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? unesc(m[1]) : undefined; };

function readPage(html) {
  // An inline icon's <title> is not the page's, and neither is anything inside a script.
  const plain = html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<svg\b[\s\S]*?<\/svg>/g, '');
  const meta = {};
  for (const [tag] of plain.matchAll(/<meta\b[^>]*>/g)) {
    const key = attr(tag, 'name') || attr(tag, 'property');
    if (key) (meta[key] ||= []).push(attr(tag, 'content'));
  }
  return {
    titles: [...plain.matchAll(/<title[^>]*>([^<]*)<\/title>/g)].map((m) => unesc(m[1])),
    canonical: [...plain.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/g)].map((m) => attr(m[0], 'href')),
    meta,
  };
}

const pages = new Map();
if (existsSync(OUT)) for (const file of walk(OUT)) {
  const route = `/${relative(OUT, file).replace(/\.html$/, '')}`.replace(/^\/index$/, '/');
  if (/^\/(admin|reader)(\/|$)/.test(route)) continue;
  const html = readFileSync(file, 'utf8');
  if (!html.includes('/_next/static/')) continue;       // a file from public/, not a page of the app
  pages.set(route, readPage(html));
}
const say = (list) => `${list.length}: ${[...new Set(list.map((r) => r.replace(/^(\/(?:stories|voices|bookstore|series(?:\/read|\/instalment)?|open-pages(?:\/edit)?))\/[^/]+/, '$1/…')))].join(', ')}`;
const one = (p, key) => { const v = p.meta[key] || []; assert.ok(v.length <= 1, `${key} is there ${v.length} times`); return v[0]; };

test('the export is built', () => {
  assert.ok(pages.size > APPROVED.words.length, `only ${pages.size} pages in ${OUT}: run next build first`);
});

test('the table is what Ikenna approved, word for word', () => {
  assert.deepEqual(PAGE_WORDS, APPROVED.words);
});

test('every page outside /admin and /reader has exactly one title', () => {
  const wrong = [...pages].filter(([, p]) => p.titles.length !== 1 || !p.titles[0].trim()).map(([r]) => r);
  assert.equal(wrong.length, 0, say(wrong));
});

for (const row of APPROVED.words) {
  test(`${row.route}: its own words, and nothing else's`, () => {
    const p = pages.get(row.route);
    assert.ok(p, 'the page is not in the export');
    if (row.title) {
      assert.deepEqual(p.titles, [row.title]);
      assert.equal(one(p, 'description'), row.description);
    }
    if (row.search) {
      assert.ok(one(p, 'description')?.trim(), 'no line');
      assert.deepEqual(p.canonical, [row.route === '/' ? BASE : BASE + row.route]);
      assert.equal(p.meta.robots, undefined, 'a page for search says noindex');
      assert.equal(one(p, 'og:url'), row.route === '/' ? BASE : BASE + row.route);
    } else {
      assert.match(one(p, 'robots') || '', /noindex/);
      assert.deepEqual(p.canonical, [], 'a page kept out of search names a canonical');
    }
    if (!row.picture) {
      const card = Object.keys(p.meta).filter((k) => /^(og|twitter):/.test(k));
      assert.deepEqual(card, [], 'the table gives it no card');
      return;
    }
    if (row.title) {
      assert.equal(one(p, 'og:title'), row.title);
      assert.equal(one(p, 'twitter:title'), row.title);
      assert.equal(one(p, 'og:description'), row.description);
      assert.equal(one(p, 'twitter:description'), row.description);
    } else {
      for (const k of ['og:title', 'og:description', 'twitter:title', 'twitter:description']) assert.ok(one(p, k)?.trim(), `no ${k}`);
    }
    assert.equal(one(p, 'og:image'), BASE + row.picture);
    assert.equal(one(p, 'og:image:width'), '1200');
    assert.equal(one(p, 'og:image:height'), '630');
    assert.equal(one(p, 'og:image:alt'), row.alt);
    assert.equal(one(p, 'twitter:card'), 'summary_large_image');
    assert.equal(one(p, 'twitter:image'), BASE + row.picture);
  });
}

test('the sitemap lists the six it was missing, once each, and no page kept out of search', () => {
  const urls = [...readFileSync(join(OUT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  for (const r of ['/membership', '/quizzes', '/leaderboard', '/leaderboard/winter-2026', '/reading-program', '/open-pages']) {
    assert.equal(urls.filter((u) => u === BASE + r).length, 1, r);
  }
  for (const w of APPROVED.words) if (!w.search) assert.ok(!urls.includes(BASE + w.route), w.route);
});

test('no two pages for search share a title', () => {
  const titles = APPROVED.words.filter((w) => w.search).map((w) => pages.get(w.route)?.titles[0]);
  assert.equal(new Set(titles).size, titles.length);
});

test('each picture is in the export: 1200 by 630, under 300 KB, and the one approved under that name', () => {
  const used = [...new Set(APPROVED.words.map((w) => w.picture).filter(Boolean))].sort();
  assert.deepEqual(Object.keys(APPROVED.pictures).sort(), used);
  for (const pic of used) {
    const b = readFileSync(join(OUT, pic));
    assert.ok(b.length < MAX_BYTES, `${pic} is ${b.length} bytes`);
    assert.deepEqual(jpegSize(b), [1200, 630], pic);
    assert.equal(createHash('sha256').update(b).digest('hex'), APPROVED.pictures[pic],
      `${pic} changed under its old name: messaging apps remember a picture by its address, so give it a new number`);
  }
});

test('/island has its own name, and is kept out of search and the sitemap until it is the front door', () => {
  const p = pages.get('/island');
  assert.ok(p, 'the page is not in the export');
  assert.deepEqual(p.titles, ['The Island · Calvary Scribblings']);
  assert.match(one(p, 'robots') || '', /noindex/);
  assert.deepEqual(p.canonical, [BASE]);
  assert.ok(!readFileSync(join(OUT, 'sitemap.xml'), 'utf8').includes('/island'));
});

test('no page carries the metadata of the page above it', () => {
  const table = new Set(APPROVED.words.map((w) => w.route));
  const KEYS = ['description', 'og:title', 'og:description', 'og:url', 'og:image', 'twitter:title', 'twitter:description', 'twitter:image'];
  let compared = 0;
  const wrong = [];
  for (const [route, p] of pages) {
    if (table.has(route) || PIECE.test(route)) continue;  // read back whole, above and below
    for (let up = route; (up = up.slice(0, up.lastIndexOf('/')));) {
      const above = pages.get(up);
      if (!above) continue;
      compared += 1;
      if (p.titles[0] === above.titles[0] && !sharesTitle(route, p)) wrong.push(`${route} title`);
      if (p.canonical.length && p.canonical[0] === above.canonical[0]) wrong.push(`${route} canonical`);
      for (const k of KEYS) if (!(/:image$/.test(k) && SAME_PICTURE.some((re) => re.test(route))) && p.meta[k] && p.meta[k][0] === above.meta[k]?.[0]) wrong.push(`${route} ${k}`);
    }
  }
  assert.ok(compared > 0, 'no page had a page above it: this measured nothing');
  assert.equal(wrong.length, 0, say(wrong));
});

test('a reader’s piece has its own title and address, or else the general title, no address and noindex', (t) => {
  const GENERAL = 'Open Pages · Calvary Scribblings';
  const line = APPROVED.words.find((w) => w.route === '/open-pages');
  const pieces = [...pages].filter(([r]) => PIECE.test(r));
  let own = 0;
  const wrong = pieces.filter(([route, p]) => {
    const m = (k) => p.meta[k]?.[0];
    if (p.titles[0] === GENERAL) {
      return !(/noindex/.test(m('robots') || '') && !p.canonical.length && !p.meta['og:url']
        && m('og:title') === GENERAL && m('description') === line.description && m('og:image') === BASE + line.picture);
    }
    own += 1;
    return !(m('og:title') && p.titles[0] === `${m('og:title')} · ${GENERAL}` && !p.meta.robots
      && p.canonical.length === 1 && p.canonical[0] === BASE + route && m('og:url') === BASE + route
      && m('description') !== line.description && m('og:image') && (m('description') || '').length <= 160);
  });
  assert.ok(pieces.length > 0, 'the build makes at least its placeholder page');
  assert.equal(wrong.length, 0, `${wrong.length} of ${pieces.length} pieces`);
  t.diagnostic(`${own} pieces with their own words, ${pieces.length - own} without`);
});

test('the words come from the table alone: it reads nothing, so no unreleased story can reach it', () => {
  const src = readFileSync(join(ROOT, 'app/lib/pageWords.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src, /\bimport\b|\brequire\(|\bfetch\(|firebase|process\.env/);
  for (const w of PAGE_WORDS) {
    assert.doesNotMatch(w.route, /^\/(stories|reader)\b|\[/);
    if (w.picture) assert.match(w.picture, /^\/share\/[a-z0-9-]+-\d+\.jpg$/);
  }
});

/** Width and height from a JPEG's own frame header. */
function jpegSize(b) {
  assert.equal(b.readUInt16BE(0), 0xffd8, 'not a JPEG');
  for (let i = 2; i < b.length;) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
