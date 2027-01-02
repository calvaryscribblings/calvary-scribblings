// OPEN-1 (ruling 130) — what a link to a reader's Open Pages piece shows: its own title, its opening and its
// cover, while it is live. Anything else gets the general title, the Open Pages line and picture, and noindex.
//
// Used by app/open-pages/[id]/page.js while the site is built, so a piece's words leave its link with the
// rebuild that takes it down (ruling 47). A page Cloudflare kept a copy of is the edge guard's: 'open-pages' is
// one of its families (app/lib/edgeGuard.mjs).
import { NOTHING_FROM_ABOVE, pageMetadata, sharePicture } from './pageWords.js';

const SITE_URL = 'https://calvaryscribblings.co.uk';
export const PIECE_TITLE_GENERAL = 'Open Pages · Calvary Scribblings';

/** Characters, the … included. */
export const EXCERPT_MAX = 160;
/** WhatsApp leaves out a picture of 600 KB or more. Counted in thousands, the stricter reading. */
export const COVER_MAX_BYTES = 600_000;
/** Covers are uploaded here. Nothing anywhere else is measured, or shown on a link of ours. */
const COVER_HOME = 'https://firebasestorage.googleapis.com/v0/b/calvary-scribblings.firebasestorage.app/o/';

/** A piece's opening: its Markdown as plain text on one line, cut at a whole word when it is too long. */
export function pieceExcerpt(markdown) {
  if (!markdown || typeof markdown !== 'string') return '';
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')      // fenced code blocks
    .replace(/`[^`]*`/g, ' ')             // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links -> text
    .replace(/^\s*([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, ' ') // rules between sections
    .replace(/^>+\s?/gm, '')              // blockquotes
    .replace(/^#{1,6}\s+/gm, '')          // headings
    .replace(/^\s*[-*+]\s+/gm, '')        // unordered list markers
    .replace(/^\s*\d+\.\s+/gm, '')        // ordered list markers
    .replace(/\\(?=[\\`*_{}[\]()#+.!~>|-]|$)/gm, '') // escapes, and a backslash that breaks a line
    .replace(/[*_~]/g, '')                // emphasis / strikethrough
    .replace(/\s+/g, ' ')                 // line breaks and runs of spaces
    .trim();
  if (text.length <= EXCERPT_MAX) return text;
  const room = EXCERPT_MAX - 1;
  const space = text.lastIndexOf(' ', room);
  // One unbroken run longer than the limit has no whole word to end on; cut it, but never inside a character.
  const head = space > 0 ? text.slice(0, space) : text.slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
  return `${head.replace(/[\s,;:–—-]+$/, '')}…`;
}

/** Is this cover an image in our own Storage, under the limit? If its size can't be read, no. */
export async function coverFits(url, { fetchImpl = fetch, retryMs = 1000 } = {}) {
  if (typeof url !== 'string' || !url.startsWith(COVER_HOME)) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => { setTimeout(r, retryMs); });
    try {
      const res = await fetchImpl(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(10_000) });
      if (res.status >= 500) continue;
      const bytes = Number(res.headers.get('content-length'));
      return res.ok && /^image\//.test(res.headers.get('content-type') || '') && bytes > 0 && bytes < COVER_MAX_BYTES;
    } catch { /* once more, then no */ }
  }
  return false;
}

/** The metadata of /open-pages/<id>, for the record the database holds there (or nothing). */
export async function pieceMetadata(id, post, { fits = coverFits } = {}) {
  const title = typeof post?.title === 'string' ? post.title.trim() : '';
  const house = sharePicture('/open-pages');
  if (post?.status !== 'live' || !title) {
    const { description, openGraph, twitter } = pageMetadata('/open-pages');
    const { url: _, ...card } = openGraph;   // its own address is not Open Pages'
    return {
      ...NOTHING_FROM_ABOVE,
      title: PIECE_TITLE_GENERAL,
      description,
      robots: { index: false, follow: false },
      openGraph: { ...card, title: PIECE_TITLE_GENERAL },
      twitter: { ...twitter, title: PIECE_TITLE_GENERAL },
    };
  }
  const url = `${SITE_URL}/open-pages/${id}`;
  const description = pieceExcerpt(post.body) || null;
  // A cover can be any shape, so no width or height is stated for one.
  const picture = await fits(post.coverImage) ? { og: { url: post.coverImage }, twitter: post.coverImage } : house;
  return {
    ...NOTHING_FROM_ABOVE,
    title: `${title} · Open Pages · Calvary Scribblings`,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'article', url, siteName: 'Calvary Scribblings', title, description, images: [picture.og] },
    twitter: { card: 'summary_large_image', title, description, images: [picture.twitter] },
  };
}
