// GIFT-3 — /gift: where a gift link opens. The token is the fragment (/gift#k1.…), which never reaches a
// request, so this one static page serves every gift, and every gift link shares ONE preview (ruling 22):
// the cream tag on the night ground, "A story for you", never a story's title. Never indexed.

import GiftReceive from './GiftReceive';
import { GIFT_COPY as C } from '../lib/giftUi';

const BASE_URL = 'https://calvaryscribblings.co.uk';
// 1200 × 630, rendered once by scripts/gifts/share-image.mjs and committed
export const GIFT_SHARE_IMAGE = `${BASE_URL}/gift-share.png`;

export const metadata = {
  title: C.ogTitle,
  description: C.ogDescription,
  robots: { index: false, follow: false },
  openGraph: {
    type: 'website',
    url: `${BASE_URL}/gift`,
    siteName: 'Calvary Scribblings',
    title: C.ogTitle,
    description: C.ogDescription,
    images: [{ url: GIFT_SHARE_IMAGE, width: 1200, height: 630, alt: 'A cream gift tag on a night ground: A story for you, Calvary Scribblings.' }],
  },
  twitter: { card: 'summary_large_image', title: C.ogTitle, description: C.ogDescription, images: [GIFT_SHARE_IMAGE] },
};

export default function GiftPage() {
  return <GiftReceive />;
}
