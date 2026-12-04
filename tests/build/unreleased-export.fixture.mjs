// UNREL-1 — the catalogue the unreleased-pages test builds from. Invented records only: no slug or
// title here is a real story's, live or not. Seeded into the RTDB emulator (never production) by
// tests/build/unreleased-pages.test.mjs, which builds the export from it.
//
// One record per class the test must see, so no class is ever SKIPPED:
//   live       two stories, so every story route has pages to build and titles to find;
//   scheduled  a publishAt to come;
//   held       a publishAt passed, held for a cover (coverHold);
//   hidden     taken down (hiddenAt);
//   draft      neither.
// And the editor's-link case: a live story's prose that links, absolutely, to the draft.

const SITE = 'https://calvaryscribblings.co.uk';

export const LIVE = 'emu-export-lantern-keeper';
export const LIVE_TWO = 'emu-export-salt-road';
export const SCHEDULED = 'emu-export-harbour-clock';
export const HELD = 'emu-export-copper-gate';
export const HIDDEN = 'emu-export-quiet-orchard';
export const DRAFT = 'emu-export-paper-kite';

/** The four that must leave no trace, by class. */
export const UNRELEASED = { scheduled: SCHEDULED, held: HELD, hidden: HIDDEN, draft: DRAFT };

const para = (n, words, extra = '') => Array.from({ length: n }, (_, i) =>
  `<p>${words}, paragraph ${i + 1}. ${'The lamps were lit along the quay one by one. '.repeat(6)}${i === 0 ? extra : ''}</p>`).join('');

const story = (title, extra, link = '') => ({
  title, author: 'Ada Fixture', authorUid: 'emu-author', category: 'short', categoryName: 'Short Stories',
  date: 'Nov 30, 2026', cover: '', trailerQuote: 'A line from the fixture.', readTime: '4 min read',
  content: para(12, title, link), ...extra,
});

export function catalogue({ now = Date.now() } = {}) {
  const future = new Date(now + 14 * 864e5).toISOString();
  const past = new Date(now - 3 * 864e5).toISOString();
  const stories = {
    [LIVE]: story('Fixture Lantern Keeper', { published: true, publishAt: past },
      ` An editor's link: <a href="${SITE}/stories/${DRAFT}">see the next one</a>.`),
    [LIVE_TWO]: story('Fixture Salt Road', { published: true }),
    [SCHEDULED]: story('Fixture Harbour Clock', { published: false, publishAt: future }),
    [HELD]: story('Fixture Copper Gate', { published: false, publishAt: past, coverHold: true }),
    [HIDDEN]: story('Fixture Quiet Orchard', { published: false, hiddenAt: now - 864e5 }),
    [DRAFT]: story('Fixture Paper Kite', { published: false }),
  };
  const bodies = Object.fromEntries(Object.entries(stories).map(([k, s]) => [k, { content: s.content }]));
  return {
    cms_stories: stories,
    story_bodies: bodies,
    users: { 'emu-author': { displayName: 'Ada Fixture', username: 'adafixture' } },
  };
}
