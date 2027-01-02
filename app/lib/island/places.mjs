// The twenty places on the island: what each one is called, what its card says and where it leads.
// Plain data and plain functions: the page, /api/island, the story page and the tests all read this file.
//
// `id` is for good: it names a place in readers' own browsers (island_lit), in /api/island and in the
// pictures' numbers (SCENE in public/island/app/island.js). Change a name or a line freely; never an id.

// 00:00 on Monday 5 April 2027 in London, when the paperbacks come out (British Summer Time by then).
const PAPERBACKS_OUT = Date.UTC(2027, 3, 4, 23);

export const PLACES = [
  { id: 'home', name: 'Home', title: 'Home', line: 'The homepage you know, always open.', href: '/public-library', cta: 'Go in' },
  { id: 'books', name: 'Book Store', href: '/bookstore' },
  { id: 'square', name: 'The Square', title: 'The Square', href: '/square', cta: 'Go in' },
  {
    id: 'print', name: 'Paperbacks', title: 'The print house', href: 'https://books.calvaryscribblings.co.uk', cta: 'See the paperbacks',
    lines: [
      { until: PAPERBACKS_OUT, line: 'Our first two paperbacks, out on 5 April 2027.' },
      { line: 'Our first two paperbacks, out now.' },
    ],
  },
  { id: 'horror', name: 'Horror', title: 'The crooked house', line: 'Short stories to read with the light on.', href: '/short?shelf=horror', shelf: ['short', 'Horror'] },
  { id: 'fantasy', name: 'Fantasy', title: 'The castle on the peak', line: 'Short stories from other worlds.', href: '/short?shelf=fantasy', shelf: ['short', 'Fantasy'] },
  { id: 'romance', name: 'Romance', title: 'The heart lagoon', line: 'Short stories about love, with a boat for two.', href: '/short?shelf=romance', shelf: ['short', 'Romance'] },
  { id: 'quizzes', name: 'Quizzes', title: 'The hedge maze', line: 'Find out how closely you read.', href: '/quizzes', cta: 'Go in' },
  { id: 'poetry', name: 'Poetry', title: 'The pavilion by the falls', line: 'Every poem, always free to read.', href: '/poetry', shelf: ['poetry'] },
  { id: 'drama', name: 'Drama', title: 'The open-air theatre', line: 'Short stories where somebody says too much.', href: '/short?shelf=drama', shelf: ['short', 'Drama'] },
  { id: 'tech', name: 'Tech', title: 'The observatory', line: 'Essays and news about what’s coming.', href: '/news?shelf=tech', shelf: ['news', 'Tech'] },
  { id: 'historical', name: 'Historical', title: 'The red-earth city', line: 'Short stories that look back.', href: '/short?shelf=historical', shelf: ['short', 'Historical'] },
  { id: 'humour', name: 'Humour', title: 'The big top', line: 'Short stories that set out to be funny.', href: '/short?shelf=humour', shelf: ['short', 'Humour'] },
  { id: 'slice-of-life', name: 'Slice of Life', title: 'The village', line: 'Short stories about ordinary days.', href: '/short?shelf=slice-of-life', shelf: ['short', 'Slice of Life'] },
  { id: 'thriller', name: 'Thriller', title: 'The lighthouse', line: 'Short stories not to read alone.', href: '/short?shelf=thriller', shelf: ['short', 'Thriller'] },
  { id: 'inspiring', name: 'Inspiring', title: 'The balloon', line: 'Stories to lift you.', href: '/inspiring', shelf: ['inspiring'] },
  { id: 'news', name: 'News', title: 'The signal mast', line: 'News, film, sport and culture.', href: '/news', shelf: ['news'] },
  { id: 'flash', name: 'Flash Fiction', title: 'The fire on the beach', line: 'Stories you can finish before it burns down.', href: '/flash', shelf: ['flash'] },
  { id: 'open-pages', name: 'Open Pages', title: 'The writer’s hut', line: 'Stories by our readers, pegged out for everyone to read.', href: '/open-pages', cta: 'Go in' },
  { id: 'series', name: 'The Series', title: 'The tall ship', line: 'A new instalment every time she calls.', href: '/series', cta: 'Go in' },
];

/**
 * The place a story belongs to, or null. A shelf with a place of its own (Tech) comes before its
 * category (News). Short stories filed under Mystery or Sci-Fi have no place on the island yet.
 */
export function placeOf(story) {
  const { category, subcategory } = story || {};
  const own = PLACES.find((p) => p.shelf && p.shelf[1] && p.shelf[0] === category && p.shelf[1] === subcategory);
  return (own || PLACES.find((p) => p.shelf && !p.shelf[1] && p.shelf[0] === category))?.id ?? null;
}

/** The newest `n` stories of every place, newest first. `stories` must already be the published ones. */
export function newestByPlace(stories, n = 3) {
  const out = Object.fromEntries(PLACES.filter((p) => p.shelf).map((p) => [p.id, []]));
  for (const s of [...stories].sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0))) {
    const id = placeOf(s);
    if (id && out[id].length < n) out[id].push(s);
  }
  return out;
}

/** How many times each place's stories were opened on these UTC days ('2027-01-22'), from stories/{slug}/hitsByDay. */
export function opensByPlace(stories, counts, days) {
  const out = {};
  for (const s of stories) {
    const id = placeOf(s);
    if (!id) continue;
    const byDay = counts?.[s.slug]?.hitsByDay || {};
    const n = days.reduce((sum, d) => sum + (Number(byDay[d]) || 0), 0);
    if (n) out[id] = (out[id] || 0) + n;
  }
  return out;
}
