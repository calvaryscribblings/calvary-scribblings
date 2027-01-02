// Metadata for the reading platform, which was the homepage until the gateway took /.
// The canonical is deliberately self-referential — /public-library is where the content
// lives, so it must not canonical back to the gateway at /.
import ArrivalVeil from '../components/ArrivalVeil';
import { sharePicture } from '../lib/pageWords';

const BASE_URL = 'https://calvaryscribblings.co.uk';
const SHARE = sharePicture('/public-library');   // TITLES-1: the picture on a link to this page

export const metadata = {
  metadataBase: new URL(BASE_URL),
  title: 'The Public Library — Calvary Scribblings',
  description:
    'Read original short stories, flash fiction, poetry, news and inspiring writing from a new generation of writers — with roots in Nigeria and writers everywhere. Free to read, and open to your own pages.',
  alternates: { canonical: '/public-library' },
  openGraph: {
    type: 'website',
    url: `${BASE_URL}/public-library`,
    siteName: 'Calvary Scribblings',
    title: 'The Public Library — Calvary Scribblings',
    description:
      'Original short stories, flash fiction, poetry and essays from a new generation of writers — with roots in Nigeria and writers everywhere. Free to read.',
    images: [SHARE.og],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'The Public Library — Calvary Scribblings',
    description:
      'Original short stories, flash fiction, poetry and essays from a new generation of writers — with roots in Nigeria and writers everywhere. Free to read.',
    images: [SHARE.twitter],
  },
};

// ArrivalVeil is inert unless the gateway flagged this navigation, so a direct visit to
// /public-library loads exactly as it did before.
export default function PublicLibraryLayout({ children }) {
  // rise="page" (BAR-1 go): the wrapper never transforms; the page puts the rise on its content box.
  return <ArrivalVeil route="/public-library" rise="page">{children}</ArrivalVeil>;
}
