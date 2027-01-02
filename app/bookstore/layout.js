// THE BOOK STORE'S ROUTE METADATA — the storefront's own card. Indexable since W38 (ruling 131).
//
// ── ⚠ R9.1 — THIS FILE WAS FOUR LINES, AND THE SHOP'S FRONT DOOR UNFURLED BARE ───────────
//
// It carried a generic title and the robots key and nothing else. Measured against production
// on 5 Sept 2026:
//
//     /bookstore                og: tags = 0    twitter: tags = 0    <title>Calvary Scribblings</title>
//     /bookstore/the-rescue     og: ✓ (6)       twitter: ✓ (4)       <title>The Rescue — … Book Store</title>
//
// So every DETAIL page shared beautifully and the SHOP ITSELF — the one URL that goes in a
// launch announcement, a newsletter, a WhatsApp message and the link-in-bio — arrived as a
// bare domain with no picture, no name and no sentence. That is the single most-shared URL of
// launch day and it was the only one in the tree with nothing to show.
//
// It went unseen because the detail route sets its own metadata in generateMetadata() and
// looked, from every angle anyone had checked, like the bookstore was handled.
//
// ── NOINDEX STAYS UNTIL LAUNCH, AND THE TWO ARE NOT IN TENSION ───────────────────────────
//
// A card and a noindex answer different questions. `robots` tells a CRAWLER not to index; an
// og: card tells a MESSAGING APP what to draw when a human pastes the link. The curtain is
// social, not technical (app/lib/bookstore/gate.js), and the readers who have the key are
// exactly the people who will paste this URL to each other before opening day. They should get
// the shop, not a bare domain.
//
// ⭑ W38, RULING 131 — THE NOINDEX IS OFF. It was always two changes, and both landed together:
// `robots` came out of the metadata below, and app/sitemap.js now lists /bookstore and every
// published catalogue title. The two rooms (Desiderata, Search) set their own noindex in their
// page.js and stay private.
//
// ── THE PICTURE ─────────────────────────────────────────────────────────────────────────
//
// TITLES-1 (ruling 129): the shop's own 1200 × 630 picture, from app/lib/pageWords.js.
//
//   · ⚠ DO NOT USE A BOOK COVER HERE. A jacket is 2:3 PORTRAIT and a social card is 1.91:1
//     LANDSCAPE, so a cover in this slot is centre-cropped to a band across its middle, and the
//     title and the author's name are the first things lost.
//
// Every page under /bookstore spreads NOTHING_FROM_ABOVE, or it would take this page's address,
// line and picture.

import { bookstoreSentence } from '../lib/launch';
import { sharePicture } from '../lib/pageWords';

const BASE_URL = 'https://calvaryscribblings.co.uk';

const SHARE = sharePicture('/bookstore');   // TITLES-1: the picture on a link to this page

const TITLE = 'The Book Store — Calvary Scribblings';

// ⚠ THE LAUNCH SENTENCE IS APPENDED, NOT TYPED. bookstoreSentence() comes from app/lib/launch.js,
// which is the only file permitted to write a launch date (tests/build/launch-literals.test.mjs
// enforces it). On launch day the date stops being true here as it does everywhere else, and
// this description is one of the eleven sites that changes — it must not be the one that was
// missed because somebody typed the sentence out by hand. W30: it appended BOOKSTORE_OPENS bare
// until launch night, so the rebuild after midnight still said "opens" — it follows doorsOpen() now.
const DESCRIPTION =
  'Books from the writers we publish and the ones we love — bought once, yours to keep, and '
  + `readable on every device you sign in on. ${bookstoreSentence()}`;

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${BASE_URL}/bookstore` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${BASE_URL}/bookstore`,
    siteName: 'Calvary Scribblings',
    type: 'website',
    images: [SHARE.og],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE.twitter],
  },
};

export default function BookStoreLayout({ children }) {
  return children;
}
