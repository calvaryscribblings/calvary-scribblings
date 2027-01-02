// OPEN-1 (ruling 130) — the opening and the picture on a link to a piece, without a build.
// The pages themselves: tests/build/open-pages-links.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COVER_MAX_BYTES, EXCERPT_MAX, coverFits, pieceExcerpt, pieceMetadata } from '../../app/lib/pieceLink.js';

const COVER = 'https://firebasestorage.googleapis.com/v0/b/calvary-scribblings.firebasestorage.app/o/open_pages%2Femu.jpg?alt=media';
const answer = (length, { status = 200, type = 'image/png' } = {}) => async () => new Response(null, { status, headers: { 'content-type': type, ...(length === null ? {} : { 'content-length': String(length) }) } });
const quick = { retryMs: 0 };

test('the opening: short is whole, long is cut at a whole word inside the limit, and says it was cut', () => {
  assert.equal(EXCERPT_MAX, 160);
  assert.equal(pieceExcerpt('Short and whole.'), 'Short and whole.');
  const exact = `${'word '.repeat(31)}words`;
  assert.equal(exact.length, 160);
  assert.equal(pieceExcerpt(exact), exact, 'exactly the limit is not cut');
  const cut = pieceExcerpt(`${exact} more`);
  assert.equal(cut, `${'word '.repeat(30)}word…`);
  assert.equal(pieceExcerpt(`${'a'.repeat(155)}, and then`), `${'a'.repeat(155)}…`, 'no comma left hanging before the …');
  const one = pieceExcerpt('é'.repeat(300));
  assert.equal(one, `${'é'.repeat(159)}…`, 'one unbroken word is cut where it must be');
  assert.doesNotMatch(pieceExcerpt('🌊'.repeat(300)), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, 'never through the middle of a character');
  for (const none of [null, undefined, 7, '', '  \n ']) assert.equal(pieceExcerpt(none), '');
});

test('the opening: no Markdown, and a poem’s lines stay apart', () => {
  const md = '# A Heading\n\n> *First* line\\\nand **second**  \nthird, [a link](https://x.test) ![a picture](https://x.test/y.png)\n\n***\n\n---\n\n- one\n1. two\n\nhe said \\*no\\*';
  assert.equal(pieceExcerpt(md), 'A Heading First line and second third, a link one two he said no');
});

test('a cover fits only when Storage says it is an image under 600 KB', async () => {
  assert.equal(COVER_MAX_BYTES, 600_000);
  const fits = (url, f) => coverFits(url, { fetchImpl: f, ...quick });
  assert.equal(await fits(COVER, answer(599_999)), true);
  assert.equal(await fits(COVER, answer(600_000)), false);
  assert.equal(await fits(COVER, answer(null)), false, 'no size given');
  assert.equal(await fits(COVER, answer(0)), false, 'an empty file');
  assert.equal(await fits(COVER, answer(10, { status: 404 })), false);
  assert.equal(await fits(COVER, answer(10, { type: 'text/html' })), false);
  assert.equal(await fits(COVER, async () => { throw new TypeError('down'); }), false);
});

test('a cover is asked for by HEAD, with a deadline, and once more after a stumble', async () => {
  const calls = [];
  const f = async (url, init) => { calls.push([url, init]); if (calls.length === 1) throw new TypeError('down'); return answer(10)(); };
  assert.equal(await coverFits(COVER, { fetchImpl: f, ...quick }), true);
  assert.equal(calls.length, 2);
  for (const [url, init] of calls) { assert.equal(url, COVER); assert.equal(init.method, 'HEAD'); assert.ok(init.signal); assert.equal(init.redirect, 'error'); }
});

test('only a file in our own Storage is asked for at all', async () => {
  let asked = 0;
  const small = async () => { asked += 1; return answer(10)(); };
  for (const url of [null, '', 7, 'https://x.test/a.jpg', COVER.replace('https', 'http'), COVER.replace('calvary-scribblings.', 'other.'), `https://x.test/?${COVER}`, COVER.replace('firebasestorage.googleapis.com', 'firebasestorage.googleapis.com@x.test')]) {
    assert.equal(await coverFits(url, { fetchImpl: small, ...quick }), false, String(url));
  }
  assert.equal(asked, 0);
});

test('only a live piece with a title speaks for itself', async () => {
  const live = { title: 'Emu', body: 'Words.', status: 'live', coverImage: COVER };
  const at = (post) => pieceMetadata('-Oemu', post, { fits: async () => true });
  assert.equal((await at(live)).title, 'Emu · Open Pages · Calvary Scribblings');
  for (const post of [null, undefined, {}, { ...live, title: '' }, { ...live, title: '  ' }, { ...live, title: 7 }, ...['removed', 'flagged', 'pending', undefined, 'LIVE'].map((status) => ({ ...live, status }))]) {
    const m = await at(post);
    assert.equal(m.title, 'Open Pages · Calvary Scribblings');
    assert.equal(m.robots.index, false);
    assert.equal(m.alternates, null);
    assert.doesNotMatch(JSON.stringify(m), /Emu|Words\.|firebasestorage/);
  }
});
