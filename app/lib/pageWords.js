// TITLES-1 (ruling 129) — the name, the line and the picture each page gives a link to it.
//
// Ikenna approved these words and the pictures in public/share/. Change a word here and in
// tests/build/fixtures/page-words.json. Messaging apps remember a picture by its address, so a changed
// picture is a new file with a new number (quizzes-2.jpg), never the same name.
//
// ⛔ A LAYOUT'S METADATA REACHES EVERY PAGE UNDERNEATH IT, FIELD BY FIELD. A page that sets only a title still
// takes the canonical, the line and the picture of the page above, and a canonical that isn't its own tells
// search engines to drop it. So pageMetadata() always sets every field, null where a page has nothing to say,
// and a page with metadata of its own under one of these layouts spreads NOTHING_FROM_ABOVE first.
//
//   search: false   kept out of search: a title and noindex, no canonical, and only the line and picture given
//   keepWords       the page keeps its own words, in its own file, and takes only the picture: sharePicture()
//
// This file reads nothing and imports nothing, so no story, released or not, can reach it.
// Guard: tests/build/page-words.test.mjs, over the built export.

const BASE_URL = 'https://calvaryscribblings.co.uk';

export const PAGE_WORDS = [
  {
    route: '/quizzes',
    title: 'Quizzes — Calvary Scribblings',
    description: 'Test your comprehension. Earn Scribbles.',
    picture: '/share/quizzes-1.jpg',
    alt: 'The hedge maze on the story island',
    search: true,
  },
  {
    route: '/leaderboard/winter-2026',
    title: 'Winter 2026 Edition — Calvary Scribblings',
    description: 'Read, take the quizzes and climb the board. 2–16 January 2027.',
    picture: '/share/winter-2026-1.jpg',
    alt: 'The Square on the story island, dressed for the Winter 2026 Edition in falling snow',
    search: true,
  },
  {
    route: '/membership',
    title: 'Membership — Calvary Scribblings',
    description: 'Every story is free the week it is published. Membership opens everything before that.',
    picture: '/share/membership-1.jpg',
    alt: 'The story island at night with every light on',
    search: true,
  },
  {
    route: '/short',
    title: 'Short Stories — Calvary Scribblings',
    description: 'Character, place, consequence. The full arc in a single sitting.',
    picture: '/share/short-1.jpg',
    alt: 'The story island’s lagoon, town square and big top by day',
    search: true,
  },
  {
    route: '/flash',
    title: 'Flash Fiction — Calvary Scribblings',
    description: 'Stories that arrive fast and leave a mark. Under 300 words — every one counts.',
    picture: '/share/flash-1.jpg',
    alt: 'A fire on the beach at night beside the words Calvary Scribblings',
    search: true,
  },
  {
    route: '/poetry',
    title: 'Poetry — Calvary Scribblings',
    description: 'Language at its most precise. Words chosen like the last ones left.',
    picture: '/share/poetry-1.jpg',
    alt: 'A white pavilion beside a waterfall',
    search: true,
  },
  {
    route: '/news',
    title: 'News & Updates — Calvary Scribblings',
    description: 'What’s happening on the Island and beyond. Straight to the point.',
    picture: '/share/news-1.jpg',
    alt: 'The signal mast above the harbour',
    search: true,
  },
  {
    route: '/inspiring',
    title: 'Inspiring Stories — Calvary Scribblings',
    description: 'True grit, unlikely grace. Stories that remind you what people are capable of.',
    picture: '/share/inspiring-1.jpg',
    alt: 'A hot-air balloon and a castle at sunrise',
    search: true,
  },
  {
    route: '/square',
    title: 'The Square — Calvary Scribblings',
    description: 'Where the island talks. It opens every evening at 8pm, London time.',
    picture: '/share/square-1.jpg',
    alt: 'The town square and its clock tower at sunset',
    search: true,
  },
  {
    route: '/open-pages',
    title: 'Open Pages — Calvary Scribblings',
    description: 'Original writing, published by readers like you.',
    picture: '/share/open-pages-1.jpg',
    alt: 'A writer’s hut with pages pegged out to dry on the beach',
    search: true,
  },
  {
    route: '/leaderboard',
    title: 'Leaderboard — Calvary Scribblings',
    description: 'The Island’s top readers, ranked by Reader Score.',
    picture: '/share/leaderboard-1.jpg',
    alt: 'The castle on the peak at night',
    search: true,
  },
  {
    route: '/reading-program',
    title: 'The Seasonal Reading Program — Calvary Scribblings',
    description: 'A reading contest that comes round with the seasons. Taking part is simply reading.',
    picture: '/share/reading-program-1.jpg',
    alt: 'The whole story island at sunset',
    search: true,
  },
  {
    route: '/search',
    title: 'Search — Calvary Scribblings',
    description: 'Everything on the island, and a way in.',
    picture: '/share/search-1.jpg',
    alt: 'The whole story island by day',
    search: true,
  },
  {
    route: '/about',
    title: 'About — Calvary Scribblings',
    description: 'Built for readers and writers who believe in the power of storytelling.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/contact',
    title: 'Contact Us — Calvary Scribblings',
    description: 'We’d love to hear from you — whether you’re a reader, a writer, or a collaborator.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/rewards',
    title: 'Your Scribbles — Calvary Scribblings',
    description: 'Read stories, take quizzes, complete exercises — earn Scribbles.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/leaderboard/winter-2026/terms',
    title: 'Winter 2026 Terms — Calvary Scribblings',
    description: 'Who can take part, how quizzes count, who can win, and when it closes.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/leaderboard/summer-2026',
    title: 'Summer 2026 Edition — Calvary Scribblings',
    description: 'The final board of the Summer 2026 Edition, 1–31 August 2026.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/leaderboard/summer-2026/terms',
    title: 'Summer 2026 Terms — Calvary Scribblings',
    description: 'The terms of the Summer 2026 Edition, 1–31 August 2026.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/privacy',
    title: 'Privacy Policy — Calvary Scribblings',
    description: 'How Calvary Media UK Ltd collects, uses, and protects your personal data.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/terms',
    title: 'Terms of Service — Calvary Scribblings',
    description: 'The terms that govern your use of Story Island and related services.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/delete-account',
    title: 'Deleting Your Account — Calvary Scribblings',
    description: 'How to delete your Story Island account and associated data.',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/',
    keepWords: true,
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/public-library',
    keepWords: true,
    picture: '/share/public-library-1.jpg',
    alt: 'A purple-roofed house on its own small island',
    search: true,
  },
  {
    route: '/bookstore',
    keepWords: true,
    picture: '/share/bookstore-1.jpg',
    alt: 'A harbour of houses, each one a book',
    search: true,
  },
  {
    route: '/series',
    keepWords: true,
    picture: '/share/series-1.jpg',
    alt: 'A tall ship under sail',
    search: true,
  },
  {
    route: '/voices',
    keepWords: true,
    picture: '/share/voices-1.jpg',
    alt: 'The open-air theatre at sunset',
    search: true,
  },
  {
    route: '/app',
    keepWords: true,
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/links',
    keepWords: true,
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/ai-policy',
    keepWords: true,
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: true,
  },
  {
    route: '/square/p',
    title: 'The Square — Calvary Scribblings',
    description: 'Where the island talks. It opens every evening at 8pm, London time.',
    picture: '/share/square-1.jpg',
    alt: 'The town square and its clock tower at sunset',
    search: false,
  },
  {
    route: '/user',
    title: 'Reader — Calvary Scribblings',
    picture: '/share/house-1.jpg',
    alt: 'The whole story island at sunrise',
    search: false,
  },
  {
    route: '/my-library',
    title: 'My Library — Calvary Scribblings',
    search: false,
  },
  {
    route: '/my-library/read',
    title: 'My Library — Calvary Scribblings',
    search: false,
  },
  {
    route: '/settings',
    title: 'Settings — Calvary Scribblings',
    search: false,
  },
  {
    route: '/account',
    title: 'Account — Calvary Scribblings',
    search: false,
  },
  {
    route: '/account/deleted',
    title: 'Account Deleted — Calvary Scribblings',
    search: false,
  },
  {
    route: '/profile',
    title: 'Your Profile — Calvary Scribblings',
    search: false,
  },
  {
    route: '/open-pages/new',
    title: 'Write for Open Pages — Calvary Scribblings',
    search: false,
  },
  {
    route: '/open-pages/drafts',
    title: 'Your Drafts — Calvary Scribblings',
    search: false,
  },
  {
    route: '/age-verified',
    title: 'Age Check — Calvary Scribblings',
    search: false,
  },
];

