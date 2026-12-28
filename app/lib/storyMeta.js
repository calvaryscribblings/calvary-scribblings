// MKT-1 — what a story's link says about itself: its clean address, the words a pasted link shows,
// and the words a search result shows. Pure, so the build and `node --test` share it.

export const storyUrl = (slug) => `https://calvaryscribblings.co.uk/stories/${slug}`;
/** The link the Share pill gives out: `via` is the label Sources counts (app/lib/via.js). */
export const storyShareUrl = (slug) => `${storyUrl(slug)}?via=share`;

/** The trailer quote on one line, in the house's single quotes unless it already has quote marks. */
export function quoted(quote) {
  const q = String(quote ?? '').replace(/\s+/g, ' ').trim();
  if (!q) return '';
  return /^[‘“"'«]/.test(q) || /[”"»]$/.test(q) ? q : `‘${q}’`;
}

const stop = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);

// A category's name as a sentence needs it: "Inspiring by …" says something else, and "News & Updates by …" is no sentence.
const KIND = { Inspiring: 'Inspiring Story', 'News & Updates': 'News' };

/** → { description, card }: a search result's words, and a pasted link's. */
export function storyWords(story) {
  const q = quoted(story.trailerQuote);
  if (!q) {
    return {
      description: `By ${story.author} · ${story.categoryName} · Calvary Scribblings`,
      card: `By ${story.author} · ${story.categoryName}`,
    };
  }
  return {
    description: `${q} ${KIND[story.categoryName] || story.categoryName} by ${story.author} on Calvary Scribblings.`,
    card: `${q} By ${stop(String(story.author))}`,
  };
}
