// SHARE-1 — THE SHARED-LINK PICTURE, as the story page declares it. Drawn and stored by
// scripts/covers (share-card.mjs, on-publish.mjs), which keeps its address at cms_stories/{slug}/shareCard.
// Pure and small: the build imports it, and the renderer takes its size from here.
export const SHARE_CARD = Object.freeze({ width: 1200, height: 630, type: 'image/jpeg' });

const ADDRESS = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/share-cards%2F/;

/** The story's own picture as a metadata image entry, or null when it has none. */
export function shareImage(story) {
  if (typeof story?.shareCard !== 'string' || !ADDRESS.test(story.shareCard)) return null;
  return { url: story.shareCard, ...SHARE_CARD, alt: `${story.title} by ${story.author}` };
}