/** Every field a page could take from the layout above it, set to nothing. The title is left to the page. */
export const NOTHING_FROM_ABOVE = { description: null, alternates: null, openGraph: null, twitter: null };

function wordsFor(route) {
  const row = PAGE_WORDS.find((p) => p.route === route);
  if (!row) throw new Error(`pageWords: no words for ${route}`);   // the build stops; no page ships unnamed
  return row;
}

/** A page's picture, as the openGraph and twitter entries want it. */
export function sharePicture(route) {
  const { picture, alt } = wordsFor(route);
  const url = `${BASE_URL}${picture}`;
  return { og: { url, width: 1200, height: 630, alt }, twitter: { url, alt } };
}

/** A page's whole metadata. */
export function pageMetadata(route) {
  const { title, description, picture, search } = wordsFor(route);
  const share = picture ? sharePicture(route) : null;
  return {
    ...NOTHING_FROM_ABOVE,
    title,
    ...(description ? { description } : {}),
    ...(search ? { alternates: { canonical: route } } : { robots: { index: false, follow: false } }),
    ...(share ? {
      openGraph: {
        type: 'website', siteName: 'Calvary Scribblings', title,
        ...(search ? { url: `${BASE_URL}${route}` } : {}),
        ...(description ? { description } : {}),
        images: [share.og],
      },
      twitter: { card: 'summary_large_image', title, ...(description ? { description } : {}), images: [share.twitter] },
    } : {}),
  };
}
