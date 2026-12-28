// SHARE-1 — the shared-link picture: its words, its breaks, its lock, its bytes. Invented stories; offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CARD, baselineIn, curl, evenLines, hhea, mix, planShareCard, quoteOf, renderShareCard, shareRecord } from '../../scripts/covers/share-card.mjs';
import { SHARE_PROBES, checkShareLock, nextShareLock } from '../../scripts/covers/share-lock.mjs';
import { registerFonts, renderCover } from '../../scripts/covers/render.mjs';
import { SHARE_CARD, shareImage } from '../../app/lib/shareCard.js';
import { buildIndexRecord } from '../../app/lib/storyIndex.js';

registerFonts();
const ctx = createCanvas(9, 9).getContext('2d');
const story = (over = {}) => ({ title: 'The Invented Tale', author: 'Ada Fixture', category: 'short', quote: 'The tide keeps what the town forgets.', ...over });
const plan = (over) => planShareCard(ctx, story(over));
const fill = (n) => Array(n).fill('tide').join(' ');

test('the lock holds, and its probes reach every size', () => {
  const r = checkShareLock();
  assert.deepEqual({ ok: r.ok, moved: r.moved }, { ok: true, moved: [] });
  const seen = new Set(Object.values(r.now).map((p) => p.size));
  for (const s of CARD.quote.sizes) assert.ok(seen.has(`quote ${s}`), `quote ${s}`);
  for (const s of CARD.title.sizes) assert.ok(seen.has(`title ${s}`), `title ${s}`);
  assert.equal(Object.keys(SHARE_PROBES).length, Object.keys(r.now).length);
});
test('a design that moved can’t be recorded without a new version', () => {
  const lock = { version: 1, probes: { a: { sha: 'x' } } };
  assert.throws(() => nextShareLock(lock, { a: { sha: 'y' } }, 1), /raise CARD_VERSION/);
  assert.equal(nextShareLock(lock, { a: { sha: 'y' } }, 2).version, 2);
  assert.equal(nextShareLock(lock, { a: { sha: 'x' }, b: { sha: 'z' } }, 1).version, 1);   // a new probe is not a new design
});

test('straight marks are curled, the site’s marks are kept', () => {
  assert.equal(curl(`"I don't know," she said, 'ever' (it's '90s) — "no"`), '“I don’t know,” she said, ‘ever’ (it’s ’90s) — “no”');
  assert.equal(quoteOf(story()), '‘The tide keeps what the town forgets.’');
  assert.equal(quoteOf(story({ quote: '“Leave it,” he said.' })), '“Leave it,” he said.');
  assert.equal(quoteOf(story({ quote: ' ' })), '');
});
test('the fewest lines, then the most even of every way to break them', () => {
  const width = (l) => l.length;
  assert.deepEqual(evenLines('aaa bb cc ddddd', 6, width), ['aaa', 'bb cc', 'ddddd']);    // greedy says 'aaa bb', 'cc', 'ddddd'
  assert.equal(evenLines('toolongword', 6, width), null);
  // against every possible break, on real widths
  ctx.font = '60px "Cormorant Garamond SemiBold"';
  const w = (l) => ctx.measureText(l).width, ws = 'We had one lamp and no oil and the whole of the winter to come'.split(' ');
  let best = null;
  for (let m = 0; m < 2 ** (ws.length - 1); m++) {
    const lines = [[ws[0]]];
    for (let i = 1; i < ws.length; i++) if (m & (1 << (i - 1))) lines.push([ws[i]]); else lines.at(-1).push(ws[i]);
    const ls = lines.map((l) => l.join(' ')), cost = ls.reduce((n, l) => n + (660 - w(l)) ** 2, 0);
    if (ls.every((l) => w(l) <= 660) && (!best || ls.length < best.ls.length || (ls.length === best.ls.length && cost < best.cost))) best = { ls, cost };
  }
  assert.deepEqual(evenLines(ws.join(' '), 660, w), best.ls);
});
test('no line ends on "I"', () => {
  for (let n = 4; n < 40; n++) for (const { text } of plan({ quote: `${fill(n)} and I ${fill(5)}` }).lines) assert.doesNotMatch(text, /(^|\s)I$/);
});

test('no line starts with a dash, whichever dash and however it is spaced', () => {
  for (const dash of ['—', '–']) for (const gap of [' ', '  ', '\n']) for (let n = 1; n < 40; n++) {
    const { lines } = plan({ quote: `${fill(n)}${gap}${dash} ${fill(5)}` });
    for (const { text } of lines) assert.doesNotMatch(text, /^[—–]/);
    assert.equal(lines.map((l) => l.text).join(' ').replace(/\s+/g, ' '), `‘${fill(n)} ${dash} ${fill(5)}’`);   // nothing lost
  }
});
test('an "f" clears the mark after it, as every other letter does, and the key still comes from the stored quote', () => {
  const drawn = (quote) => plan({ quote }).lines.map((l) => l.text).join(' ');
  for (const mark of ['’', '”', '!', '?', ')', ']']) assert.match(drawn(`“(The [reef${mark} waits.`), new RegExp(`reef\u200a\\${mark}`));
  assert.match(drawn('The tide keeps itself'), /itself\u200a’$/);
  assert.doesNotMatch(drawn('The reef, itself. Of tides, reefs, foam'), /\u200a/);
  assert.equal(quoteOf(story({ quote: 'The tide keeps itself' })), '‘The tide keeps itself’');
  // ink, not advance: the gap between the letter's right edge and the mark's left
  ctx.font = '100px "Cormorant Garamond SemiBold"';
  const gap = (a, space, b) => ctx.measureText(a + space).width - ctx.measureText(a).actualBoundingBoxRight - ctx.measureText(b).actualBoundingBoxLeft;
  assert.ok(gap('f', '', '’') < -10 && gap('f', '\u200a', '’') >= 0, `${gap('f', '', '’')} → ${gap('f', '\u200a', '’')}`);
});
test('the CMS keeps the picture’s address on a save, and knows the field', () => {
  const list = readFileSync(new URL('../../app/admin/page.js', import.meta.url), 'utf8').match(/const PRESERVED_EXPECTED = \[([^\]]*)\]/)[1];
  assert.match(list, /'shareCard'/);
});

