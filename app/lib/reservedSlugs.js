// FTO-1 — ADDRESSES A STORY MAY NEVER TAKE.
//
// scripts/generate-redirects.mjs writes `/<slug> → /stories/<slug>` for every published story,
// and on Cloudflare Pages a redirect rule beats a static page at the same address (R24.1). So a
// story saved as "Fifty to One" would take calvaryscribblings.co.uk/fifty-to-one away from the
// competition page. Two halves hold a reserved address:
//   · app/lib/storySlug.js refuses it for a new story, and offers the first free one;
//   · the redirect generator never emits a root rule for it, whatever wrote the record.
// This module is separate from storySlug.js on purpose: only the CMS may import the slug rule
// (tests/ci/story-w1-live-addresses.test.mjs), and the generator needs the list, not the rule.
// Add a site page's address here when a story could plausibly be titled the same
// (tests/ci/fifty-to-one-slug.test.mjs checks each one is a real page).

export const RESERVED_STORY_SLUGS = Object.freeze(['fifty-to-one']);

export const isReservedStorySlug = (slug) => RESERVED_STORY_SLUGS.includes(slug);

/**
 * The story slugs that get a root redirect (`/<slug> → /stories/<slug>`) in public/_redirects:
 * every one but a reserved address, which is a site page's and must keep answering as that page.
 */
export function rootRedirectSlugs(slugs) {
  return slugs.filter((s) => !isReservedStorySlug(s));
}
