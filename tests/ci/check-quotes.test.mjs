// WORDS-1 — scripts/stories/check-quotes.mjs, on invented stories. It never reads the live catalogue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyText, checkQuotes, marksPair, stopsMatching } from '../../scripts/stories/check-quotes.mjs';

const BODY = '<h3>One</h3><p>The tide <em>kept</em> its own&nbsp;hours &#8212; and “nobody” asked it why.</p><p>Mara didn’t wait. She r<em>a</em>n…</p>';
const text = bodyText(BODY);

test('a quote that is in its story passes, whatever its tags, spacing, capitals, marks, dashes and ends', () => {
  for (const q of ['The tide kept its own hours', 'the TIDE  kept\nits own hours - and "nobody" asked it why', '‘its own hours – and ‘nobody’ asked it why!’',
    'asked it why. Mara didn\'t wait', 'She ran...', '…She ran.', '']) assert.equal(stopsMatching(q, text), null, q);
});

test('a quote that isn’t says up to six of its own words, from where it stops', () => {
  assert.equal(stopsMatching('The tide kept its own time, and nobody asked it why at all', text), 'time, and nobody asked it why');
  assert.equal(stopsMatching('The tide kept its own hour', text), 'hour', 'half a word is not the word');
  assert.equal(stopsMatching('Mara did not wait', text), 'did not wait');
  assert.equal(stopsMatching('Mara didn’t wait, she ran', text), ', she ran', 'a mark inside the quote counts');
  assert.equal(stopsMatching('Harbour', text), 'Harbour');
});

// a straight 'Twas is listed: the picture would draw it with an opening mark, so somebody should look
test('quotation marks pair up; apostrophes are left alone', () => {
  for (const q of ['No marks at all', '‘One pair.’', '‘One.’ She said ‘two.’', '‘She said “stop” twice.’', 'The boys’ hats didn’t fit', '‘The boys’ hats.’', '’Twas ‘fine,’ said Mara', '’90s rain', '"Straight," she said']) assert.equal(marksPair(q), true, q);
  for (const q of ['‘Never closed', 'never opened.’', '‘Two in, ‘one out.’', '“Crossed ‘marks” here’', '"Straight, she said', 'a stray one”', "'Twas fine"]) assert.equal(marksPair(q), false, q);
});

test('the three lists: live stories only, names counted, no uid anywhere', () => {
  const past = '2026-01-01T09:00:00.000Z';
  const s = (over) => ({ title: 'T', author: 'Mara Quill', authorUid: 'uid-one', published: true, date: '1 January 2026', publishedAtMs: Date.parse(past), content: BODY, ...over });
  const r = checkQuotes([
    ['fine', s({ trailerQuote: 'Mara didn’t wait' })],
    ['wrong', s({ trailerQuote: 'Mara waited', author: 'M. Quill' })],
    ['unpaired', s({ trailerQuote: '‘Mara didn’t wait', author: 'Mara Quill' })],
    ['no-text', s({ trailerQuote: 'Mara', content: '', authorUid: 'uid-two', author: 'Ode Finch' })],
    ['no-quote', s({ authorUid: '', author: 'Ode Finch' })],
    ['hidden', s({ trailerQuote: 'not in it', published: false, author: 'Someone Else' })],
  ]);
  assert.deepEqual(r, {
    live: 5, quotes: 4, noText: ['no-text'], noAccount: 1,
    notInStory: [{ slug: 'wrong', from: 'waited' }], unpaired: ['unpaired'],
    names: [[['Mara Quill', 2], ['M. Quill', 1]]],
  });
  assert.doesNotMatch(JSON.stringify(r), /uid-/);
});

test('it only reads', () => {
  const src = readFileSync(new URL('../../scripts/stories/check-quotes.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /openGuard|firebase-admin|method:/);
});
