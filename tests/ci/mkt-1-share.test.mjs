// MKT-1 part 3 — the words a story's link carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quoted, storyShareUrl, storyUrl, storyWords } from '../../app/lib/storyMeta.js';

const S = { author: 'Ada Fixture', categoryName: 'Flash Fiction', trailerQuote: 'The tide keeps what the town forgets.' };
test('a trailer quote leads both, in single curly quotes', () => {
  assert.deepEqual(storyWords(S), {
    description: '‘The tide keeps what the town forgets.’ Flash Fiction by Ada Fixture on Calvary Scribblings.',
    card: '‘The tide keeps what the town forgets.’ By Ada Fixture.',
  });
});
test('a quote that already has quote marks gets no second pair; an apostrophe is not a quote mark', () => {
  for (const q of ['‘Go home.’', '“Go home.”', '"Go home."', '“Go,” she said.', 'She said, “Go.”']) assert.equal(quoted(q), q);
  assert.equal(quoted(' ’Tis the\n sea’s '), '‘’Tis the sea’s’');
});
test('no trailer quote keeps the words it had', () => {
  for (const trailerQuote of [undefined, '', '  ']) {
    assert.match(storyWords({ ...S, categoryName: 'Inspiring' }).description, /’ Inspiring Story by Ada Fixture on Calvary Scribblings\.$/);
    assert.match(storyWords({ ...S, categoryName: 'News & Updates' }).description, /’ News by Ada Fixture on Calvary Scribblings\.$/);
    assert.deepEqual(storyWords({ ...S, trailerQuote }), { description: 'By Ada Fixture · Flash Fiction · Calvary Scribblings', card: 'By Ada Fixture · Flash Fiction' });
  }
});
test('an author whose name ends in a stop gets one stop', () => assert.match(storyWords({ ...S, author: 'Ada F.' }).card, /By Ada F\.$/));
test('the shared link is the clean address and the label', () => {
  assert.equal(storyShareUrl('a-tale'), `${storyUrl('a-tale')}?via=share`);
});
test('Share is never on a writer’s proof, and the last one not while the story is locked', () => {
  const page = readFileSync('app/stories/[slug]/page-client.js', 'utf8');
  const uses = [...page.matchAll(/(?:.*\n)?.*<ShareStory /g)].map((m) => m[0]);
  assert.equal(uses.length, 2);   // one in the row, one at the foot
  for (const u of uses) assert.match(u, /!proof/);
  assert.match(page, /!proof && gateSettled && gate\?\.access !== 'preview' && !story\.contentIsPreview && \(\s*<div className="story-share-end">/);
});