test('everything stays in its box: whole words, inside the measure, 400 high', () => {
  for (const [name, s] of Object.entries(SHARE_PROBES)) {
    const p = planShareCard(ctx, s), lead = p.size * (p.kind === 'quote' ? CARD.quote.leading : CARD.title.leading);
    const top = p.lines[0].y - baselineIn('Cormorant Garamond SemiBold', p.size, lead);
    const bottom = p.writer ? p.rule.y + 21 + p.writer.px * CARD.writer.leading : top + p.lines.length * lead;
    assert.ok(top >= 99.99 && bottom <= 500.01, `${name}: ${top}–${bottom}`);
    assert.ok(Math.abs(top - 100 - (500 - bottom)) < 0.01, `${name} is centred`);
    ctx.font = `${p.size}px "Cormorant Garamond SemiBold"`;
    if (p.kind === 'quote') p.lines.forEach(({ text }, i) => assert.ok(ctx.measureText(i ? text : text.slice(p.hung.length)).width <= 660, name));
    if (p.writer) { ctx.font = `${p.writer.px}px "Cormorant Garamond Italic"`; assert.ok(ctx.measureText(p.writer.text).width <= 660); }
  }
});
test('no quote, or one too long: the title in capitals, no marks, and it says why', () => {
  const none = plan({ quote: '' }), long = plan({ quote: fill(120) });
  assert.deepEqual([none.kind, none.why, long.kind, long.why], ['title', 'no quote', 'title', 'the quote is too long']);
  assert.equal(none.lines.map((l) => l.text).join(' '), 'THE INVENTED TALE');
  assert.throws(() => plan({ quote: '', title: `${fill(3)} ${'w'.repeat(60)}` }), /fits/);
});
test('a name wider than the measure shrinks until it fits', () => {
  assert.equal(plan().writer.px, 46);
  assert.ok(plan({ author: 'Anne-Marie Fixture-Montgomery of the Invented Isles' }).writer.px < 46);
});
test('baselines come from the font’s own hhea, and colours from the livery', () => {
  assert.deepEqual(hhea('Cormorant Garamond SemiBold'), { ascent: 0.924, descent: 0.287 });
  assert.equal(baselineIn('Cormorant Garamond SemiBold', 100, 110).toFixed(2), '86.85');
  assert.equal(mix('#000000', '#ffffff', 0.5), 'rgb(128, 128, 128)');
});

test('the JPEG: 1200 × 630, under 300 KB, the same twice, the whole cover where it belongs', async () => {
  const cover = renderCover({ slug: 'invented-tale', title: 'The Invented Tale', author: 'Ada Fixture', category: 'flash' }).png;
  const a = await renderShareCard(story({ category: 'flash' }), cover), b = await renderShareCard(story({ category: 'flash' }), cover);
  assert.ok(a.jpeg.equals(b.jpeg));
  assert.ok(a.jpeg.length < 300 * 1024 && a.jpeg.length > 20 * 1024);
  assert.equal(a.jpeg.subarray(0, 3).toString('hex'), 'ffd8ff');
  const img = await loadImage(a.jpeg);
  assert.deepEqual([img.width, img.height], [SHARE_CARD.width, SHARE_CARD.height]);
});

test('the page: the picture when there is one, and nothing for any other address', () => {
  const url = 'https://firebasestorage.googleapis.com/v0/b/b.test/o/share-cards%2Finvented-tale%2Fabc.jpg?alt=media&token=t';
  assert.deepEqual(shareImage({ ...story(), shareCard: url }), { url, width: 1200, height: 630, type: 'image/jpeg', alt: 'The Invented Tale by Ada Fixture' });
  for (const shareCard of [undefined, null, '', 'https://elsewhere.test/share-cards%2Fa.jpg', { a: 1 }]) assert.equal(shareImage({ ...story(), shareCard }), null);
});
test('the index never gets the field', () => assert.equal('shareCard' in buildIndexRecord('invented-tale', { ...story(), shareCard: 'x' }), false));
test('the record it draws from is the title, writer, quote and category, and nothing else', () => {
  assert.deepEqual(shareRecord({ title: 'T', author: 'A', trailerQuote: 'q', category: 'news', content: 'never' }), { title: 'T', author: 'A', quote: 'q', category: 'news' });
});
